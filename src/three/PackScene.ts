import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type {
  CameraPreset,
  CargoCategory,
  CoGReport,
  ContainerSpec,
  PackingConstraints,
  Placement,
  ViewMode,
} from '../types/packing'
import {
  createContainerWallTexture,
  createDoorPortalBannerTexture,
  createMetricFloorTexture,
  createPackageTexture,
} from './textures'

/** Spec Section 5: 1000 mm = 1.0 Three.js unit; 2 mm shrink = 0.002 units */
const MM_TO_UNIT = 0.001
const RENDER_SHRINK_UNITS = 0.002

export interface HoverPayload {
  placement: Placement
  x: number
  y: number
}

interface BoxRenderEntry {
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

export class PackScene {
  private mount: HTMLElement
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private renderer: THREE.WebGLRenderer
  private controls: OrbitControls
  private resizeObserver: ResizeObserver

  private containerGroup = new THREE.Group()
  private boxesGroup = new THREE.Group()
  private cogGroup = new THREE.Group()
  private ghostGroup = new THREE.Group()
  private wallMeshes: THREE.Mesh[] = []

  private packageTextures: Record<CargoCategory, THREE.CanvasTexture>
  private wallTexture: THREE.CanvasTexture
  private bannerTexture: THREE.CanvasTexture
  private floorTexture: THREE.CanvasTexture | null = null

  private boxEntries = new Map<string, BoxRenderEntry>()
  private containerSpec: ContainerSpec | null = null
  private visibleStep = 0
  private prevVisibleStep = 0
  private viewMode: ViewMode = 'xray'
  private showCoG = true
  private hoveredItemId: string | null = null
  private selectedItemId: string | null = null
  private playbackSpeed = 1

  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2()
  private pointerDownPos = { x: 0, y: 0 }

  private cameraGoal = {
    pos: new THREE.Vector3(),
    target: new THREE.Vector3(),
    active: false,
  }

  private rafId = 0
  private onHoverCallback: (payload: HoverPayload | null) => void
  private onSelectCallback: (itemId: string | null) => void

