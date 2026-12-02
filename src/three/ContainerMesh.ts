import * as THREE from 'three'
import type { ContainerSpec } from '../types/packing'

const MM_TO_UNIT = 0.001

/**
 * Builds procedural floor deck texture calibrated with 1.0m major ticks & 0.2m minor ticks.
 */
function createCalibratedFloorTexture(
  lengthMm: number,
  widthMm: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#0e1523'
  ctx.fillRect(0, 0, 1024, 512)

  const lengthM = lengthMm / 1000
  const widthM = widthMm / 1000

  // 0.2m minor grid lines + 1.0m major calibrated lines along X (length)
  const totalMinorX = Math.floor(lengthMm / 200)
  for (let i = 1; i <= totalMinorX; i++) {
    const mm = i * 200
    if (mm >= lengthMm) break
    const px = (mm / lengthMm) * 1024
    const isMajor = i % 5 === 0
    ctx.strokeStyle = isMajor
      ? 'rgba(56, 189, 248, 0.34)'
      : 'rgba(100, 116, 139, 0.14)'
    ctx.lineWidth = isMajor ? 2 : 1
    ctx.beginPath()
    ctx.moveTo(px, 0)
    ctx.lineTo(px, 512)
    ctx.stroke()

    if (isMajor) {
      ctx.font = 'bold 18px "JetBrains Mono", monospace'
      ctx.fillStyle = 'rgba(148, 163, 184, 0.78)'
      ctx.textAlign = 'left'
      ctx.fillText(`${mm / 1000}m`, px + 6, 26)
      ctx.fillText(`${mm / 1000}m`, px + 6, 498)
    }
  }

  // 0.2m minor grid lines + 1.0m major calibrated lines along Z (width)
  const totalMinorZ = Math.floor(widthMm / 200)
  for (let j = 1; j <= totalMinorZ; j++) {
    const mm = j * 200
    if (mm >= widthMm) break
    const py = (mm / widthMm) * 512
    const isMajor = j % 5 === 0
    ctx.strokeStyle = isMajor
      ? 'rgba(56, 189, 248, 0.24)'
      : 'rgba(100, 116, 139, 0.12)'
    ctx.lineWidth = isMajor ? 1.5 : 1
    ctx.beginPath()
    ctx.moveTo(0, py)
    ctx.lineTo(1024, py)
    ctx.stroke()
  }

  // Geometric center crosslines
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.28)'
  ctx.setLineDash([12, 8])
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, 256)
  ctx.lineTo(1024, 256)
  ctx.moveTo(512, 0)
  ctx.lineTo(512, 512)
  ctx.stroke()
  ctx.setLineDash([])

  // Bulkhead (X=0) & Loading Portal (X=L) markings
  ctx.font = 'bold 19px "Inter", "Microsoft YaHei", sans-serif'
  ctx.fillStyle = 'rgba(148, 163, 184, 0.55)'
  ctx.textAlign = 'left'
  ctx.fillText(`◀ 车头里端 (0m · ${widthM.toFixed(2)}m宽)`, 16, 244)

  ctx.fillStyle = 'rgba(245, 158, 11, 0.18)'
  ctx.fillRect(986, 0, 38, 512)
  ctx.fillStyle = 'rgba(251, 191, 36, 0.88)'
  ctx.textAlign = 'right'
  ctx.fillText(`装车入口 (${lengthM.toFixed(2)}m) ▶`, 976, 244)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function createCorrugatedWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#151f30'
  ctx.fillRect(0, 0, 512, 128)
  for (let x = 0; x < 512; x += 16) {
    const grad = ctx.createLinearGradient(x, 0, x + 16, 0)
    grad.addColorStop(0, '#0b1220')
    grad.addColorStop(0.4, '#25354b')
    grad.addColorStop(0.65, '#334660')
    grad.addColorStop(1, '#0b1220')
    ctx.fillStyle = grad
    ctx.fillRect(x, 0, 16, 128)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 1)
  return tex
}

