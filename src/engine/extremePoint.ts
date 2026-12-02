import type {
  CargoSku,
  ContainerSpec,
  ExpandedCargoItem,
  PackingConstraints,
  PackingResult,
  Placement,
} from '../types/packing'
import {
  buildPackingMetrics,
  checkFragilityAndDirectLoad,
  commitDirectLoad,
  computeContactRatio,
  createDirectLoadTracker,
  diagnoseUnplacedItem,
  evaluateBottomSupport,
  expandCargoSkus,
  getLegalOrientations,
  hasCollision,
  isWithinBounds,
  toDeciKg,
} from './geometry'
import type { CandidatePoint } from './geometry'

interface ExtremePoint {
  x: number
  y: number
  z: number
  /** Exact integer mm free ray clearance along +X, +Y, +Z */
  rsX: number
  rsY: number
  rsZ: number
}

function computeResidualSpace(
  pt: CandidatePoint,
  placements: Placement[],
  container: ContainerSpec
): ExtremePoint {
  let rsX = container.lengthMm - pt.x
  let rsY = container.heightMm - pt.y
  let rsZ = container.widthMm - pt.z

  for (let i = 0; i < placements.length; i++) {
    const b = placements[i]
    const inX = pt.x >= b.x && pt.x < b.x + b.dx
    const inY = pt.y >= b.y && pt.y < b.y + b.dy
    const inZ = pt.z >= b.z && pt.z < b.z + b.dz

    if (inY && inZ && b.x >= pt.x) {
      const d = b.x - pt.x
      if (d < rsX) rsX = d
    }
    if (inX && inZ && b.y >= pt.y) {
      const d = b.y - pt.y
      if (d < rsY) rsY = d
    }
    if (inX && inY && b.z >= pt.z) {
      const d = b.z - pt.z
      if (d < rsZ) rsZ = d
    }
  }

  return { x: pt.x, y: pt.y, z: pt.z, rsX, rsY, rsZ }
}

/**
 * Generates up to 6 Crainic orthogonal projected Extreme Points plus direct corners
 * in exact integer mm after placing a new box.
 */
function generateCrainicExtremePoints(
  box: Placement,
  placements: Placement[],
  container: ContainerSpec
): CandidatePoint[] {
  const pts: CandidatePoint[] = []
  const x1 = box.x + box.dx
  const y1 = box.y + box.dy
  const z1 = box.z + box.dz

  // Direct corners
  if (x1 < container.lengthMm) {
    pts.push({ x: x1, y: box.y, z: box.z })
    if (box.z > 0) pts.push({ x: x1, y: box.y, z: 0 })
    if (box.y > 0) pts.push({ x: x1, y: 0, z: box.z })
  }
  if (y1 < container.heightMm) {
    pts.push({ x: box.x, y: y1, z: box.z })
  }
  if (z1 < container.widthMm) {
    pts.push({ x: box.x, y: box.y, z: z1 })
  }

  // Crainic 6 projections along -X, -Y, -Z onto existing boxes & walls
  let p1MaxY = 0
  let p1MaxZ = 0
  let p2MaxX = 0
  let p2MaxZ = 0
  let p3MaxX = 0
  let p3MaxY = 0

  for (let i = 0; i < placements.length; i++) {
    const b = placements[i]
    if (b === box) continue

    const bx1 = b.x + b.dx
    const by1 = b.y + b.dy
    const bz1 = b.z + b.dz

    // Corner 1: (x1, box.y, box.z) projected along -Y and -Z
    if (x1 >= b.x && x1 < bx1) {
      if (box.z >= b.z && box.z < bz1 && by1 <= box.y && by1 > p1MaxY) {
        p1MaxY = by1
      }
      if (box.y >= b.y && box.y < by1 && bz1 <= box.z && bz1 > p1MaxZ) {
        p1MaxZ = bz1
      }
    }

    // Corner 2: (box.x, y1, box.z) projected along -X and -Z
    if (y1 >= b.y && y1 < by1) {
      if (box.z >= b.z && box.z < bz1 && bx1 <= box.x && bx1 > p2MaxX) {
        p2MaxX = bx1
      }
      if (box.x >= b.x && box.x < bx1 && bz1 <= box.z && bz1 > p2MaxZ) {
        p2MaxZ = bz1
      }
    }

    // Corner 3: (box.x, box.y, z1) projected along -X and -Y
    if (z1 >= b.z && z1 < bz1) {
      if (box.y >= b.y && box.y < by1 && bx1 <= box.x && bx1 > p3MaxX) {
        p3MaxX = bx1
      }
      if (box.x >= b.x && box.x < bx1 && by1 <= box.y && by1 > p3MaxY) {
        p3MaxY = by1
      }
    }
  }

  if (x1 < container.lengthMm) {
    if (box.y > 0) pts.push({ x: x1, y: p1MaxY, z: box.z })
    if (box.z > 0) pts.push({ x: x1, y: box.y, z: p1MaxZ })
  }
  if (y1 < container.heightMm) {
    if (box.x > 0) pts.push({ x: p2MaxX, y: y1, z: box.z })
    if (box.z > 0) pts.push({ x: box.x, y: y1, z: p2MaxZ })
  }
  if (z1 < container.widthMm) {
    if (box.x > 0) pts.push({ x: p3MaxX, y: box.y, z: z1 })
    if (box.y > 0) pts.push({ x: box.x, y: p3MaxY, z: z1 })
  }

  return pts
}

