import * as THREE from 'three'
import type {
  CoGReport,
  ContainerSpec,
  PackingConstraints,
} from '../types/packing'

const MM_TO_UNIT = 0.001

/**
 * Dynamic 3D Center of Gravity Indicator with smooth position interpolation:
 * - Glowing 3D CoG sphere
 * - Vertical dashed plumb line to floor
 * - Floor target crosshair reticle (底面十字准星)
 * - Floor safe-zone rectangle (#10B981 compliant / #EF4444 exceeded)
 */
export class CogIndicator {
  public readonly group = new THREE.Group()

  private sphere: THREE.Mesh
  private sphereMat: THREE.MeshBasicMaterial
  private haloRing: THREE.Mesh
  private haloMat: THREE.MeshBasicMaterial
  private plumbLine: THREE.Line
  private plumbGeo: THREE.BufferGeometry
  private plumbMat: THREE.LineDashedMaterial
  private crosshairLines: THREE.LineSegments
  private crosshairMat: THREE.LineBasicMaterial
  private offsetVector: THREE.Line
  private offsetVecGeo: THREE.BufferGeometry
  private offsetVecMat: THREE.LineBasicMaterial
  private safeZoneGroup = new THREE.Group()

  private currentPos = new THREE.Vector3(0, 0.5, 0)
  private targetPos = new THREE.Vector3(0, 0.5, 0)
  private hasInitialPos = false
  private lastSafeZoneKey = ''