function createLoadingPortalBanner(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 88
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#0c1322'
  ctx.fillRect(0, 0, 512, 88)

  ctx.fillStyle = '#f59e0b'
  for (let x = -36; x < 68; x += 20) {
    ctx.beginPath()
    ctx.moveTo(x, 88)
    ctx.lineTo(x + 11, 88)
    ctx.lineTo(x + 33, 0)
    ctx.lineTo(x + 22, 0)
    ctx.closePath()
    ctx.fill()
  }
  for (let x = 432; x < 540; x += 20) {
    ctx.beginPath()
    ctx.moveTo(x, 88)
    ctx.lineTo(x + 11, 88)
    ctx.lineTo(x + 33, 0)
    ctx.lineTo(x + 22, 0)
    ctx.closePath()
    ctx.fill()
  }

  ctx.strokeStyle = '#f59e0b'
  ctx.lineWidth = 3
  ctx.strokeRect(2, 2, 508, 84)

  ctx.font = 'bold 27px "Inter", "Microsoft YaHei", sans-serif'
  ctx.fillStyle = '#fbbf24'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('装车入口 · LOADING PORTAL', 256, 44)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Pure Three.js Industrial Container Hull:
 * - Scale: 1000 mm = 1.0 unit, centered around world origin
 * - Calibrated 1.0m / 0.2m metric floor grid
 * - Top/bottom ISO metallic corner anchor nodes
 * - Illuminated X = L loading entrance frame, hinged doors & directional arrows
 */
export class ContainerMesh {
  public readonly group = new THREE.Group()
  private wallTexture: THREE.CanvasTexture
  private bannerTexture: THREE.CanvasTexture
  private floorTexture: THREE.CanvasTexture | null = null
  private currentSpecKey = ''

  constructor() {
    this.wallTexture = createCorrugatedWallTexture()
    this.bannerTexture = createLoadingPortalBanner()
  }

  public update(spec: ContainerSpec): void {
    const key = `${spec.id}|${spec.lengthMm}|${spec.widthMm}|${spec.heightMm}`
    if (key === this.currentSpecKey) return
    this.currentSpecKey = key

    this.clearMeshChildren()
    if (this.floorTexture) {
      this.floorTexture.dispose()
      this.floorTexture = null
    }

    const L = spec.lengthMm * MM_TO_UNIT
    const W = spec.widthMm * MM_TO_UNIT
    const H = spec.heightMm * MM_TO_UNIT

    // 1. Calibrated Metric Floor Deck (1m major / 0.2m minor)
    this.floorTexture = createCalibratedFloorTexture(
      spec.lengthMm,
      spec.widthMm
    )
    const floorDeck = new THREE.Mesh(
      new THREE.BoxGeometry(L, 0.056, W),
      new THREE.MeshStandardMaterial({
        map: this.floorTexture,
        roughness: 0.78,
        metalness: 0.14,
      })
    )
    floorDeck.position.set(0, -0.028, 0)
    floorDeck.receiveShadow = true
    this.group.add(floorDeck)

    // 2. Industrial Metallic Structural Frame & Top/Bottom Corner Anchor Castings
    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#243247',
      roughness: 0.42,
      metalness: 0.72,
    })
    const anchorMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.8,
    })

    const corners: Array<[number, number]> = [
      [-L / 2, -W / 2],
      [-L / 2, W / 2],
      [L / 2, -W / 2],
      [L / 2, W / 2],
    ]

    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.044, H + 0.05, 0.044),
        pillarMat
      )
      post.position.set(cx, H / 2, cz)
      this.group.add(post)

      // Top corner anchor castings (顶部边角锚点)
      const topAnchor = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.085, 0.11),
        anchorMat
      )
      topAnchor.position.set(cx, H, cz)
      this.group.add(topAnchor)

      // Bottom base casting
      const botAnchor = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.06, 0.1),
        pillarMat
      )
      botAnchor.position.set(cx, -0.02, cz)
      this.group.add(botAnchor)
    }

    // Crisp CAD Wireframe Bounding Box
    const frameEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(L, H, W)),
      new THREE.LineBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.72,
      })
    )
    frameEdges.position.set(0, H / 2, 0)
    this.group.add(frameEdges)

    // 3. Semi-Transparent Dark Industrial Corrugated Hull Walls
    const makeWallMat = (opacity: number) =>
      new THREE.MeshStandardMaterial({
        color: '#182940',
        map: this.wallTexture,
        transparent: true,
        opacity,
        roughness: 0.56,
        metalness: 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
      })

    const frontBulkhead = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      makeWallMat(0.24)
    )
    frontBulkhead.rotation.y = Math.PI / 2
    frontBulkhead.position.set(-L / 2, H / 2, 0)
    this.group.add(frontBulkhead)

    const leftWall = new THREE.Mesh(
      new THREE.PlaneGeometry(L, H),
      makeWallMat(0.12)
    )
    leftWall.position.set(0, H / 2, -W / 2)
    this.group.add(leftWall)

    const rightWall = new THREE.Mesh(
      new THREE.PlaneGeometry(L, H),
      makeWallMat(0.09)
    )
    rightWall.rotation.y = Math.PI
    rightWall.position.set(0, H / 2, W / 2)
    this.group.add(rightWall)

    const roof = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      makeWallMat(0.05)
    )
    roof.rotation.x = Math.PI / 2
    roof.position.set(0, H, 0)
    this.group.add(roof)

    // 4. Prominent X = L Loading Entrance Portal Frame, Hinged Doors & Floor Chevrons
    const portalMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 0.35,
      roughness: 0.38,
      metalness: 0.45,
    })

    // Amber illuminated portal threshold & vertical side frames at X = +L/2
    const sillBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.044, W + 0.09),
      portalMat
    )
    sillBar.position.set(L / 2 + 0.025, -0.02, 0)
    this.group.add(sillBar)

    const headerBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.05, W + 0.09),
      portalMat
    )
    headerBar.position.set(L / 2 + 0.025, H + 0.02, 0)
    this.group.add(headerBar)

    // Overhead "装车入口 · LOADING PORTAL" gantry sign
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(W, 2.25), 0.32),
      new THREE.MeshBasicMaterial({
        map: this.bannerTexture,
        side: THREE.DoubleSide,
      })
    )
    banner.rotation.y = Math.PI / 2
    banner.position.set(L / 2 + 0.03, H + 0.23, 0)
    this.group.add(banner)

    // Hinged open double rear doors (122° outward)
    const leafW = W * 0.48
    const leafMat = new THREE.MeshStandardMaterial({
      color: '#162236',
      transparent: true,
      opacity: 0.32,
      roughness: 0.5,
      metalness: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const leafEdgeMat = new THREE.LineBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.85,
    })

    for (const side of [-1, 1]) {
      const hinge = new THREE.Group()
      hinge.position.set(L / 2, H / 2, (side * W) / 2)
      hinge.rotation.y = side * ((122 * Math.PI) / 180)

      const leafGeo = new THREE.BoxGeometry(0.034, H - 0.04, leafW)
      const leafMesh = new THREE.Mesh(leafGeo, leafMat)
      leafMesh.position.set(0, 0, (-side * leafW) / 2)
      hinge.add(leafMesh)

      const leafWire = new THREE.LineSegments(
        new THREE.EdgesGeometry(leafGeo),
        leafEdgeMat
      )
      leafWire.position.copy(leafMesh.position)
      hinge.add(leafWire)
      this.group.add(hinge)
    }

    // Floor loading direction chevrons outside X = L pointing inward (-X)
    const chevronMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    })
    for (let i = 0; i < 3; i++) {
      const shape = new THREE.Shape()
      shape.moveTo(0, 0)
      shape.lineTo(0.22, 0.2)
      shape.lineTo(0.22, 0.09)
      shape.lineTo(0.11, 0)
      shape.lineTo(0.22, -0.09)
      shape.lineTo(0.22, -0.2)
      shape.closePath()
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), chevronMat)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(L / 2 + 0.28 + i * 0.28, -0.035, 0)
      this.group.add(mesh)
    }
  }

  private clearMeshChildren(): void {
    while (this.group.children.length > 0) {
      const child = this.group.children[0]
      this.group.remove(child)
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
    this.clearMeshChildren()
    this.wallTexture.dispose()
    this.bannerTexture.dispose()
    this.floorTexture?.dispose()
    this.floorTexture = null
  }
}