function pointInsidePlacement(pt: CandidatePoint, b: Placement): boolean {
  return (
    pt.x >= b.x &&
    pt.x < b.x + b.dx &&
    pt.y >= b.y &&
    pt.y < b.y + b.dy &&
    pt.z >= b.z &&
    pt.z < b.z + b.dz
  )
}

function mergeAndPruneExtremePoints(
  existing: ExtremePoint[],
  added: CandidatePoint[],
  newBox: Placement,
  placements: Placement[],
  container: ContainerSpec,
  minDimMm: number
): ExtremePoint[] {
  const seen = new Set<string>()
  const next: ExtremePoint[] = []

  const tryAdd = (p: CandidatePoint) => {
    if (
      p.x < 0 ||
      p.y < 0 ||
      p.z < 0 ||
      p.x > container.lengthMm - minDimMm ||
      p.y > container.heightMm - minDimMm ||
      p.z > container.widthMm - minDimMm
    ) {
      return
    }
    if (pointInsidePlacement(p, newBox)) return

    const key = `${p.x}|${p.y}|${p.z}`
    if (seen.has(key)) return
    seen.add(key)

    const ep = computeResidualSpace(p, placements, container)
    if (ep.rsX < minDimMm || ep.rsY < minDimMm || ep.rsZ < minDimMm) return
    next.push(ep)
  }

  for (let i = 0; i < existing.length; i++) tryAdd(existing[i])
  for (let i = 0; i < added.length; i++) tryAdd(added[i])

  next.sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z)
  return next
}

type SortStrategy = 'volume-desc' | 'base-area-desc' | 'weight-desc'

function orderItemsDeterministically(
  items: ExpandedCargoItem[],
  strategy: SortStrategy,
  constraints: PackingConstraints
): ExpandedCargoItem[] {
  return [...items].sort((a, b) => {
    // Non-fragile items always pack before fragile items so sturdy bases form first
    if (constraints.enforceFragility && a.fragile !== b.fragile) {
      return a.fragile ? 1 : -1
    }

    if (strategy === 'volume-desc') {
      const va = a.lengthMm * a.widthMm * a.heightMm
      const vb = b.lengthMm * b.widthMm * b.heightMm
      if (vb !== va) return vb - va
      if (b.weightDeciKg !== a.weightDeciKg) return b.weightDeciKg - a.weightDeciKg
    } else if (strategy === 'base-area-desc') {
      const ba = a.lengthMm * a.widthMm
      const bb = b.lengthMm * b.widthMm
      if (bb !== ba) return bb - ba
      if (b.maxTopLoadDeciKg !== a.maxTopLoadDeciKg) {
        return b.maxTopLoadDeciKg - a.maxTopLoadDeciKg
      }
      if (b.heightMm !== a.heightMm) return b.heightMm - a.heightMm
    } else {
      // weight-desc: heavy + high top-load bearing items form the stable low-CoG foundation
      const wa = a.weightDeciKg * 2 + a.maxTopLoadDeciKg
      const wb = b.weightDeciKg * 2 + b.maxTopLoadDeciKg
      if (wb !== wa) return wb - wa
      const va = a.lengthMm * a.widthMm * a.heightMm
      const vb = b.lengthMm * b.widthMm * b.heightMm
      if (vb !== va) return vb - va
    }

    return a.itemId.localeCompare(b.itemId)
  })
}

