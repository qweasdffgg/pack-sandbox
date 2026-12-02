import * as THREE from 'three'
import type { CargoCategory } from '../types/packing'

/**
 * Generates crisp procedural industrial package textures (matte kraft / reinforced wood / fragile stencil)
 * so MeshStandardMaterial tinted by SKU color avoids flat "toy plastic block" aesthetics.
 */
export function createPackageTexture(
  category: CargoCategory
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!

  // Neutral high-luminance industrial matte base so material.color multiplies cleanly
  ctx.fillStyle = '#e2e8f0'
  ctx.fillRect(0, 0, 256, 256)

  // Subtle fiber / brushed metal micro-texture
  ctx.fillStyle = 'rgba(15, 23, 42, 0.04)'
  for (let y = 0; y < 256; y += 6) {
    ctx.fillRect(0, y, 256, 2)
  }

  // Industrial outer chamfer border
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)'
  ctx.lineWidth = 8
  ctx.strokeRect(5, 5, 246, 246)

  if (category === 'heavy' || category === 'pallet') {
    // Reinforced wooden/steel crate inner slats & cross-brace
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.2)'
    ctx.lineWidth = 10
    ctx.strokeRect(20, 20, 216, 216)
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(24, 24)
    ctx.lineTo(232, 232)
    ctx.moveTo(232, 24)
    ctx.lineTo(24, 232)
    ctx.stroke()

    // Corner bolt plates
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)'
    for (const [bx, by] of [
      [14, 14],
      [226, 14],
      [14, 226],
      [226, 226],
    ]) {
      ctx.fillRect(bx, by, 16, 16)
    }
  } else if (category === 'fragile') {
    // Packing tape + corner caution diagonal stripes + wineglass stencil
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)'
    ctx.fillRect(114, 10, 28, 236)

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)'
    ctx.lineWidth = 5
    for (let i = -24; i < 64; i += 14) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(0, i)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(256 - i, 256)
      ctx.lineTo(256, 256 - i)
      ctx.stroke()
    }

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)'
    ctx.lineWidth = 3.5
    ctx.strokeRect(18, 18, 42, 42)
    ctx.beginPath()
    ctx.moveTo(31, 27)
    ctx.lineTo(47, 27)
    ctx.lineTo(43, 40)
    ctx.lineTo(35, 40)
    ctx.closePath()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(39, 40)
    ctx.lineTo(39, 52)
    ctx.moveTo(32, 52)
    ctx.lineTo(46, 52)
    ctx.stroke()
  } else if (category === 'long') {
    // Longitudinal strapping bands
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)'
    ctx.fillRect(58, 8, 12, 240)
    ctx.fillRect(186, 8, 12, 240)
  } else {
    // Standard corrugated carton center tape seam + shipping label patch
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'
    ctx.fillRect(114, 10, 28, 236)
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)'
    ctx.lineWidth = 2
    ctx.strokeRect(114, 10, 28, 236)

    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.fillRect(22, 24, 52, 34)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)'
    ctx.fillRect(28, 32, 40, 4)
    ctx.fillRect(28, 40, 28, 3)
    ctx.fillRect(28, 47, 34, 3)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Industrial corrugated wall panel texture for translucent container hull.
 */
export function createContainerWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#182234'
  ctx.fillRect(0, 0, 512, 128)

  for (let x = 0; x < 512; x += 16) {
    const grad = ctx.createLinearGradient(x, 0, x + 16, 0)
    grad.addColorStop(0, '#0c1322')
    grad.addColorStop(0.35, '#2b3b52')
    grad.addColorStop(0.65, '#3b4e68')
    grad.addColorStop(1, '#0c1322')
    ctx.fillStyle = grad
    ctx.fillRect(x, 0, 16, 128)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 1)
  return tex
}

/**
 * Metric floor grid texture calibrated in exact meters along container length & width,
 * with explicit Bulkhead (X=0) and Loading Door (X=L) directional floor markings.
 */
export function createMetricFloorTexture(
  lengthMm: number,
  widthMm: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#0f1726'
  ctx.fillRect(0, 0, 1024, 512)

  // Deck plank ribs
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.34)'
  ctx.lineWidth = 2
  for (let y = 0; y < 512; y += 32) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(1024, y)
    ctx.stroke()
  }

  // Fine 0.5m subgrid & 1.0m major metric lines
  const lengthM = lengthMm / 1000
  const widthM = widthMm / 1000

  for (let m = 0.5; m < lengthM; m += 0.5) {
    const px = (m / lengthM) * 1024
    const isMajor = Math.abs(m - Math.round(m)) < 1e-3
    ctx.strokeStyle = isMajor
      ? 'rgba(56, 189, 248, 0.28)'
      : 'rgba(56, 189, 248, 0.1)'
    ctx.lineWidth = isMajor ? 2 : 1
    ctx.beginPath()
    ctx.moveTo(px, 0)
    ctx.lineTo(px, 512)
    ctx.stroke()

    if (isMajor) {
      ctx.font = 'bold 18px "JetBrains Mono", monospace'
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)'
      ctx.textAlign = 'left'
      ctx.fillText(`${Math.round(m)}m`, px + 6, 26)
      ctx.fillText(`${Math.round(m)}m`, px + 6, 498)
    }
  }

  for (let wm = 0.5; wm < widthM; wm += 0.5) {
    const py = (wm / widthM) * 512
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, py)
    ctx.lineTo(1024, py)
    ctx.stroke()
  }

  // Center axes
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

  // Bulkhead (X=0) & Loading Door (X=L) stencil indicators
  ctx.font = 'bold 20px "Inter", sans-serif'
  ctx.fillStyle = 'rgba(148, 163, 184, 0.5)'
  ctx.textAlign = 'left'
  ctx.fillText('◀ 车头里端 (X=0)', 16, 244)

  // Amber hazard zone strip near door X = L
  ctx.fillStyle = 'rgba(245, 158, 11, 0.16)'
  ctx.fillRect(986, 0, 38, 512)

  ctx.fillStyle = 'rgba(245, 158, 11, 0.85)'
  ctx.textAlign = 'right'
  ctx.fillText(`车门装车口 (X=${lengthM.toFixed(2)}m) ▶`, 976, 244)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Overhead gantry stencil banner at X = L ("车门装车口 / LOADING DOOR")
 */
export function createDoorPortalBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 96
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#0b1322'
  ctx.fillRect(0, 0, 512, 96)

  // Hazard amber diagonal stripes on left/right ends
  ctx.fillStyle = '#f59e0b'
  for (let x = -40; x < 72; x += 22) {
    ctx.beginPath()
    ctx.moveTo(x, 96)
    ctx.lineTo(x + 12, 96)
    ctx.lineTo(x + 36, 0)
    ctx.lineTo(x + 24, 0)
    ctx.closePath()
    ctx.fill()
  }
  for (let x = 428; x < 540; x += 22) {
    ctx.beginPath()
    ctx.moveTo(x, 96)
    ctx.lineTo(x + 12, 96)
    ctx.lineTo(x + 36, 0)
    ctx.lineTo(x + 24, 0)
    ctx.closePath()
    ctx.fill()
  }

  ctx.strokeStyle = '#f59e0b'
  ctx.lineWidth = 3
  ctx.strokeRect(2, 2, 508, 92)

  ctx.font = 'bold 28px "Inter", "Microsoft YaHei", sans-serif'
  ctx.fillStyle = '#fbbf24'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('车门装车口 · LOADING PORTAL', 256, 48)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
