import type {
  CargoSku,
  CoGReport,
  ContainerSpec,
  ExpandedCargoItem,
  OrientationCode,
  PackingConstraints,
  PackingMetrics,
  Placement,
  UnplacedItem,
  UnplacedReason,
} from '../types/packing'

export interface OrientationDims {
  orientation: OrientationCode
  dx: number
  dy: number
  dz: number
}

export interface IntBox {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
}

export interface CandidatePoint {
  x: number
  y: number
  z: number
}

export interface SupportContact {
  placement: Placement
  /** Exact overlap area in integer mm² */
  overlapAreaMm2: number
}

export interface SupportCheckResult {
  supportRatio: number
  supportedAreaMm2: number
  baseAreaMm2: number
  contacts: SupportContact[]
  onFloor: boolean
}

/**
 * Direct top-load tracker using integer 0.1kg (deci-kg) precision to avoid floating-point drift.
 */
export interface DirectLoadTracker {
  directLoadDeciKg: Map<string, number>
  maxTopLoadDeciKg: Map<string, number>
  fragileMap: Map<string, boolean>
}

export function toDeciKg(kg: number): number {
  return Math.round(kg * 10)
}

export function fromDeciKg(deciKg: number): number {
  return Math.round(deciKg) / 10
}

export function createDirectLoadTracker(): DirectLoadTracker {
  return {
    directLoadDeciKg: new Map(),
    maxTopLoadDeciKg: new Map(),
    fragileMap: new Map(),
  }
}

/**
 * Expands CargoSku list into discrete cargo instances with exact integer mm & 0.1kg units.
 */
export function expandCargoSkus(skus: CargoSku[]): ExpandedCargoItem[] {
  const items: ExpandedCargoItem[] = []
  for (const sku of skus) {
    const qty = Math.max(0, Math.floor(sku.quantity))
    const weightDeciKg = Math.max(1, toDeciKg(sku.weightKg))
    const maxTopLoadKg = sku.fragile ? 0 : Math.max(0, sku.maxTopLoadKg)
    const maxTopLoadDeciKg = sku.fragile ? 0 : toDeciKg(maxTopLoadKg)

    for (let n = 1; n <= qty; n++) {
      items.push({
        itemId: `${sku.skuId}#${n}`,
        skuId: sku.skuId,
        name: sku.name,
        category: sku.category,
        lengthMm: Math.max(10, Math.round(sku.lengthMm)),
        widthMm: Math.max(10, Math.round(sku.widthMm)),
        heightMm: Math.max(10, Math.round(sku.heightMm)),
        weightKg: fromDeciKg(weightDeciKg),
        weightDeciKg,
        keepUp: sku.keepUp,
        fragile: sku.fragile,
        maxTopLoadKg: fromDeciKg(maxTopLoadDeciKg),
        maxTopLoadDeciKg,
        color: sku.color,
      })
    }
  }
  return items
}

/**
 * Generates deduplicated legal orientations in exact integer mm.
 * X = length (dx), Y = height (dy), Z = width (dz).
 * Orientations 0 and 1 preserve vertical height (keepUp = true).
 */
export function getLegalOrientations(
  item: ExpandedCargoItem,
  constraints: PackingConstraints
): OrientationDims[] {
  const L = Math.round(item.lengthMm)
  const H = Math.round(item.heightMm)
  const W = Math.round(item.widthMm)

  const keepUpActive = constraints.enforceKeepUp && item.keepUp

  const all: OrientationDims[] = keepUpActive
    ? [
        { orientation: 0, dx: L, dy: H, dz: W },
        { orientation: 1, dx: W, dy: H, dz: L },
      ]
    : [
        { orientation: 0, dx: L, dy: H, dz: W },
        { orientation: 1, dx: W, dy: H, dz: L },
        { orientation: 2, dx: L, dy: W, dz: H },
        { orientation: 3, dx: H, dy: W, dz: L },
        { orientation: 4, dx: W, dy: L, dz: H },
        { orientation: 5, dx: H, dy: L, dz: W },
      ]

  const seen = new Set<string>()
  const unique: OrientationDims[] = []
  for (const o of all) {
    const key = `${o.dx}|${o.dy}|${o.dz}`
    if (!seen.has(key)) {
      seen.add(key)
      unique.push(o)
    }
  }
  return unique
}

/** Exact integer mm container boundary check (SPEC 3.1.1) */
export function isWithinBounds(
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  container: ContainerSpec
): boolean {
  return (
    x >= 0 &&
    y >= 0 &&
    z >= 0 &&
    x + dx <= container.lengthMm &&
    y + dy <= container.heightMm &&
    z + dz <= container.widthMm
  )
}

