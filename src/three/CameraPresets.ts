import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { CameraPreset, ContainerSpec } from '../types/packing'

const MM_TO_UNIT = 0.001

export interface CameraPose {
  position: THREE.Vector3
  target: THREE.Vector3
}

/**
 * Computes exact engineering camera poses scaled to container dimensions.
 */
export function computeCameraPresetPose(
  preset: CameraPreset,
  container: ContainerSpec
): CameraPose {
  const L = container.lengthMm * MM_TO_UNIT
  const W = container.widthMm * MM_TO_UNIT
  const H = container.heightMm * MM_TO_UNIT
  const diag = Math.sqrt(L * L + W * W + H * H)

  const target = new THREE.Vector3(0, H * 0.46, 0)
  const position = new THREE.Vector3()

  switch (preset) {
    case 'iso':
      position.set(L * 0.78 + 1.55, H * 1.38 + 1.18, W * 1.62 + 1.95)
      break
    case 'top':
      position.set(0.01, Math.max(L, W) * 1.25 + 1.1, 0.01)
      break
    case 'side':
      position.set(0, H * 0.52, diag * 1.05 + 0.65)
      break
    case 'door':
      // Direct rear loading portal view looking from X = +L inward along -X
      position.set(L * 0.5 + diag * 0.88 + 0.65, H * 0.62, 0.01)
      break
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
  private durationMs = 480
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
    const pose = computeCameraPresetPose(preset, container)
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