function runSingleExtremePointPass(
  ordered: ExpandedCargoItem[],
  container: ContainerSpec,
  constraints: PackingConstraints
): {
  placements: Placement[]
  failed: ExpandedCargoItem[]
  tracker: ReturnType<typeof createDirectLoadTracker>
  extremePoints: ExtremePoint[]
  currentWeightDeciKg: number
} {
  let minDimMm = Infinity
  for (const it of ordered) {
    minDimMm = Math.min(minDimMm, it.lengthMm, it.widthMm, it.heightMm)
  }
  if (!Number.isFinite(minDimMm)) minDimMm = 100

  const placements: Placement[] = []
  const failed: ExpandedCargoItem[] = []
  const tracker = createDirectLoadTracker()
  const maxWeightDeciKg = toDeciKg(container.maxWeightKg)

  let extremePoints: ExtremePoint[] = [
    {
      x: 0,
      y: 0,
      z: 0,
      rsX: container.lengthMm,
      rsY: container.heightMm,
      rsZ: container.widthMm,
    },
  ]

  let currentWeightDeciKg = 0
  let sumWX = 0
  let sumWY = 0
  let sumWZ = 0

  const halfL = container.lengthMm / 2
  const halfW = container.widthMm / 2

  for (let idx = 0; idx < ordered.length; idx++) {
    const item = ordered[idx]
    if (
      constraints.enforceWeightLimit &&
      currentWeightDeciKg + item.weightDeciKg > maxWeightDeciKg
    ) {
      failed.push(item)
      continue
    }

    const orients = getLegalOrientations(item, constraints)
    let best: {
      x: number
      y: number
      z: number
      dx: number
      dy: number
      dz: number
      orientation: ReturnType<typeof getLegalOrientations>[0]['orientation']
      support: ReturnType<typeof evaluateBottomSupport>
      score: number
    } | null = null

    for (let pi = 0; pi < extremePoints.length; pi++) {
      const ep = extremePoints[pi]

      for (let oi = 0; oi < orients.length; oi++) {
        const o = orients[oi]

        const directFitsRS =
          o.dx <= ep.rsX && o.dy <= ep.rsY && o.dz <= ep.rsZ
        // Right-wall symmetric mirror anchor when ep.z === 0 to keep lateral CoG centered!
        const mirrorZ = container.widthMm - o.dz
        const tryMirror =
          ep.z === 0 &&
          mirrorZ > 0 &&
          ep.x + o.dx <= container.lengthMm &&
          ep.y + o.dy <= container.heightMm

        if (!directFitsRS && !tryMirror) continue

        const zCandidates: number[] = []
        if (directFitsRS) zCandidates.push(ep.z)
        if (tryMirror) zCandidates.push(mirrorZ)

        for (let zi = 0; zi < zCandidates.length; zi++) {
          const cx = ep.x
          const cy = ep.y
          const cz = zCandidates[zi]

          if (!isWithinBounds(cx, cy, cz, o.dx, o.dy, o.dz, container)) continue
          if (hasCollision(cx, cy, cz, o.dx, o.dy, o.dz, placements)) continue

          const sup = evaluateBottomSupport(
            cx,
            cy,
            cz,
            o.dx,
            o.dz,
            placements
          )
          if (sup.supportRatio < constraints.minSupportRatio - 1e-9) continue

          if (!checkFragilityAndDirectLoad(sup, item, tracker, constraints)) {
            continue
          }

          // Composite score (smaller is better):
          // 1. x (deep-first reachability from bulkhead x=0 toward rear door x=L)
          // 2. y (low center of gravity, especially heavy cargo)
          // 3. contact compactness with container walls & neighboring boxes
          // 4. incremental global CoG balance contribution
          const normX = cx / container.lengthMm
          const normY = cy / container.heightMm
          const contact = computeContactRatio(
            cx,
            cy,
            cz,
            o.dx,
            o.dy,
            o.dz,
            container,
            placements
          )

          const flushWallBonus =
            (cz === 0 || cz + o.dz === container.widthMm ? 0.14 : 0) +
            (cy + o.dy === container.heightMm ? 0.08 : 0)

          const w = item.weightDeciKg
          const nextTotalW = currentWeightDeciKg + w
          const nextCogX = (sumWX + w * (cx + o.dx / 2)) / nextTotalW
          const nextCogY = (sumWY + w * (cy + o.dy / 2)) / nextTotalW
          const nextCogZ = (sumWZ + w * (cz + o.dz / 2)) / nextTotalW

          const offsetZ = Math.abs(nextCogZ - halfW) / Math.max(1, halfW)
          const offsetX = Math.abs(nextCogX - halfL) / Math.max(1, halfL)
          const heightFactor = nextCogY / Math.max(1, container.heightMm)

          // Penalize exceeding safe lateral Z or longitudinal X zones
          const zExcess = Math.max(0, offsetZ - constraints.cogSafeZRatio)
          const xExcess = Math.max(0, offsetX - constraints.cogSafeXRatio)
          const heavyLowPenalty =
            item.category === 'heavy' ? normY * 0.65 : normY * 0.15

          const score =
            normX * 1.38 +
            normY * 1.15 -
            contact * 0.95 -
            flushWallBonus +
            offsetZ * 1.25 +
            zExcess * 3.6 +
            offsetX * 0.35 +
            xExcess * 1.4 +
            heightFactor * 0.35 +
            heavyLowPenalty

          if (
            !best ||
            score < best.score - 1e-12 ||
            (Math.abs(score - best.score) <= 1e-12 &&
              (cx < best.x ||
                (cx === best.x && cy < best.y) ||
                (cx === best.x && cy === best.y && cz < best.z)))
          ) {
            best = {
              x: cx,
              y: cy,
              z: cz,
              dx: o.dx,
              dy: o.dy,
              dz: o.dz,
              orientation: o.orientation,
              support: sup,
              score,
            }
          }
        }
      }
    }

    if (!best) {
      failed.push(item)
      continue
    }

    const placed: Placement = {
      itemId: item.itemId,
      skuId: item.skuId,
      name: item.name,
      category: item.category,
      color: item.color,
      x: best.x,
      y: best.y,
      z: best.z,
      dx: best.dx,
      dy: best.dy,
      dz: best.dz,
      weightKg: item.weightKg,
      orientation: best.orientation,
      stepOrder: placements.length + 1,
      supportRatio: Math.round(best.support.supportRatio * 10000) / 10000,
      fragile: item.fragile,
      keepUp: item.keepUp,
    }

    placements.push(placed)
    commitDirectLoad(placed, item, best.support, tracker)

    currentWeightDeciKg += item.weightDeciKg
    sumWX += item.weightDeciKg * (placed.x + placed.dx / 2)
    sumWY += item.weightDeciKg * (placed.y + placed.dy / 2)
    sumWZ += item.weightDeciKg * (placed.z + placed.dz / 2)

    const addedEPs = generateCrainicExtremePoints(placed, placements, container)
    extremePoints = mergeAndPruneExtremePoints(
      extremePoints,
      addedEPs,
      placed,
      placements,
      container,
      minDimMm
    )
  }

  return { placements, failed, tracker, extremePoints, currentWeightDeciKg }
}