/** Exact integer mm AABB collision check (SPEC 3.1.2) */
export function aabbIntersects(a: IntBox, b: IntBox): boolean {
  return !(
    a.x + a.dx <= b.x ||
    b.x + b.dx <= a.x ||
    a.y + a.dy <= b.y ||
    b.y + b.dy <= a.y ||
    a.z + a.dz <= b.z ||
    b.z + b.dz <= a.z
  )
}

export function hasCollision(
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  placements: Placement[]
): boolean {
  const cand: IntBox = { x, y, z, dx, dy, dz }
  for (let i = 0; i < placements.length; i++) {
    if (aabbIntersects(cand, placements[i])) {
      return true
    }
  }
  return false
}

export function overlap1DInt(a0: number, a1: number, b0: number, b1: number): number {
  const v = Math.min(a1, b1) - Math.max(a0, b0)
  return v > 0 ? v : 0
}

/**
 * Exact integer mm² bottom-face support ratio (SPEC 3.1.3).
 * Because placed boxes are pairwise non-overlapping, top faces at y === p.y + p.dy
 * are pairwise disjoint in the X-Z plane, so summing X-Z overlap areas is exact.
 */
export function evaluateBottomSupport(
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
  placements: Placement[]
): SupportCheckResult {
  const baseAreaMm2 = dx * dz
  if (y === 0) {
    return {
      supportRatio: 1.0,
      supportedAreaMm2: baseAreaMm2,
      baseAreaMm2,
      contacts: [],
      onFloor: true,
    }
  }

  let supportedAreaMm2 = 0
  const contacts: SupportContact[] = []

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i]
    if (p.y + p.dy !== y) continue

    const ox = overlap1DInt(x, x + dx, p.x, p.x + p.dx)
    if (ox <= 0) continue
    const oz = overlap1DInt(z, z + dz, p.z, p.z + p.dz)
    if (oz <= 0) continue

    const area = ox * oz
    supportedAreaMm2 += area
    contacts.push({ placement: p, overlapAreaMm2: area })
  }

  const supportRatio = baseAreaMm2 > 0 ? supportedAreaMm2 / baseAreaMm2 : 0
  return {
    supportRatio,
    supportedAreaMm2,
    baseAreaMm2,
    contacts,
    onFloor: false,
  }
}

/**
 * Computes ratio of candidate surface touching container floor/walls or neighboring placed boxes.
 */
export function computeContactRatio(
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  container: ContainerSpec,
  placements: Placement[]
): number {
  const totalSurface = 2 * (dx * dy + dy * dz + dx * dz)
  if (totalSurface <= 0) return 0

  let contactArea = 0

  if (y === 0) contactArea += dx * dz
  if (x === 0) contactArea += dy * dz
  if (z === 0) contactArea += dx * dy
  if (z + dz === container.widthMm) contactArea += dx * dy

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i]
    if (x === p.x + p.dx || x + dx === p.x) {
      const oy = overlap1DInt(y, y + dy, p.y, p.y + p.dy)
      const oz = overlap1DInt(z, z + dz, p.z, p.z + p.dz)
      contactArea += oy * oz
    }
    if (y === p.y + p.dy || y + dy === p.y) {
      const ox = overlap1DInt(x, x + dx, p.x, p.x + p.dx)
      const oz = overlap1DInt(z, z + dz, p.z, p.z + p.dz)
      contactArea += ox * oz
    }
    if (z === p.z + p.dz || z + dz === p.z) {
      const ox = overlap1DInt(x, x + dx, p.x, p.x + p.dx)
      const oy = overlap1DInt(y, y + dy, p.y, p.y + p.dy)
      contactArea += ox * oy
    }
  }

  return Math.min(1, contactArea / totalSurface)
}

/**
 * Validates Fragility & Direct Top-Load Bearing (SPEC 3.1.4).
 * Distributes candidate's weight across directly supporting items by exact contact area share.
 */
export function checkFragilityAndDirectLoad(
  support: SupportCheckResult,
  item: ExpandedCargoItem,
  tracker: DirectLoadTracker,
  constraints: PackingConstraints
): boolean {
  if (support.onFloor) return true
  if (!constraints.enforceFragility && !constraints.enforceLoadBearing) {
    return true
  }

  const totalArea = support.supportedAreaMm2
  if (totalArea <= 0) return false

  for (let i = 0; i < support.contacts.length; i++) {
    const c = support.contacts[i]
    const supId = c.placement.itemId

    if (constraints.enforceFragility && tracker.fragileMap.get(supId)) {
      return false
    }

    if (constraints.enforceLoadBearing) {
      const share = c.overlapAreaMm2 / totalArea
      const addedDeciKg = Math.ceil(item.weightDeciKg * share)
      const currentDeciKg = tracker.directLoadDeciKg.get(supId) ?? 0
      const limitDeciKg = tracker.maxTopLoadDeciKg.get(supId) ?? 0
      if (currentDeciKg + addedDeciKg > limitDeciKg) {
        return false
      }
    }
  }

  return true
}

