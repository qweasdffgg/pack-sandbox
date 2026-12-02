import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { CameraPreset, ContainerSpec } from '../types/packing'

const MM_TO_UNIT = 0.001

export interface CameraPose {
  position: THREE.Vector3
  target: THREE.Vector3
}

/**
 * Computes aspect-aware engineering camera poses so the full container,
 * overhead LOADING PORTAL gantry, and hinged open rear doors always fit comfortably
 * inside both narrow (~1:1) and wide (~16:9) 3D viewports without clipping UI overlays.
 */
export function computeCameraPresetPose(
  preset: CameraPreset,
  container: ContainerSpec,
  fovDeg = 40,
  aspect = 1.15
): CameraPose {
  const L = container.lengthMm * MM_TO_UNIT
  const W = container.widthMm * MM_TO_UNIT
  const H = container.heightMm * MM_TO_UNIT

  const safeAspect = Math.max(0.65, Math.min(2.6, Number.isFinite(aspect) ? aspect : 1.15))
  const vFovRad = THREE.MathUtils.degToRad(fovDeg)
  const tanHalfV = Math.tan(vFovRad / 2)
  const tanHalfH = tanHalfV * safeAspect

  // Include open hinged rear doors (+0.75m along +X, +0.35m along ±Z) and gantry sign (+0.45m height)
  const doorExtX = Math.min(1.05, W * 0.42)
  const totalSpanX = L + doorExtX
  const totalSpanZ = W + Math.min(0.95, W * 0.36)
  const totalSpanY = H + 0.48

  // Center X slightly toward the door end so the hinged doors + gantry balance visually
  const centerX = doorExtX * 0.28
  // Slight vertical target offset leaves breathing room for top KPI strip & bottom playback console
  const centerY = H * 0.47

  const fitDist = (projW: number, projH: number, projDepth: number, margin = 1.24) => {
    const dH = (projW * 0.5 * margin) / tanHalfH
    const dV = (projH * 0.5 * margin) / tanHalfV
    return Math.max(dH, dV) + projDepth * 0.5
  }

  const target = new THREE.Vector3(centerX, centerY, 0)
  const position = new THREE.Vector3()

  switch (preset) {
    case 'iso': {
      // Clean industrial 3/4 isometric direction viewing cab-left to door-right
      const dir = new THREE.Vector3(0.58, 0.48, 0.66).normalize()
      // Conservative projected extents along horizontal & vertical camera axes
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize()
      const up = new THREE.Vector3().crossVectors(dir, right).normalize()
      const projW =
        Math.abs(right.x) * totalSpanX +
        Math.abs(right.y) * totalSpanY +
        Math.abs(right.z) * totalSpanZ
      const projH =
        Math.abs(up.x) * totalSpanX +
        Math.abs(up.y) * totalSpanY +
        Math.abs(up.z) * totalSpanZ
      const projD =
        Math.abs(dir.x) * totalSpanX +
        Math.abs(dir.y) * totalSpanY +
        Math.abs(dir.z) * totalSpanZ

      const dist = fitDist(projW, projH, projD, 1.28)
      position.copy(target).addScaledVector(dir, dist)
      break
    }
    case 'top': {
      // True horizontal top-down plan view aligned with ECharts CoG target map (cab left, door right)
      // Tiny +Z offset (0.015) keeps OrbitControls up-axis aligned cleanly without 45° diagonal twist
      const dist = fitDist(totalSpanX, totalSpanZ, H, 1.32)
      target.set(centerX, H * 0.25, 0)
      position.set(centerX, H * 0.25 + dist, 0.015)
      break
    }
    case 'side': {
      // Orthogonal-feeling full-length side profile (cab left, loading door right)
      const dist = fitDist(totalSpanX, totalSpanY, totalSpanZ, 1.28)
      target.set(centerX, centerY, 0)
      position.set(centerX, H * 0.52, dist)
      break
    }
    case 'door': {
      // Direct rear loading portal view looking from X = +L inward along -X
      const dist = fitDist(totalSpanZ, totalSpanY, L, 1.26)
      target.set(0, centerY, 0)
      position.set(dist + 0.15, H * 0.58, 0.01)
      break
    }
  }

  return { position, target }
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

/**
 * Smooth easeOutCubic camera transition animator for quick engineering camera views.
 */
export class CameraPresetController {
  private active = false
  private startTime = 0
  private durationMs = 460
  private startPos = new THREE.Vector3()
  private startTarget = new THREE.Vector3()
  private endPos = new THREE.Vector3()
  private endTarget = new THREE.Vector3()

  public transitionTo(
    camera: THREE.PerspectiveCamera,
    controls: OrbitControls,
    preset: CameraPreset,
    container: ContainerSpec,
    instant = false
  ): void {
    const pose = computeCameraPresetPose(
      preset,
      container,
      camera.fov,
      camera.aspect
    )
    if (instant) {
      camera.position.copy(pose.position)
      controls.target.copy(pose.target)
      controls.update()
      this.active = false
      return
    }

    this.startPos.copy(camera.position)
    this.startTarget.copy(controls.target)
    this.endPos.copy(pose.position)
    this.endTarget.copy(pose.target)
    this.startTime = performance.now()
    this.active = true
  }

  public cancel(): void {
    this.active = false
  }

  public update(
    now: number,
    camera: THREE.PerspectiveCamera,
    controls: OrbitControls
  ): void {
    if (!this.active) return
    const elapsed = now - this.startTime
    const rawT = Math.min(1, Math.max(0, elapsed / this.durationMs))
    const eased = easeOutCubic(rawT)

    camera.position.lerpVectors(this.startPos, this.endPos, eased)
    controls.target.lerpVectors(this.startTarget, this.endTarget, eased)

    if (rawT >= 1) {
      camera.position.copy(this.endPos)
      controls.target.copy(this.endTarget)
      this.active = false
    }
  }
}
