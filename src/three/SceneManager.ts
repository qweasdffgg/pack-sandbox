import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type {
  CameraPreset,
  CoGReport,
  ContainerSpec,
  PackingConstraints,
  Placement,
} from '../types/packing'
import { CameraPresetController } from './CameraPresets'
import { ContainerMesh } from './ContainerMesh'
import { CargoRenderer } from './CargoRenderer'
import { CogIndicator } from './CogIndicator'

export interface SceneHoverEvent {
  placement: Placement
  x: number
  y: number
}

function createDarkGradientBackdrop(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')!

  const grad = ctx.createRadialGradient(256, 210, 20, 256, 256, 360)
  grad.addColorStop(0, '#131b2c')
  grad.addColorStop(0.55, '#0b0f17')
  grad.addColorStop(1, '#06090f')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 512, 512)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Pure TypeScript Three.js Scene Orchestrator (NEVER wrapped in Vue reactivity).
 * Manages WebGLRenderer, 3-point + Hemisphere lighting, damped OrbitControls,
 * Raycaster picking, ResizeObserver responsiveness, and full GPU disposal.
 */
export class SceneManager {
  private mount: HTMLElement
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private renderer: THREE.WebGLRenderer
  private controls: OrbitControls
  private resizeObserver: ResizeObserver

  private backdropTex: THREE.CanvasTexture
  private worldGrid: THREE.GridHelper
  private shadowPlane: THREE.Mesh

  private containerMesh: ContainerMesh
  private cargoRenderer: CargoRenderer
  private cogIndicator: CogIndicator
  private cameraPresets: CameraPresetController

  private containerSpec: ContainerSpec | null = null
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2()
  private pointerDown = { x: 0, y: 0 }

  private rafId = 0
  private lastFrameTime = performance.now()
  private onHover: (event: SceneHoverEvent | null) => void
  private onSelect: (itemId: string | null) => void
  private onCameraManualOrbit?: () => void

  constructor(
    mount: HTMLElement,
    callbacks: {
      onHover: (event: SceneHoverEvent | null) => void
      onSelect: (itemId: string | null) => void
      onCameraManualOrbit?: () => void
    }
  ) {
    this.mount = mount
    this.onHover = callbacks.onHover
    this.onSelect = callbacks.onSelect
    this.onCameraManualOrbit = callbacks.onCameraManualOrbit

    // Scene with dark studio gradient backdrop (#0B0F17)
    this.scene = new THREE.Scene()
    this.backdropTex = createDarkGradientBackdrop()
    this.scene.background = this.backdropTex
    this.scene.fog = new THREE.FogExp2('#0B0F17', 0.022)

    const w = Math.max(1, mount.clientWidth)
    const h = Math.max(1, mount.clientHeight)
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 100)

    // Antialiased WebGLRenderer (pixelRatio <= 2, ACESFilmicToneMapping)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(w, h)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.08
    mount.appendChild(this.renderer.domElement)

    // Damped OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.075
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02
    this.controls.minDistance = 1.4
    this.controls.maxDistance = 32
    this.controls.addEventListener('start', () => {
      this.cameraPresets.cancel()
      this.onCameraManualOrbit?.()
    })

    // 3-Point Studio Lighting + Hemisphere Ambient Light
    const hemi = new THREE.HemisphereLight('#d4ebff', '#162033', 0.92)
    this.scene.add(hemi)

    const keyLight = new THREE.DirectionalLight('#fff8ed', 1.45)
    keyLight.position.set(9, 14, 10)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.near = 0.5
    keyLight.shadow.camera.far = 40
    keyLight.shadow.camera.left = -10
    keyLight.shadow.camera.right = 10
    keyLight.shadow.camera.top = 10
    keyLight.shadow.camera.bottom = -10
    keyLight.shadow.bias = -0.0005
    this.scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight('#38bdf8', 0.65)
    fillLight.position.set(-9, 6, -8)
    this.scene.add(fillLight)

    const rimLight = new THREE.DirectionalLight('#f59e0b', 0.34)
    rimLight.position.set(5, 4, -11)
    this.scene.add(rimLight)

    // Ground grid & shadow plane
    this.worldGrid = new THREE.GridHelper(32, 32, '#1e3554', '#101b2e')
    this.worldGrid.position.y = -0.06
    this.scene.add(this.worldGrid)