/**
 * Commits a placed box into DirectLoadTracker and updates direct top-load on supports below.
 */
export function commitDirectLoad(
  placement: Placement,
  item: ExpandedCargoItem,
  support: SupportCheckResult,
  tracker: DirectLoadTracker
): void {
  tracker.directLoadDeciKg.set(placement.itemId, 0)
  tracker.maxTopLoadDeciKg.set(placement.itemId, item.maxTopLoadDeciKg)
  tracker.fragileMap.set(placement.itemId, item.fragile)

  if (support.onFloor || support.supportedAreaMm2 <= 0) return

  const totalArea = support.supportedAreaMm2
  for (let i = 0; i < support.contacts.length; i++) {
    const c = support.contacts[i]
    const supId = c.placement.itemId
    const share = c.overlapAreaMm2 / totalArea
    const addedDeciKg = Math.ceil(item.weightDeciKg * share)
    tracker.directLoadDeciKg.set(
      supId,
      (tracker.directLoadDeciKg.get(supId) ?? 0) + addedDeciKg
    )
  }
}

/**
 * Computes 3D Center of Gravity (CoG) in mm and safety-zone compliance (SPEC 3.1.5).
 */
export function computeCoGReport(
  placements: Placement[],
  container: ContainerSpec,
  constraints: PackingConstraints
): CoGReport {
  const halfL = container.lengthMm / 2
  const halfW = container.widthMm / 2

  if (placements.length === 0) {
    return {
      x: Math.round(halfL),
      y: 0,
      z: Math.round(halfW),
      offsetXRatio: 0,
      offsetZRatio: 0,
      isBalanced: true,
    }
  }

  let totalWeightDeci = 0
  let sumWX = 0
  let sumWY = 0
  let sumWZ = 0

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i]
    const w = Math.max(1, toDeciKg(p.weightKg))
    totalWeightDeci += w
    sumWX += w * (p.x + p.dx / 2)
    sumWY += w * (p.y + p.dy / 2)
    sumWZ += w * (p.z + p.dz / 2)
  }

  const cx = sumWX / totalWeightDeci
  const cy = sumWY / totalWeightDeci
  const cz = sumWZ / totalWeightDeci

  const offsetXRatio = halfL > 0 ? Math.abs(cx - halfL) / halfL : 0
  const offsetZRatio = halfW > 0 ? Math.abs(cz - halfW) / halfW : 0
  const isBalanced =
    offsetXRatio <= constraints.cogSafeXRatio + 1e-9 &&
    offsetZRatio <= constraints.cogSafeZRatio + 1e-9

  return {
    x: Math.round(cx),
    y: Math.round(cy),
    z: Math.round(cz),
    offsetXRatio: Math.round(offsetXRatio * 10000) / 10000,
    offsetZRatio: Math.round(offsetZRatio * 10000) / 10000,
    isBalanced,
  }
}

export function buildPackingMetrics(
  totalItems: number,
  placements: Placement[],
  container: ContainerSpec,
  constraints: PackingConstraints,
  computeTimeMs: number
): PackingMetrics {
  const loadedItems = placements.length
  const loadRate = totalItems > 0 ? loadedItems / totalItems : 1

  const containerVol =
    container.lengthMm * container.widthMm * container.heightMm
  let packedVol = 0
  let totalWeightDeci = 0

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i]
    packedVol += p.dx * p.dy * p.dz
    totalWeightDeci += toDeciKg(p.weightKg)
  }

  const totalWeightKg = fromDeciKg(totalWeightDeci)
  const volumeUtilization = containerVol > 0 ? packedVol / containerVol : 0
  const weightUtilization =
    container.maxWeightKg > 0 ? totalWeightKg / container.maxWeightKg : 0

  const cog = computeCoGReport(placements, container, constraints)

  return {
    totalItems,
    loadedItems,
    loadRate: Math.round(loadRate * 10000) / 10000,
    volumeUtilization: Math.round(volumeUtilization * 10000) / 10000,
    totalWeightKg,
    weightUtilization: Math.round(weightUtilization * 10000) / 10000,
    cog,
    computeTimeMs: Math.round(computeTimeMs * 100) / 100,
  }
}

/**
 * Classifies the exact root cause why an item could not be packed into the container.
 */