  constructor() {
    this.sphereMat = new THREE.MeshBasicMaterial({
      color: '#10B981',
      depthTest: false,
      transparent: true,
      opacity: 0.96,
    })
    this.sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 24, 24),
      this.sphereMat
    )
    this.sphere.renderOrder = 999
    this.group.add(this.sphere)

    this.haloMat = new THREE.MeshBasicMaterial({
      color: '#10B981',
      side: THREE.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.8,
    })
    this.haloRing = new THREE.Mesh(
      new THREE.RingGeometry(0.115, 0.16, 28),
      this.haloMat
    )
    this.haloRing.rotation.x = -Math.PI / 2
    this.haloRing.renderOrder = 998
    this.group.add(this.haloRing)

    // Vertical dashed drop line
    this.plumbGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.5, 0),
      new THREE.Vector3(0, 0.02, 0),
    ])
    this.plumbMat = new THREE.LineDashedMaterial({
      color: '#10B981',
      dashSize: 0.085,
      gapSize: 0.055,
      depthTest: false,
      transparent: true,
      opacity: 0.92,
    })
    this.plumbLine = new THREE.Line(this.plumbGeo, this.plumbMat)
    this.plumbLine.computeLineDistances()
    this.plumbLine.renderOrder = 997
    this.group.add(this.plumbLine)

    // Floor crosshair reticle (底面十字准星) centered at CoG projection
    const arm = 0.22
    const crossGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-arm, 0, 0),
      new THREE.Vector3(arm, 0, 0),
      new THREE.Vector3(0, 0, -arm),
      new THREE.Vector3(0, 0, arm),
    ])
    this.crosshairMat = new THREE.LineBasicMaterial({
      color: '#10B981',
      depthTest: false,
      transparent: true,
      opacity: 0.92,
    })
    this.crosshairLines = new THREE.LineSegments(crossGeo, this.crosshairMat)
    this.crosshairLines.renderOrder = 998
    this.group.add(this.crosshairLines)

    // Offset vector on floor from ideal center (0, 0) to CoG projection
    this.offsetVecGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.02, 0),
      new THREE.Vector3(0, 0.02, 0),
    ])
    this.offsetVecMat = new THREE.LineBasicMaterial({
      color: '#10B981',
      depthTest: false,
      transparent: true,
      opacity: 0.85,
    })
    this.offsetVector = new THREE.Line(this.offsetVecGeo, this.offsetVecMat)
    this.offsetVector.renderOrder = 996
    this.group.add(this.offsetVector)

    this.group.add(this.safeZoneGroup)
  }

  public setTarget(
    cog: CoGReport,
    container: ContainerSpec,
    constraints: PackingConstraints,
    visible: boolean
  ): void {
    this.group.visible = visible
    if (!visible) return

    const L = container.lengthMm * MM_TO_UNIT
    const W = container.widthMm * MM_TO_UNIT
    const tx = -L / 2 + cog.x * MM_TO_UNIT
    const ty = Math.max(0.06, cog.y * MM_TO_UNIT)
    const tz = -W / 2 + cog.z * MM_TO_UNIT

    this.targetPos.set(tx, ty, tz)
    if (!this.hasInitialPos) {
      this.currentPos.copy(this.targetPos)
      this.hasInitialPos = true
      this.applyPositions()
    }

    const statusHex = cog.isBalanced ? '#10B981' : '#EF4444'
    this.sphereMat.color.set(statusHex)
    this.haloMat.color.set(statusHex)
    this.plumbMat.color.set(statusHex)
    this.crosshairMat.color.set(statusHex)
    this.offsetVecMat.color.set(statusHex)

    // Rebuild floor safe-zone rectangle whenever dimensions/status change
    const safeKey = `${L}|${W}|${constraints.cogSafeXRatio}|${constraints.cogSafeZRatio}|${statusHex}`
    if (safeKey !== this.lastSafeZoneKey) {
      this.lastSafeZoneKey = safeKey
      this.rebuildSafeZone(
        L * constraints.cogSafeXRatio,
        W * constraints.cogSafeZRatio,
        statusHex
      )
    }
  }

  public update(now: number, dtSeconds: number): void {
    if (!this.group.visible) return

    // Exponential smooth interpolation toward target CoG
    const alpha = 1 - Math.exp(-Math.min(0.1, dtSeconds) * 14)
    this.currentPos.lerp(this.targetPos, alpha)
    this.applyPositions()

    const pulse = 1 + Math.sin(now * 0.005) * 0.14
    this.haloRing.scale.set(pulse, pulse, 1)
  }

  private applyPositions(): void {
    const { x, y, z } = this.currentPos
    this.sphere.position.set(x, y, z)
    this.haloRing.position.set(x, 0.02, z)
    this.crosshairLines.position.set(x, 0.022, z)

    const pAttr = this.plumbGeo.getAttribute('position') as THREE.BufferAttribute
    pAttr.setXYZ(0, x, y, z)
    pAttr.setXYZ(1, x, 0.02, z)
    pAttr.needsUpdate = true
    this.plumbLine.computeLineDistances()

    const vAttr = this.offsetVecGeo.getAttribute(
      'position'
    ) as THREE.BufferAttribute
    vAttr.setXYZ(0, 0, 0.021, 0)
    vAttr.setXYZ(1, x, 0.021, z)
    vAttr.needsUpdate = true
  }

  private rebuildSafeZone(
    safeLen: number,
    safeWid: number,
    statusHex: string
  ): void {
    while (this.safeZoneGroup.children.length > 0) {
      const c = this.safeZoneGroup.children[0]
      this.safeZoneGroup.remove(c)
      if (c instanceof THREE.Mesh || c instanceof THREE.LineSegments) {
        c.geometry.dispose()
        ;(c.material as THREE.Material).dispose()
      }
    }

    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(safeLen, safeWid),
      new THREE.MeshBasicMaterial({
        color: statusHex,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthTest: false,
      })
    )
    fill.rotation.x = -Math.PI / 2
    fill.position.set(0, 0.015, 0)
    fill.renderOrder = 994
    this.safeZoneGroup.add(fill)

    const border = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(safeLen, safeWid)),
      new THREE.LineBasicMaterial({
        color: statusHex,
        transparent: true,
        opacity: 0.88,
        depthTest: false,
      })
    )
    border.rotation.x = -Math.PI / 2
    border.position.set(0, 0.017, 0)
    border.renderOrder = 995
    this.safeZoneGroup.add(border)
  }

  public dispose(): void {
    this.sphere.geometry.dispose()
    this.sphereMat.dispose()
    this.haloRing.geometry.dispose()
    this.haloMat.dispose()
    this.plumbGeo.dispose()
    this.plumbMat.dispose()
    this.crosshairLines.geometry.dispose()
    this.crosshairMat.dispose()
    this.offsetVecGeo.dispose()
    this.offsetVecMat.dispose()
    while (this.safeZoneGroup.children.length > 0) {
      const c = this.safeZoneGroup.children[0]
      this.safeZoneGroup.remove(c)
      if (c instanceof THREE.Mesh || c instanceof THREE.LineSegments) {
        c.geometry.dispose()
        ;(c.material as THREE.Material).dispose()
      }
    }
  }
}