    this.shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 42),
      new THREE.ShadowMaterial({ opacity: 0.36 })
    )
    this.shadowPlane.rotation.x = -Math.PI / 2
    this.shadowPlane.position.y = -0.056
    this.shadowPlane.receiveShadow = true
    this.scene.add(this.shadowPlane)

    // Sub-modules
    this.containerMesh = new ContainerMesh()
    this.cargoRenderer = new CargoRenderer()
    this.cogIndicator = new CogIndicator()
    this.cameraPresets = new CameraPresetController()

    this.scene.add(this.containerMesh.group)
    this.scene.add(this.cargoRenderer.group)
    this.scene.add(this.cargoRenderer.ghostGroup)
    this.scene.add(this.cogIndicator.group)

    // Raycaster pointer handlers
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove)
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown)
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp)
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave)

    // ResizeObserver auto-fit
    this.resizeObserver = new ResizeObserver(() => {
      const nw = Math.max(1, this.mount.clientWidth)
      const nh = Math.max(1, this.mount.clientHeight)
      this.camera.aspect = nw / nh
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(nw, nh)
    })
    this.resizeObserver.observe(this.mount)

    this.lastFrameTime = performance.now()
    this.animate(this.lastFrameTime)
  }

  public setContainer(spec: ContainerSpec, snapCamera = false): void {
    const isNewDim =
      !this.containerSpec ||
      this.containerSpec.lengthMm !== spec.lengthMm ||
      this.containerSpec.widthMm !== spec.widthMm ||
      this.containerSpec.heightMm !== spec.heightMm
    this.containerSpec = { ...spec }
    this.containerMesh.update(this.containerSpec)
    if (isNewDim || snapCamera) {
      this.cameraPresets.transitionTo(
        this.camera,
        this.controls,
        'iso',
        this.containerSpec,
        true
      )
    }
  }

  public setPlacements(placements: Placement[], initialStep: number): void {
    if (!this.containerSpec) return
    this.cargoRenderer.setPlacements(placements, this.containerSpec, initialStep)
  }

  public setCurrentStep(step: number, speed: number): void {
    this.cargoRenderer.setStep(step, speed)
  }

  public setXrayMode(enabled: boolean): void {
    this.cargoRenderer.setXrayMode(enabled)
  }

  public setSelectedItem(itemId: string | null): void {
    this.cargoRenderer.setSelected(itemId)
  }

  public setHighlightedSku(skuId: string | null): void {
    this.cargoRenderer.setHighlightedSku(skuId)
  }

  public updateCoG(
    cog: CoGReport,
    constraints: PackingConstraints,
    visible: boolean
  ): void {
    if (!this.containerSpec) return
    this.cogIndicator.setTarget(cog, this.containerSpec, constraints, visible)
  }

  public setCameraPreset(preset: CameraPreset): void {
    if (!this.containerSpec) return
    this.cameraPresets.transitionTo(
      this.camera,
      this.controls,
      preset,
      this.containerSpec,
      false
    )
  }

  /**
   * On-demand high-resolution PNG snapshot without enabling preserveDrawingBuffer.
   * Performs a single synchronous render pass right before reading the canvas buffer.
   */
  public captureSnapshotPng(): string {
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  private pickItem(clientX: number, clientY: number): Placement | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)

    const hits = this.raycaster.intersectObjects(
      this.cargoRenderer.getPickableMeshes(),
      false
    )
    if (hits.length === 0) return null
    const id = hits[0].object.userData?.itemId as string | undefined
    return id ? this.cargoRenderer.getPlacementById(id) : null
  }

  private handlePointerMove = (e: PointerEvent) => {
    const hit = this.pickItem(e.clientX, e.clientY)
    this.cargoRenderer.setHovered(hit ? hit.itemId : null)

    if (hit) {
      this.renderer.domElement.style.cursor = 'pointer'
      const rect = this.mount.getBoundingClientRect()
      this.onHover({
        placement: hit,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      })
    } else {
      this.renderer.domElement.style.cursor = 'grab'
      this.onHover(null)
    }
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDown = { x: e.clientX, y: e.clientY }
  }

  private handlePointerUp = (e: PointerEvent) => {
    if (
      Math.hypot(e.clientX - this.pointerDown.x, e.clientY - this.pointerDown.y) >
      6
    ) {
      return
    }
    const hit = this.pickItem(e.clientX, e.clientY)
    const nextId = hit ? hit.itemId : null
    this.cargoRenderer.setSelected(nextId)
    this.onSelect(nextId)
  }

  private handlePointerLeave = () => {
    this.cargoRenderer.setHovered(null)
    this.onHover(null)
  }

  private animate = (now: number) => {
    this.rafId = requestAnimationFrame(this.animate)
    const dtSeconds = Math.max(0.001, (now - this.lastFrameTime) / 1000)
    this.lastFrameTime = now

    this.cameraPresets.update(now, this.camera, this.controls)
    this.cargoRenderer.update(now)
    this.cogIndicator.update(now, dtSeconds)

    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId)
    this.resizeObserver.disconnect()
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove)
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown)
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp)
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave)

    this.containerMesh.dispose()
    this.cargoRenderer.dispose()
    this.cogIndicator.dispose()
    this.backdropTex.dispose()
    this.worldGrid.geometry.dispose()
    ;(this.worldGrid.material as THREE.Material).dispose()
    this.shadowPlane.geometry.dispose()
    ;(this.shadowPlane.material as THREE.Material).dispose()

    this.controls.dispose()
    this.renderer.dispose()
    if (this.renderer.domElement.parentNode === this.mount) {
      this.mount.removeChild(this.renderer.domElement)
    }
  }
}
