import * as THREE from 'three'
import type {
  CargoCategory,
  ContainerSpec,
  Placement,
} from '../types/packing'
import { createPackageTexture } from './textures'

const MM_TO_UNIT = 0.001
/** Exact 2 mm render shrink (0.002 Three.js units) to eliminate Z-fighting & block sticking */
const SHRINK_UNITS = 0.002

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

interface BoxEntry {
  placement: Placement
  group: THREE.Group
  mesh: THREE.Mesh
  edges: THREE.LineSegments
  material: THREE.MeshStandardMaterial
  edgeMaterial: THREE.LineBasicMaterial
  targetPos: THREE.Vector3
  animStartTime: number
  animStartX: number
  isAnimating: boolean
}

/**
 * Pure Three.js Cargo Box Renderer:
 * - MeshStandardMaterial(roughness: 0.62, metalness: 0.12) + dark EdgesGeometry + 2mm shrink
 * - Toggleable X-Ray translucent inspection mode
 * - Hover / Select luminous outline highlight
 * - Silky easeOutCubic X-axis slide-in animation from rear loading portal
 */
export class CargoRenderer {
  public readonly group = new THREE.Group()
  public readonly ghostGroup = new THREE.Group()

  private textures: Record<CargoCategory, THREE.CanvasTexture>
  private entries = new Map<string, BoxEntry>()
  private containerSpec: ContainerSpec | null = null
  private currentStep = 0
  private prevStep = 0
  private playbackSpeed = 1
  private xrayMode = false
  private hoveredId: string | null = null
  private selectedId: string | null = null
  private highlightedSkuId: string | null = null

  constructor() {
    this.textures = {
      heavy: createPackageTexture('heavy'),
      pallet: createPackageTexture('pallet'),
      standard: createPackageTexture('standard'),
      fragile: createPackageTexture('fragile'),
      long: createPackageTexture('long'),
    }
  }

  public setPlacements(
    placements: Placement[],
    container: ContainerSpec,
    initialStep: number
  ): void {
    this.containerSpec = container
    this.clearEntries()
    this.clearGroup(this.ghostGroup)

    const L = container.lengthMm * MM_TO_UNIT
    const W = container.widthMm * MM_TO_UNIT

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i]
      const bx = Math.max(0.015, p.dx * MM_TO_UNIT - SHRINK_UNITS)
      const by = Math.max(0.015, p.dy * MM_TO_UNIT - SHRINK_UNITS)
      const bz = Math.max(0.015, p.dz * MM_TO_UNIT - SHRINK_UNITS)

      const geo = new THREE.BoxGeometry(bx, by, bz)
      const tex = this.textures[p.category] ?? this.textures.standard

