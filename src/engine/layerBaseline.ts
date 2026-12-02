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

/**
 * Layer / Shelf Guillotine Baseline Solver (`layer-baseline`).
 * Sorts cargo by length/volume descending and packs sequentially into vertical
 * X-axis guillotine slices (walls), filling horizontal rows along Z and shelves along Y.
 * Used as the deterministic industrial control baseline against Extreme Point.
 */
export function solveLayerBaseline(
  skus: CargoSku[],
  container: ContainerSpec,
  constraints: PackingConstraints
): PackingResult {
  const t0 = performance.now()
  const expanded = expandCargoSkus(skus)
  const totalItems = expanded.length

  // Classic baseline ordering: non-fragile first, then length/volume descending
  const remaining: ExpandedCargoItem[] = [...expanded].sort((a, b) => {
    if (constraints.enforceFragility && a.fragile !== b.fragile) {
      return a.fragile ? 1 : -1
    }
    if (b.lengthMm !== a.lengthMm) return b.lengthMm - a.lengthMm
    const volA = a.lengthMm * a.widthMm * a.heightMm
    const volB = b.lengthMm * b.widthMm * b.heightMm
    if (volB !== volA) return volB - volA
    return a.itemId.localeCompare(b.itemId)
  })

  const placements: Placement[] = []
  const tracker = createDirectLoadTracker()
  const maxWeightDeciKg = toDeciKg(container.maxWeightKg)
  let currentWeightDeciKg = 0

  let sliceX = 0
  const seenAnchors: CandidatePoint[] = [{ x: 0, y: 0, z: 0 }]

  // Guillotine along X-axis: commit one vertical wall slice [sliceX, sliceX + sliceDepth] at a time
  while (remaining.length > 0 && sliceX < container.lengthMm) {
    // Pick first feasible anchor item to define this guillotine wall's depth along X
    let sliceDepth = 0
    for (let i = 0; i < remaining.length; i++) {
      const it = remaining[i]
      if (
        constraints.enforceWeightLimit &&
        currentWeightDeciKg + it.weightDeciKg > maxWeightDeciKg
      ) {
        continue
      }
      const orients = getLegalOrientations(it, constraints)
      for (const o of orients) {
        if (isWithinBounds(sliceX, 0, 0, o.dx, o.dy, o.dz, container)) {
          sliceDepth = o.dx
          break
        }
      }
      if (sliceDepth > 0) break
    }

    if (sliceDepth <= 0) break

    const sliceEndX = Math.min(container.lengthMm, sliceX + sliceDepth)
    let shelfY = 0
    let placedInSlice = 0

    // Fill horizontal shelves bottom-up inside this vertical X-slice
    while (shelfY < container.heightMm && remaining.length > 0) {
      let rowZ = 0
      let shelfHeight = 0
      let placedInShelf = 0

      while (rowZ < container.widthMm && remaining.length > 0) {
        let pickedIndex = -1
        let pickedOrient: ReturnType<typeof getLegalOrientations>[0] | null = null
        let pickedSupport: ReturnType<typeof evaluateBottomSupport> | null = null

        // First-fit scan along sorted pool inside current shelf cell (sliceX, shelfY, rowZ)
        for (let i = 0; i < remaining.length; i++) {
          const item = remaining[i]
          if (
            constraints.enforceWeightLimit &&
            currentWeightDeciKg + item.weightDeciKg > maxWeightDeciKg
          ) {
            continue
          }

          const orients = getLegalOrientations(item, constraints)
          for (let oi = 0; oi < orients.length; oi++) {
            const o = orients[oi]
            // Must fit within current guillotine slice depth
            if (sliceX + o.dx > sliceEndX) continue
            if (
              !isWithinBounds(
                sliceX,
                shelfY,
                rowZ,
                o.dx,
                o.dy,
                o.dz,
                container
              )
            ) {
              continue
            }
            if (
              hasCollision(sliceX, shelfY, rowZ, o.dx, o.dy, o.dz, placements)
            ) {
              continue
            }

            const sup = evaluateBottomSupport(
              sliceX,
              shelfY,
              rowZ,
              o.dx,
              o.dz,
              placements
            )
            if (sup.supportRatio < constraints.minSupportRatio - 1e-9) continue

            if (!checkFragilityAndDirectLoad(sup, item, tracker, constraints)) {
              continue
            }

            pickedIndex = i
            pickedOrient = o
            pickedSupport = sup
            break
          }

          if (pickedIndex !== -1) break
        }

        if (pickedIndex === -1 || !pickedOrient || !pickedSupport) {
          break
        }

        const [item] = remaining.splice(pickedIndex, 1)
        const placed: Placement = {
          itemId: item.itemId,
          skuId: item.skuId,
          name: item.name,
          category: item.category,
          color: item.color,
          x: sliceX,
          y: shelfY,
          z: rowZ,
          dx: pickedOrient.dx,
          dy: pickedOrient.dy,
          dz: pickedOrient.dz,
          weightKg: item.weightKg,
          orientation: pickedOrient.orientation,
          stepOrder: placements.length + 1,
          supportRatio: Math.round(pickedSupport.supportRatio * 10000) / 10000,
          fragile: item.fragile,
          keepUp: item.keepUp,
        }

        placements.push(placed)
        commitDirectLoad(placed, item, pickedSupport, tracker)
        currentWeightDeciKg += item.weightDeciKg
        placedInShelf++
        placedInSlice++

        if (pickedOrient.dy > shelfHeight) {
          shelfHeight = pickedOrient.dy
        }
        rowZ += pickedOrient.dz
        seenAnchors.push(
          { x: sliceX, y: shelfY, z: rowZ },
          { x: sliceX, y: shelfY + pickedOrient.dy, z: placed.z }
        )
      }

      if (placedInShelf === 0 || shelfHeight <= 0) {
        break
      }
      shelfY += shelfHeight
    }

    if (placedInSlice === 0) break

    // Advance guillotine slice X to actual max extent reached in this wall
    let maxReachedX = sliceX
    for (let i = placements.length - placedInSlice; i < placements.length; i++) {
      const endX = placements[i].x + placements[i].dx
      if (endX > maxReachedX) maxReachedX = endX
    }
    sliceX = Math.max(sliceX + 1, maxReachedX)
    seenAnchors.push({ x: sliceX, y: 0, z: 0 })
  }

  const unplaced = remaining.map((item) =>
    diagnoseUnplacedItem(
      item,
      placements,
      container,
      constraints,
      tracker,
      seenAnchors,
      currentWeightDeciKg
    )
  )

  const metrics = buildPackingMetrics(
    totalItems,
    placements,
    container,
    constraints,
    performance.now() - t0
  )

  return {
    algorithm: 'layer-baseline',
    container,
    placements,
    unplaced,
    metrics,
  }
}