/**
 * Extreme Point 3D Bin Packing Solver (`extreme-point`, Section 3.2).
 * Runs 3 deterministic sorting strategies (Volume desc, Base Area desc, Weight-first desc)
 * and strictly selects the winner by:
 *   1) loadedItems descending
 *   2) volumeUtilization descending
 *   3) CoG deviation (offsetXRatio + offsetZRatio) ascending
 */
export function solveExtremePoint(
  skus: CargoSku[],
  container: ContainerSpec,
  constraints: PackingConstraints
): PackingResult {
  const t0 = performance.now()
  const expanded = expandCargoSkus(skus)
  const totalItems = expanded.length

  const strategies: SortStrategy[] = [
    'volume-desc',
    'base-area-desc',
    'weight-desc',
  ]

  let bestRun: {
    pass: ReturnType<typeof runSingleExtremePointPass>
    metrics: ReturnType<typeof buildPackingMetrics>
  } | null = null

  for (const strategy of strategies) {
    const ordered = orderItemsDeterministically(expanded, strategy, constraints)
    const pass = runSingleExtremePointPass(ordered, container, constraints)
    const metrics = buildPackingMetrics(
      totalItems,
      pass.placements,
      container,
      constraints,
      0
    )

    if (!bestRun) {
      bestRun = { pass, metrics }
      continue
    }

    const cur = bestRun.metrics
    const betterCount = metrics.loadedItems > cur.loadedItems
    const sameCountBetterVol =
      metrics.loadedItems === cur.loadedItems &&
      metrics.volumeUtilization > cur.volumeUtilization + 1e-6
    const sameVolBetterCog =
      metrics.loadedItems === cur.loadedItems &&
      Math.abs(metrics.volumeUtilization - cur.volumeUtilization) <= 1e-6 &&
      metrics.cog.offsetXRatio + metrics.cog.offsetZRatio <
        cur.cog.offsetXRatio + cur.cog.offsetZRatio - 1e-6

    if (betterCount || sameCountBetterVol || sameVolBetterCog) {
      bestRun = { pass, metrics }
    }
  }

  const chosen = bestRun!
  const unplaced = chosen.pass.failed.map((item) =>
    diagnoseUnplacedItem(
      item,
      chosen.pass.placements,
      container,
      constraints,
      chosen.pass.tracker,
      chosen.pass.extremePoints,
      chosen.pass.currentWeightDeciKg
    )
  )

  const finalMetrics = buildPackingMetrics(
    totalItems,
    chosen.pass.placements,
    container,
    constraints,
    performance.now() - t0
  )

  return {
    algorithm: 'extreme-point',
    container,
    placements: chosen.pass.placements,
    unplaced,
    metrics: finalMetrics,
  }
}