      // Milestone 2 Spec: MeshStandardMaterial(roughness: 0.62, metalness: 0.12)
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(p.color),
        map: tex,
        roughness: 0.62,
        metalness: 0.12,
      })

      const mesh = new THREE.Mesh(geo, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData = { itemId: p.itemId }

      const edgeMaterial = new THREE.LineBasicMaterial({
        color: '#090e1a',
        transparent: true,
        opacity: 0.82,
      })
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        edgeMaterial
      )

      const itemGroup = new THREE.Group()
      itemGroup.add(mesh)
      itemGroup.add(edges)

      const tx = -L / 2 + (p.x + p.dx / 2) * MM_TO_UNIT
      const ty = (p.y + p.dy / 2) * MM_TO_UNIT
      const tz = -W / 2 + (p.z + p.dz / 2) * MM_TO_UNIT
      const targetPos = new THREE.Vector3(tx, ty, tz)
      itemGroup.position.copy(targetPos)

      this.group.add(itemGroup)
      this.entries.set(p.itemId, {
        placement: p,
        group: itemGroup,
        mesh,
        edges,
        material,
        edgeMaterial,
        targetPos,
        animStartTime: 0,
        animStartX: tx,
        isAnimating: false,
      })
    }

    this.prevStep = initialStep
    this.currentStep = initialStep
    this.syncVisualState(false)
  }

  public setStep(step: number, speed: number): void {
    this.playbackSpeed = speed
    const steppedForward = step > this.prevStep && step - this.prevStep <= 3
    this.currentStep = step
    this.syncVisualState(steppedForward)
    this.prevStep = step
  }

  public setXrayMode(enabled: boolean): void {
    if (this.xrayMode === enabled) return
    this.xrayMode = enabled
    this.syncVisualState(false)
  }

  public setHovered(itemId: string | null): void {
    if (this.hoveredId === itemId) return
    this.hoveredId = itemId
    this.syncVisualState(false)
  }

  public setSelected(itemId: string | null): void {
    if (this.selectedId === itemId) return
    this.selectedId = itemId
    this.syncVisualState(false)
  }

  public setHighlightedSku(skuId: string | null): void {
    if (this.highlightedSkuId === skuId) return
    this.highlightedSkuId = skuId
    this.syncVisualState(false)
  }

  public getPickableMeshes(): THREE.Object3D[] {
    const meshes: THREE.Object3D[] = []
    this.entries.forEach((e) => {
      if (e.group.visible) meshes.push(e.mesh)
    })
    return meshes
  }

  public getPlacementById(itemId: string): Placement | null {
    return this.entries.get(itemId)?.placement ?? null
  }

  /**
   * Advances easeOutCubic X-axis slide-in animations for newly revealed boxes.
   */
  public update(now: number): void {
    const durationMs = Math.max(120, 360 / Math.max(1, this.playbackSpeed))
    let anyAnimating = false

    this.entries.forEach((entry) => {
      if (!entry.isAnimating) return
      const rawT = Math.min(1, Math.max(0, (now - entry.animStartTime) / durationMs))
      const eased = easeOutCubic(rawT)
      const curX =
        entry.animStartX + (entry.targetPos.x - entry.animStartX) * eased
      entry.group.position.set(curX, entry.targetPos.y, entry.targetPos.z)

      if (rawT >= 1) {
        entry.group.position.copy(entry.targetPos)
        entry.isAnimating = false
      } else {
        anyAnimating = true
      }
    })

    if (!anyAnimating && this.ghostGroup.children.length > 0) {
      this.clearGroup(this.ghostGroup)
    }
  }

  private syncVisualState(animateNewlyRevealed: boolean): void {
    const now = performance.now()
    const doorExteriorX = this.containerSpec
      ? (this.containerSpec.lengthMm * MM_TO_UNIT) / 2 + 0.85
      : 3.2

    this.clearGroup(this.ghostGroup)

    this.entries.forEach((entry) => {
      const { placement, group, material, edgeMaterial, targetPos } = entry
      const visible = placement.stepOrder <= this.currentStep
      group.visible = visible

      if (
        animateNewlyRevealed &&
        placement.stepOrder > this.prevStep &&
        placement.stepOrder <= this.currentStep
      ) {
        entry.animStartTime = now
        entry.animStartX = Math.max(targetPos.x + 1.15, Math.min(doorExteriorX, targetPos.x + 2.2))
        entry.isAnimating = true

        if (placement.stepOrder === this.currentStep) {
          const gGeo = new THREE.BoxGeometry(
            placement.dx * MM_TO_UNIT,
            placement.dy * MM_TO_UNIT,
            placement.dz * MM_TO_UNIT
          )
          const ghost = new THREE.LineSegments(
            new THREE.EdgesGeometry(gGeo),
            new THREE.LineBasicMaterial({
              color: '#22d3ee',
              transparent: true,
              opacity: 0.9,
            })
          )
          ghost.position.copy(targetPos)
          this.ghostGroup.add(ghost)
        }
      } else if (!visible) {
        entry.isAnimating = false
        group.position.copy(targetPos)
      }

      const id = placement.itemId
      const isHovered = this.hoveredId === id
      const isSelected = this.selectedId === id
      const isSkuHighlighted =
        this.highlightedSkuId !== null &&
        placement.skuId === this.highlightedSkuId
      const hasFocusFilter =
        this.selectedId !== null || this.highlightedSkuId !== null

      if (this.xrayMode) {
        material.transparent = true
        material.depthWrite = false
        if (isSelected || isHovered) {
          material.opacity = 0.78
          material.emissive.set('#0284c7')
          material.emissiveIntensity = 0.36
          edgeMaterial.color.set('#38bdf8')
          edgeMaterial.opacity = 1
        } else if (isSkuHighlighted) {
          material.opacity = 0.76
          material.emissive.set('#d97706')
          material.emissiveIntensity = 0.38
          edgeMaterial.color.set('#fbbf24')
          edgeMaterial.opacity = 1
        } else {
          material.opacity = hasFocusFilter ? 0.16 : 0.3
          material.emissive.set('#000000')
          material.emissiveIntensity = 0
          edgeMaterial.color.set(placement.color)
          edgeMaterial.opacity = hasFocusFilter ? 0.4 : 0.92
        }
      } else if (isSelected || isHovered) {
        material.transparent = false
        material.depthWrite = true
        material.opacity = 1
        material.emissive.set(isSelected ? '#0284c7' : '#0891b2')
        material.emissiveIntensity = isSelected ? 0.34 : 0.22
        edgeMaterial.color.set('#38bdf8')
        edgeMaterial.opacity = 1
      } else if (isSkuHighlighted) {
        material.transparent = false
        material.depthWrite = true
        material.opacity = 1
        material.emissive.set('#d97706')
        material.emissiveIntensity = 0.38
        edgeMaterial.color.set('#fbbf24')
        edgeMaterial.opacity = 1
      } else if (hasFocusFilter) {
        material.transparent = true
        material.depthWrite = true
        material.opacity = 0.26
        material.emissive.set('#000000')
        material.emissiveIntensity = 0
        edgeMaterial.color.set('#1e293b')
        edgeMaterial.opacity = 0.38
      } else {
        material.transparent = false
        material.depthWrite = true
        material.opacity = 1
        material.emissive.set('#000000')
        material.emissiveIntensity = 0
        edgeMaterial.color.set('#090e1a')
        edgeMaterial.opacity = 0.82
      }

      material.needsUpdate = true
    })
  }

  private clearEntries(): void {
    this.entries.clear()
    this.clearGroup(this.group)
  }

  private clearGroup(grp: THREE.Group): void {
    while (grp.children.length > 0) {
      const child = grp.children[0]
      grp.remove(child)
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose()
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose())
          } else {
            obj.material.dispose()
          }
        }
      })
    }
  }

  public dispose(): void {
    this.clearEntries()
    this.clearGroup(this.ghostGroup)
    Object.values(this.textures).forEach((t) => t.dispose())
  }
}