  constructor(
    mount: HTMLElement,
    callbacks: {
      onHover: (payload: HoverPayload | null) => void
      onSelect: (itemId: string | null) => void
    }
  ) {
    this.mount = mount
    this.onHoverCallback = callbacks.onHover
    this.onSelectCallback = callbacks.onSelect

    // Scene & industrial dark atmosphere
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#090d16')
    this.scene.fog = new THREE.FogExp2('#090d16', 0.024)

    const w = Math.max(1, mount.clientWidth)
    const h = Math.max(1, mount.clientHeight)
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 100)

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(w, h)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.08
    mount.appendChild(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02
    this.controls.minDistance = 1.4
    this.controls.maxDistance = 32
    this.controls.addEventListener('start', () => {
      this.cameraGoal.active = false
    })

    // 3-Point Studio Lighting + Hemisphere Ambient Light (Spec Section 5)
    const hemi = new THREE.HemisphereLight('#cfe8ff', '#162033', 0.9)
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

    const fillLight = new THREE.DirectionalLight('#38bdf8', 0.62)
    fillLight.position.set(-9, 6, -8)
    this.scene.add(fillLight)

    const backRimLight = new THREE.DirectionalLight('#f59e0b', 0.32)
    backRimLight.position.set(5, 4, -11)
    this.scene.add(backRimLight)

    // World technical floor grid & shadow receiver
    const worldGrid = new THREE.GridHelper(30, 30, '#1e3554', '#111c2f')
    worldGrid.position.y = -0.06
    this.scene.add(worldGrid)

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.36 })
    )
    shadowPlane.rotation.x = -Math.PI / 2
    shadowPlane.position.y = -0.056
    shadowPlane.receiveShadow = true
    this.scene.add(shadowPlane)

    this.scene.add(this.containerGroup)
    this.scene.add(this.boxesGroup)
    this.scene.add(this.cogGroup)
    this.scene.add(this.ghostGroup)

    // Pre-generate reusable procedural textures
    this.packageTextures = {
      heavy: createPackageTexture('heavy'),
      pallet: createPackageTexture('pallet'),
      standard: createPackageTexture('standard'),
      fragile: createPackageTexture('fragile'),
      long: createPackageTexture('long'),
    }
    this.wallTexture = createContainerWallTexture()
    this.bannerTexture = createDoorPortalBannerTexture()

    // Pointer listeners
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove)
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown)
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp)
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave)

    // Responsive ResizeObserver
    this.resizeObserver = new ResizeObserver(() => {
      const nw = Math.max(1, this.mount.clientWidth)
      const nh = Math.max(1, this.mount.clientHeight)
      this.camera.aspect = nw / nh
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(nw, nh)
    })
    this.resizeObserver.observe(this.mount)

    this.animate(performance.now())
  }

  public setContainer(spec: ContainerSpec): void {
    const unchanged =
      this.containerSpec &&
      this.containerSpec.lengthMm === spec.lengthMm &&
      this.containerSpec.widthMm === spec.widthMm &&
      this.containerSpec.heightMm === spec.heightMm &&
      this.containerSpec.id === spec.id

    this.containerSpec = { ...spec }
    if (unchanged) return

    this.clearGroup(this.containerGroup)
    this.wallMeshes = []
    if (this.floorTexture) {
      this.floorTexture.dispose()
      this.floorTexture = null
    }

    const L = spec.lengthMm * MM_TO_UNIT
    const W = spec.widthMm * MM_TO_UNIT
    const H = spec.heightMm * MM_TO_UNIT

    // 1. Metric-grid calibrated deck floor
    this.floorTexture = createMetricFloorTexture(spec.lengthMm, spec.widthMm)
    const floorDeck = new THREE.Mesh(
      new THREE.BoxGeometry(L, 0.055, W),
      new THREE.MeshStandardMaterial({
        map: this.floorTexture,
        roughness: 0.78,
        metalness: 0.14,
      })
    )
    floorDeck.position.set(0, -0.028, 0)
    floorDeck.receiveShadow = true
    this.containerGroup.add(floorDeck)

    // 2. Industrial dark metallic corner pillars & top/bottom frame beams
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#263449',
      roughness: 0.45,
      metalness: 0.72,
    })
    const postSize = 0.045
    const corners = [
      [-L / 2, -W / 2],
      [-L / 2, W / 2],
      [L / 2, -W / 2],
      [L / 2, W / 2],
    ]
    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(postSize, H + 0.06, postSize),
        frameMat
      )
      post.position.set(cx, H / 2, cz)
      this.containerGroup.add(post)
    }

    // Crisp structural wireframe outline
    const outerFrame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(L, H, W)),
      new THREE.LineBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.78,
      })
    )
    outerFrame.position.set(0, H / 2, 0)
    this.containerGroup.add(outerFrame)

    // 3. Semi-transparent corrugated side/front/roof panels (normals pointing inward)
    const makePanelMat = (opacity: number) =>
      new THREE.MeshStandardMaterial({
        color: '#1b2d45',
        map: this.wallTexture,
        transparent: true,
        opacity,
        roughness: 0.58,
        metalness: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      })

    const frontWall = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      makePanelMat(0.24)
    )
    frontWall.rotation.y = Math.PI / 2
    frontWall.position.set(-L / 2, H / 2, 0)
    frontWall.userData = { baseOpacity: 0.24 }
    this.containerGroup.add(frontWall)

    const leftWall = new THREE.Mesh(
      new THREE.PlaneGeometry(L, H),
      makePanelMat(0.14)
    )
    leftWall.position.set(0, H / 2, -W / 2)
    leftWall.userData = { baseOpacity: 0.14 }
    this.containerGroup.add(leftWall)

    const rightWall = new THREE.Mesh(
      new THREE.PlaneGeometry(L, H),
      makePanelMat(0.1)
    )
    rightWall.rotation.y = Math.PI
    rightWall.position.set(0, H / 2, W / 2)
    rightWall.userData = { baseOpacity: 0.1 }
    this.containerGroup.add(rightWall)

    const roofWall = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      makePanelMat(0.06)
    )
    roofWall.rotation.x = Math.PI / 2
    roofWall.position.set(0, H, 0)
    roofWall.userData = { baseOpacity: 0.06 }
    this.containerGroup.add(roofWall)

    this.wallMeshes = [frontWall, leftWall, rightWall, roofWall]
    this.applyViewModeToWalls()

    // 4. Prominent "车门装车口" Loading Portal at X = L (Section 5 requirement)
    const doorPortalGroup = new THREE.Group()

    // Glowing amber sill bar at X = +L/2
    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.045, W + 0.08),
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#f59e0b',
        emissiveIntensity: 0.32,
        roughness: 0.4,
      })
    )
    sill.position.set(L / 2 + 0.03, -0.02, 0)
    doorPortalGroup.add(sill)

    // Overhead gantry banner above the rear door opening
    const bannerGeo = new THREE.PlaneGeometry(Math.min(W, 2.3), 0.34)
    const bannerMat = new THREE.MeshBasicMaterial({
      map: this.bannerTexture,
      side: THREE.DoubleSide,
    })
    const banner = new THREE.Mesh(bannerGeo, bannerMat)
    banner.rotation.y = Math.PI / 2
    banner.position.set(L / 2 + 0.03, H + 0.22, 0)
    doorPortalGroup.add(banner)

    // Open double rear doors hinged outward at 120°
    const leafW = W * 0.48
    const doorMat = new THREE.MeshStandardMaterial({
      color: '#17253a',
      transparent: true,
      opacity: 0.34,
      roughness: 0.55,
      metalness: 0.5,
      side: THREE.DoubleSide,
    })
    const doorEdgeMat = new THREE.LineBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.8,
    })

    for (const side of [-1, 1]) {
      const hinge = new THREE.Group()
      hinge.position.set(L / 2, H / 2, (side * W) / 2)
      hinge.rotation.y = side * ((120 * Math.PI) / 180)
      const leafGeo = new THREE.BoxGeometry(0.036, H - 0.04, leafW)
      const leafMesh = new THREE.Mesh(leafGeo, doorMat)
      leafMesh.position.set(0, 0, (-side * leafW) / 2)
      hinge.add(leafMesh)

      const leafEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(leafGeo),
        doorEdgeMat
      )
      leafEdges.position.copy(leafMesh.position)
      hinge.add(leafEdges)
      doorPortalGroup.add(hinge)
    }

    // Subtle loading arrow chevrons on floor outside X = L pointing inward (-X)
    const arrowMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    })
    for (let i = 0; i < 2; i++) {
      const triShape = new THREE.Shape()
      triShape.moveTo(0, 0)
      triShape.lineTo(0.24, 0.22)
      triShape.lineTo(0.24, -0.22)
      triShape.closePath()
      const tri = new THREE.Mesh(new THREE.ShapeGeometry(triShape), arrowMat)
      tri.rotation.x = -Math.PI / 2
      tri.position.set(L / 2 + 0.3 + i * 0.34, -0.04, 0)
      doorPortalGroup.add(tri)
    }

    this.containerGroup.add(doorPortalGroup)
    this.setCameraPreset('iso', true)
  }

  public setPlacements(placements: Placement[], visibleStep: number): void {
    this.clearGroup(this.boxesGroup)
    this.clearGroup(this.ghostGroup)
    this.boxEntries.clear()

    if (!this.containerSpec) return
    const L = this.containerSpec.lengthMm * MM_TO_UNIT
    const W = this.containerSpec.widthMm * MM_TO_UNIT

    for (const p of placements) {
      // Shrink inward by exact 2 mm (0.002 Three.js units) to eliminate Z-fighting & sticking
      const bx = Math.max(0.02, p.dx * MM_TO_UNIT - RENDER_SHRINK_UNITS)
      const by = Math.max(0.02, p.dy * MM_TO_UNIT - RENDER_SHRINK_UNITS)
      const bz = Math.max(0.02, p.dz * MM_TO_UNIT - RENDER_SHRINK_UNITS)

      const geo = new THREE.BoxGeometry(bx, by, bz)
      const tex = this.packageTextures[p.category] ?? this.packageTextures.standard

      // Spec Section 5: MeshStandardMaterial(roughness: 0.65, metalness: 0.1)
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(p.color),
        map: tex,
        roughness: 0.65,
        metalness: 0.1,
      })

      const mesh = new THREE.Mesh(geo, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData = { itemId: p.itemId }

      // Mandatory dark EdgesGeometry outline
      const edgeMaterial = new THREE.LineBasicMaterial({
        color: '#0a0f1d',
        transparent: true,
        opacity: 0.78,
      })
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        edgeMaterial
      )

      const itemGroup = new THREE.Group()
      itemGroup.add(mesh)
      itemGroup.add(edges)

      // 1:1 coordinate mapping centered around origin
      const tx = -L / 2 + (p.x + p.dx / 2) * MM_TO_UNIT
      const ty = (p.y + p.dy / 2) * MM_TO_UNIT
      const tz = -W / 2 + (p.z + p.dz / 2) * MM_TO_UNIT
      const targetPos = new THREE.Vector3(tx, ty, tz)
      itemGroup.position.copy(targetPos)

      this.boxesGroup.add(itemGroup)
      this.boxEntries.set(p.itemId, {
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

    this.prevVisibleStep = visibleStep
    this.visibleStep = visibleStep
    this.syncBoxesVisualState(false)
  }

  public setVisibleStep(step: number, speed: number): void {
    this.playbackSpeed = speed
    const steppedForward =
      step > this.prevVisibleStep && step - this.prevVisibleStep <= 3
    this.visibleStep = step
    this.syncBoxesVisualState(steppedForward)
    this.prevVisibleStep = step
  }

  public setViewMode(mode: ViewMode): void {
    this.viewMode = mode
    this.applyViewModeToWalls()
    this.syncBoxesVisualState(false)
  }

  public setSelectedItem(itemId: string | null): void {
    this.selectedItemId = itemId
    this.syncBoxesVisualState(false)
  }

  public updateCoG(
    cog: CoGReport,
    constraints: PackingConstraints,
    showCoG: boolean
  ): void {
    this.showCoG = showCoG
    this.clearGroup(this.cogGroup)

    if (!this.showCoG || !this.containerSpec || this.visibleStep === 0) return

    const L = this.containerSpec.lengthMm * MM_TO_UNIT
    const W = this.containerSpec.widthMm * MM_TO_UNIT
    // Spec Section 5: balanced emerald #10B981, exceeded alert red #EF4444
    const statusHex = cog.isBalanced ? '#10B981' : '#EF4444'

    const cx = -L / 2 + cog.x * MM_TO_UNIT
    const cy = cog.y * MM_TO_UNIT
    const cz = -W / 2 + cog.z * MM_TO_UNIT

    // 1. Glowing CoG Sphere
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 22, 22),
      new THREE.MeshBasicMaterial({
        color: statusHex,
        depthTest: false,
        transparent: true,
        opacity: 0.96,
      })
    )
    sphere.position.set(cx, cy, cz)
    sphere.renderOrder = 999
    this.cogGroup.add(sphere)

    // Floor projection target ring
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.11, 0.16, 28),
      new THREE.MeshBasicMaterial({
        color: statusHex,
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
        opacity: 0.85,
      })
    )
    floorRing.name = 'cogPulseRing'
    floorRing.rotation.x = -Math.PI / 2
    floorRing.position.set(cx, 0.02, cz)
    floorRing.renderOrder = 998
    this.cogGroup.add(floorRing)

    // 2. Vertical Dashed Plumb Line dropping straight to container floor
    const plumbGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(cx, cy, cz),
      new THREE.Vector3(cx, 0.02, cz),
    ])
    const plumbLine = new THREE.Line(
      plumbGeo,
      new THREE.LineDashedMaterial({
        color: statusHex,
        dashSize: 0.09,
        gapSize: 0.06,
        depthTest: false,
        transparent: true,
        opacity: 0.92,
      })
    )
    plumbLine.computeLineDistances()
    plumbLine.renderOrder = 997
    this.cogGroup.add(plumbLine)

    // 3. Floor Safe Zone Rectangle (cogSafeXRatio × cogSafeZRatio)
    const safeLen = L * constraints.cogSafeXRatio
    const safeWid = W * constraints.cogSafeZRatio

    const safeFill = new THREE.Mesh(
      new THREE.PlaneGeometry(safeLen, safeWid),
      new THREE.MeshBasicMaterial({
        color: statusHex,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthTest: false,
      })
    )
    safeFill.rotation.x = -Math.PI / 2
    safeFill.position.set(0, 0.014, 0)
    safeFill.renderOrder = 994
    this.cogGroup.add(safeFill)

    const safeOutline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(safeLen, safeWid)),
      new THREE.LineBasicMaterial({
        color: statusHex,
        transparent: true,
        opacity: 0.85,
        depthTest: false,
      })
    )
    safeOutline.rotation.x = -Math.PI / 2
    safeOutline.position.set(0, 0.016, 0)
    safeOutline.renderOrder = 995
    this.cogGroup.add(safeOutline)

    // Offset vector on floor from center (0, 0) to CoG projection (cx, cz)
    const vecGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.022, 0),
      new THREE.Vector3(cx, 0.022, cz),
    ])
    const vecLine = new THREE.Line(
      vecGeo,
      new THREE.LineBasicMaterial({
        color: statusHex,
        depthTest: false,
        transparent: true,
        opacity: 0.9,
      })
    )
    vecLine.renderOrder = 996
    this.cogGroup.add(vecLine)
  }

  public setCameraPreset(preset: CameraPreset, instant = false): void {
    if (!this.containerSpec) return
    const L = this.containerSpec.lengthMm * MM_TO_UNIT
    const W = this.containerSpec.widthMm * MM_TO_UNIT
    const H = this.containerSpec.heightMm * MM_TO_UNIT
    const diag = Math.sqrt(L * L + W * W + H * H)

    const target = new THREE.Vector3(0, H * 0.45, 0)
    const pos = new THREE.Vector3()

    switch (preset) {
      case 'iso':
        pos.set(L * 0.68 + 1.35, H * 1.25 + 1.05, W * 1.4 + 1.65)
        break
      case 'top':
        pos.set(0.01, Math.max(L, W) * 1.26 + 1.1, 0.01)
        break
      case 'side':
        pos.set(0, H * 0.52, diag * 1.04 + 0.7)
        break
      case 'door':
        // Direct loading door view from X = +L looking inward along -X
        pos.set(L * 0.5 + diag * 0.88 + 0.6, H * 0.65, 0.01)
        break
    }

    if (instant) {
      this.camera.position.copy(pos)
      this.controls.target.copy(target)
      this.controls.update()
      this.cameraGoal.active = false
    } else {
      this.cameraGoal = { pos, target, active: true }
    }
  }

  public capturePng(): string {
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  private applyViewModeToWalls(): void {
    for (const wall of this.wallMeshes) {
      const mat = wall.material as THREE.MeshStandardMaterial
      const baseOp = (wall.userData?.baseOpacity as number) ?? 0.14
      if (this.viewMode === 'xray') {
        wall.visible = true
        mat.opacity = baseOp
        mat.side = THREE.DoubleSide
      } else if (this.viewMode === 'solid') {
        wall.visible = true
        mat.opacity = 0.76
        mat.side = THREE.FrontSide
      } else {
        wall.visible = false
      }
      mat.needsUpdate = true
    }
  }

  private syncBoxesVisualState(animateNewlyRevealed: boolean): void {
    const now = performance.now()
    const doorStartX = this.containerSpec
      ? (this.containerSpec.lengthMm * MM_TO_UNIT) / 2 + 0.75
      : 3.0

    this.clearGroup(this.ghostGroup)

    this.boxEntries.forEach((entry) => {
      const { placement, group, material, edgeMaterial, targetPos } = entry
      const visible = placement.stepOrder <= this.visibleStep
      group.visible = visible

      // Slide-in animation from rear loading door along -X (Spec Section 5)
      if (
        animateNewlyRevealed &&
        placement.stepOrder > this.prevVisibleStep &&
        placement.stepOrder <= this.visibleStep
      ) {
        entry.animStartTime = now
        // Slide smoothly along X from door direction toward resting X
        entry.animStartX = Math.min(doorStartX, targetPos.x + 1.45)
        entry.isAnimating = true

        if (placement.stepOrder === this.visibleStep) {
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
              opacity: 0.92,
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
      const isHovered = this.hoveredItemId === id
      const isSelected = this.selectedItemId === id

      if (this.viewMode === 'wireframe') {
        material.transparent = true
        material.opacity = isHovered || isSelected ? 0.55 : 0.16
        material.emissive.set('#000000')
        material.emissiveIntensity = 0
        edgeMaterial.color.set(placement.color)
        edgeMaterial.opacity = 0.95
      } else if (isSelected || isHovered) {
        material.transparent = false
        material.opacity = 1
        material.emissive.set(isSelected ? '#0284c7' : '#0891b2')
        material.emissiveIntensity = isSelected ? 0.36 : 0.24
        edgeMaterial.color.set('#38bdf8')
        edgeMaterial.opacity = 1
      } else if (this.selectedItemId) {
        material.transparent = true
        material.opacity = 0.34
        material.emissive.set('#000000')
        material.emissiveIntensity = 0
        edgeMaterial.color.set('#1e293b')
        edgeMaterial.opacity = 0.45
      } else {
        material.transparent = false
        material.opacity = 1
        material.emissive.set('#000000')
        material.emissiveIntensity = 0
        edgeMaterial.color.set('#0a0f1d')
        edgeMaterial.opacity = 0.78
      }

      material.needsUpdate = true
    })
  }

  private pickPlacement(clientX: number, clientY: number): Placement | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)

    const meshes: THREE.Object3D[] = []
    this.boxEntries.forEach((e) => {
      if (e.group.visible) meshes.push(e.mesh)
    })

    const hits = this.raycaster.intersectObjects(meshes, false)
    if (hits.length === 0) return null
    const id = hits[0].object.userData?.itemId as string | undefined
    if (!id) return null
    return this.boxEntries.get(id)?.placement ?? null
  }

  private handlePointerMove = (e: PointerEvent) => {
    const hit = this.pickPlacement(e.clientX, e.clientY)
    const nextHoverId = hit ? hit.itemId : null
    if (nextHoverId !== this.hoveredItemId) {
      this.hoveredItemId = nextHoverId
      this.syncBoxesVisualState(false)
    }

    if (hit) {
      this.renderer.domElement.style.cursor = 'pointer'
      const rect = this.mount.getBoundingClientRect()
      this.onHoverCallback({
        placement: hit,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      })
    } else {
      this.renderer.domElement.style.cursor = 'grab'
      this.onHoverCallback(null)
    }
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY }
  }

  private handlePointerUp = (e: PointerEvent) => {
    const d = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y
    )
    if (d > 6) return
    const hit = this.pickPlacement(e.clientX, e.clientY)
    this.selectedItemId = hit ? hit.itemId : null
    this.syncBoxesVisualState(false)
    this.onSelectCallback(this.selectedItemId)
  }

  private handlePointerLeave = () => {
    if (this.hoveredItemId !== null) {
      this.hoveredItemId = null
      this.syncBoxesVisualState(false)
    }
    this.onHoverCallback(null)
  }

  private animate = (now: number) => {
    this.rafId = requestAnimationFrame(this.animate)

    if (this.cameraGoal.active) {
      this.camera.position.lerp(this.cameraGoal.pos, 0.1)
      this.controls.target.lerp(this.cameraGoal.target, 0.1)
      if (
        this.camera.position.distanceTo(this.cameraGoal.pos) < 0.02 &&
        this.controls.target.distanceTo(this.cameraGoal.target) < 0.02
      ) {
        this.cameraGoal.active = false
      }
    }

    // Smooth X-axis slide-in animation from rear door into exact placement
    const animDur = Math.max(110, 340 / Math.max(0.5, this.playbackSpeed))
    this.boxEntries.forEach((entry) => {
      if (!entry.isAnimating) return
      const t = Math.min(1, (now - entry.animStartTime) / animDur)
      const eased = 1 - Math.pow(1 - t, 3)
      const curX =
        entry.animStartX + (entry.targetPos.x - entry.animStartX) * eased
      entry.group.position.set(curX, entry.targetPos.y, entry.targetPos.z)
      if (t >= 1) {
        entry.group.position.copy(entry.targetPos)
        entry.isAnimating = false
      }
    })

    const pulseRing = this.cogGroup.getObjectByName('cogPulseRing')
    if (pulseRing) {
      const s = 1 + Math.sin(now * 0.005) * 0.14
      pulseRing.scale.set(s, s, 1)
    }

    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0]
      group.remove(child)
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments || obj instanceof THREE.Line) {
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
    cancelAnimationFrame(this.rafId)
    this.resizeObserver.disconnect()
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove)
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown)
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp)
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave)
    this.clearGroup(this.containerGroup)
    this.clearGroup(this.boxesGroup)
    this.clearGroup(this.cogGroup)
    this.clearGroup(this.ghostGroup)
    Object.values(this.packageTextures).forEach((t) => t.dispose())
    this.wallTexture.dispose()
    this.bannerTexture.dispose()
    this.floorTexture?.dispose()
    this.controls.dispose()
    this.renderer.dispose()
    if (this.renderer.domElement.parentNode === this.mount) {
      this.mount.removeChild(this.renderer.domElement)
    }
  }
}