export function diagnoseUnplacedItem(
  item: ExpandedCargoItem,
  placements: Placement[],
  container: ContainerSpec,
  constraints: PackingConstraints,
  tracker: DirectLoadTracker,
  candidatePoints: CandidatePoint[],
  currentWeightDeciKg: number
): UnplacedItem {
  const baseInfo = {
    itemId: item.itemId,
    skuId: item.skuId,
    name: item.name,
    lengthMm: item.lengthMm,
    widthMm: item.widthMm,
    heightMm: item.heightMm,
    weightKg: item.weightKg,
  }

  const legalOrients = getLegalOrientations(item, constraints)
  const fitsEmpty = legalOrients.some((o) =>
    isWithinBounds(0, 0, 0, o.dx, o.dy, o.dz, container)
  )
  if (!fitsEmpty) {
    const fitsIfTilted =
      constraints.enforceKeepUp &&
      item.keepUp &&
      getLegalOrientations(item, { ...constraints, enforceKeepUp: false }).some(
        (o) => isWithinBounds(0, 0, 0, o.dx, o.dy, o.dz, container)
      )
    return {
      ...baseInfo,
      reason: 'OVER_DIMENSION',
      detail: fitsIfTilted
        ? `单件尺寸 ${item.lengthMm}×${item.widthMm}×${item.heightMm}mm 在「不可倒置」约束下超出货厢净空，若允许翻转可装入`
        : `单件尺寸 ${item.lengthMm}×${item.widthMm}×${item.heightMm}mm 超出货厢内廓 ${container.lengthMm}×${container.widthMm}×${container.heightMm}mm`,
    }
  }

  const maxWeightDeciKg = toDeciKg(container.maxWeightKg)
  if (
    constraints.enforceWeightLimit &&
    currentWeightDeciKg + item.weightDeciKg > maxWeightDeciKg
  ) {
    const overKg = fromDeciKg(
      currentWeightDeciKg + item.weightDeciKg - maxWeightDeciKg
    )
    return {
      ...baseInfo,
      reason: 'OVER_WEIGHT',
      detail: `当前已载 ${fromDeciKg(currentWeightDeciKg)}kg，装入此件 (${item.weightKg}kg) 将超载 ${overKg}kg（上限 ${container.maxWeightKg}kg）`,
    }
  }

  const probeSet = new Map<string, CandidatePoint>()
  for (const pt of candidatePoints) {
    probeSet.set(`${pt.x}|${pt.y}|${pt.z}`, pt)
  }

  const yLevels = new Set<number>([0])
  for (const p of placements) {
    const topY = p.y + p.dy
    if (topY < container.heightMm) yLevels.add(topY)
  }

  const stepX = Math.max(250, Math.floor(container.lengthMm / 12))
  const stepZ = Math.max(250, Math.floor(container.widthMm / 7))
  for (const y of yLevels) {
    for (let x = 0; x < container.lengthMm; x += stepX) {
      for (let z = 0; z < container.widthMm; z += stepZ) {
        const key = `${x}|${y}|${z}`
        if (!probeSet.has(key)) probeSet.set(key, { x, y, z })
      }
    }
  }

  let rejectedByFragilityOrLoad = 0
  let rejectedBySupport = 0
  let bestSupportFound = 0

  for (const pt of probeSet.values()) {
    for (let oi = 0; oi < legalOrients.length; oi++) {
      const o = legalOrients[oi]
      if (!isWithinBounds(pt.x, pt.y, pt.z, o.dx, o.dy, o.dz, container)) continue
      if (hasCollision(pt.x, pt.y, pt.z, o.dx, o.dy, o.dz, placements)) continue

      const sup = evaluateBottomSupport(pt.x, pt.y, pt.z, o.dx, o.dz, placements)
      if (sup.supportRatio > bestSupportFound) {
        bestSupportFound = sup.supportRatio
      }

      const supportOk = sup.supportRatio >= constraints.minSupportRatio - 1e-9
      const loadOk = checkFragilityAndDirectLoad(sup, item, tracker, constraints)

      if (supportOk && !loadOk) {
        rejectedByFragilityOrLoad++
      } else if (!supportOk) {
        rejectedBySupport++
      } else if (!loadOk) {
        rejectedByFragilityOrLoad++
      }
    }
  }

  let reason: UnplacedReason = 'NO_SPACE'
  let detail = `货厢剩余有效连续三维空间不足以容纳 ${item.lengthMm}×${item.widthMm}×${item.heightMm}mm 包络体`

  if (rejectedByFragilityOrLoad > 0) {
    reason = 'FRAGILITY_OR_LOAD'
    detail = `探测到 ${rejectedByFragilityOrLoad} 处可用净空，但下层接触箱体为易碎品或顶面直接承重已达极限`
  } else if (rejectedBySupport > 0) {
    reason = 'NO_SUPPORT'
    detail = `存在几何空位，但底面最高有效支撑率仅 ${Math.round(bestSupportFound * 100)}% < 要求 ${Math.round(constraints.minSupportRatio * 100)}%`
  }

  return {
    ...baseInfo,
    reason,
    detail,
  }
}
