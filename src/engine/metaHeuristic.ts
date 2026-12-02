import type {
  AnnealingProgress,
  CargoSku,
  ContainerSpec,
  ExpandedCargoItem,
  PackingConstraints,
  PackingMetrics,
  PackingResult,
} from '../types/packing'
import {
  buildPackingMetrics,
  diagnoseUnplacedItem,
  expandCargoSkus,
} from './geometry'
import {
  decodeExtremePointOrder,
  findBestDeterministicExtremePoint,
} from './extremePoint'
import type { ExtremePointDecodeResult } from './extremePoint'
import { createMulberry32 } from './rng'

export interface AnnealingOptions {
  /** Deterministic Mulberry32 seed (default 202604) */
  seed?: number
  /** Time budget in milliseconds (default 1500ms) */
  budgetMs?: number
  /** Deterministic iteration cap ensuring reproducible identical results for same seed */
  maxIterations?: number
  /** Request ID attached to streamed progress messages */
  requestId?: number
  /** Lightweight progress callback throttled during search */
  onProgress?: (progress: AnnealingProgress) => void
  /** Cooperative abort check */
  shouldAbort?: () => boolean
}

interface CandidateSolution {
  order: ExpandedCargoItem[]
  orientPref: Map<string, number>
  pass: ExtremePointDecodeResult
  metrics: PackingMetrics
  energy: number
}

/**
 * Strict hierarchical objective comparator:
 *   1. loadedItems descending
 *   2. volumeUtilization descending
 *   3. CoG deviation (offsetXRatio + offsetZRatio) ascending (balanced preferred)
 */
function isStrictlyBetter(a: PackingMetrics, b: PackingMetrics): boolean {
  if (a.loadedItems !== b.loadedItems) {
    return a.loadedItems > b.loadedItems
  }
  if (Math.abs(a.volumeUtilization - b.volumeUtilization) > 1e-6) {
    return a.volumeUtilization > b.volumeUtilization
  }
  if (a.cog.isBalanced !== b.cog.isBalanced) {
    return a.cog.isBalanced
  }
  const devA = a.cog.offsetXRatio + a.cog.offsetZRatio
  const devB = b.cog.offsetXRatio + b.cog.offsetZRatio
  return devA < devB - 1e-6
}

/**
 * Continuous scalar objective for Simulated Annealing Metropolis acceptance probability.
 */
function computeScalarScore(m: PackingMetrics): number {
  const dev = m.cog.offsetXRatio + m.cog.offsetZRatio
  return (
    m.loadedItems * 10000 +
    m.volumeUtilization * 6000 +
    (m.cog.isBalanced ? 120 : 0) -
    dev * 240
  )
}

/**
 * Generates a neighbor state using deterministic Mulberry32 perturbation moves:
 *   1. Bottleneck / Unplaced promotion (promotes a failed item earlier in sequence)
 *   2. Cross-SKU order swap
 *   3. Contiguous segment reversal (2-opt)
 *   4. Local orientation preference perturbation
 */
function mutateNeighbor(
  source: CandidateSolution,
  rng: () => number
): { order: ExpandedCargoItem[]; orientPref: Map<string, number> } {
  const nextOrder = [...source.order]
  const nextPref = new Map(source.orientPref)
  const n = nextOrder.length
  if (n < 2) return { order: nextOrder, orientPref: nextPref }

  const moveRoll = rng()

  if (moveRoll < 0.34 && source.pass.failed.length > 0) {
    // Move 1: Guided bottleneck promotion — move an unplaced item earlier to get priority space
    const targetFailed =
      source.pass.failed[Math.floor(rng() * source.pass.failed.length)]
    const curIdx = nextOrder.findIndex(
      (it) => it.itemId === targetFailed.itemId
    )
    if (curIdx > 0) {
      const destIdx = Math.floor(rng() * Math.max(1, Math.min(curIdx, Math.ceil(n * 0.65))))
      const [moved] = nextOrder.splice(curIdx, 1)
      nextOrder.splice(destIdx, 0, moved)
      // Also try perturbing its orientation preference
      nextPref.set(moved.itemId, Math.floor(rng() * 6))
    }
  } else if (moveRoll < 0.64) {
    // Move 2: Cross-SKU order swap (prefers swapping two items from different SKUs)
    const i = Math.floor(rng() * n)
    let j = Math.floor(rng() * n)
    for (let tries = 0; tries < 6 && nextOrder[j].skuId === nextOrder[i].skuId; tries++) {
      j = Math.floor(rng() * n)
    }
    if (i !== j) {
      const tmp = nextOrder[i]
      nextOrder[i] = nextOrder[j]
      nextOrder[j] = tmp
    }
  } else if (moveRoll < 0.84) {
    // Move 3: Segment reversal (2-opt local sequence inversion)
    const segLen = 2 + Math.floor(rng() * Math.min(8, n - 1))
    const start = Math.floor(rng() * (n - segLen + 1))
    let lo = start
    let hi = start + segLen - 1
    while (lo < hi) {
      const tmp = nextOrder[lo]
      nextOrder[lo] = nextOrder[hi]
      nextOrder[hi] = tmp
      lo++
      hi--
    }
  } else {
    // Move 4: Local orientation preference perturbation (1..3 items or an entire SKU group)
    const count = 1 + Math.floor(rng() * 3)
    for (let k = 0; k < count; k++) {
      const picked = nextOrder[Math.floor(rng() * n)]
      const newOrient = Math.floor(rng() * 6)
      if (rng() < 0.45) {
        // Apply coherent orientation preference across same SKU
        for (let idx = 0; idx < n; idx++) {
          if (nextOrder[idx].skuId === picked.skuId) {
            nextPref.set(nextOrder[idx].itemId, newOrient)
          }
        }
      } else {
        nextPref.set(picked.itemId, newOrient)
      }
    }
  }

  return { order: nextOrder, orientPref: nextPref }
}

export interface AnnealingStepper {
  readonly totalItems: number
  readonly seed: number
  readonly budgetMs: number
  readonly maxIterations: number
  stepBatch(batchSize: number): { done: boolean; progress: AnnealingProgress }
  finalize(): PackingResult
}

/**
 * Creates a resumable deterministic Simulated Annealing stepper over the Extreme Point decoder.
 * Used identically by both synchronous `solveEpAnnealing()` (tests) and chunked async Web Worker!
 */
export function createAnnealingStepper(
  skus: CargoSku[],
  container: ContainerSpec,
  constraints: PackingConstraints,
  options: AnnealingOptions = {}
): AnnealingStepper {
  const t0 = performance.now()
  const seed = Math.max(1, Math.floor(Math.abs(options.seed ?? 202604)))
  const budgetMs = Math.max(50, options.budgetMs ?? 1500)
  const maxIterations = Math.max(1, options.maxIterations ?? 180)
  const requestId = options.requestId ?? 0

  const rng = createMulberry32(seed)
  const expanded = expandCargoSkus(skus)
  const totalItems = expanded.length

  // Warm start directly from best deterministic Extreme Point solution -> NEVER worse than EP!
  const initialWinner = findBestDeterministicExtremePoint(
    expanded,
    container,
    constraints
  )

  let current: CandidateSolution = {
    order: [...initialWinner.ordered],
    orientPref: new Map<string, number>(),
    pass: initialWinner.pass,
    metrics: initialWinner.metrics,
    energy: computeScalarScore(initialWinner.metrics),
  }

  let globalBest: CandidateSolution = {
    order: [...current.order],
    orientPref: new Map(current.orientPref),
    pass: current.pass,
    metrics: current.metrics,
    energy: current.energy,
  }

  let iterations = 0
  let improvedCount = 0
  let stagnantIters = 0

  const initialTemp = 1200
  const minTemp = 8

  const makeProgress = (): AnnealingProgress => ({
    requestId,
    iterations,
    elapsedMs: Math.round(performance.now() - t0),
    budgetMs,
    bestLoadedItems: globalBest.metrics.loadedItems,
    totalItems,
    bestLoadRate: globalBest.metrics.loadRate,
    bestVolumeUtilization: globalBest.metrics.volumeUtilization,
    improvedCount,
  })

  function stepBatch(batchSize: number): {
    done: boolean
    progress: AnnealingProgress
  } {
    if (totalItems <= 1) {
      return { done: true, progress: makeProgress() }
    }

    for (let b = 0; b < batchSize; b++) {
      if (
        iterations >= maxIterations ||
        (iterations >= 12 && performance.now() - t0 >= budgetMs) ||
        options.shouldAbort?.()
      ) {
        return { done: true, progress: makeProgress() }
      }

      iterations++
      const progressFrac = Math.min(1, iterations / maxIterations)
      const temp = initialTemp * Math.pow(minTemp / initialTemp, progressFrac)

      const neighborInput = mutateNeighbor(current, rng)
      const pass = decodeExtremePointOrder(
        neighborInput.order,
        container,
        constraints,
        neighborInput.orientPref
      )
      const metrics = buildPackingMetrics(
        totalItems,
        pass.placements,
        container,
        constraints,
        0
      )
      const energy = computeScalarScore(metrics)
      const delta = energy - current.energy

      const cand: CandidateSolution = {
        order: neighborInput.order,
        orientPref: neighborInput.orientPref,
        pass,
        metrics,
        energy,
      }

      // Metropolis acceptance criterion
      if (delta >= 0 || rng() < Math.exp(delta / Math.max(0.01, temp))) {
        current = cand
      }

      if (isStrictlyBetter(cand.metrics, globalBest.metrics)) {
        globalBest = {
          order: [...cand.order],
          orientPref: new Map(cand.orientPref),
          pass: cand.pass,
          metrics: cand.metrics,
          energy: cand.energy,
        }
        improvedCount++
        stagnantIters = 0
      } else {
        stagnantIters++
        // Occasional restart to globalBest on stagnation to intensify neighborhood search
        if (stagnantIters >= 32) {
          current = {
            order: [...globalBest.order],
            orientPref: new Map(globalBest.orientPref),
            pass: globalBest.pass,
            metrics: globalBest.metrics,
            energy: globalBest.energy,
          }
          stagnantIters = 0
        }
      }
    }

    const done =
      iterations >= maxIterations ||
      performance.now() - t0 >= budgetMs ||
      Boolean(options.shouldAbort?.())
    return { done, progress: makeProgress() }
  }

  function finalize(): PackingResult {
    const unplaced = globalBest.pass.failed.map((item) =>
      diagnoseUnplacedItem(
        item,
        globalBest.pass.placements,
        container,
        constraints,
        globalBest.pass.tracker,
        globalBest.pass.extremePoints,
        globalBest.pass.currentWeightDeciKg
      )
    )

    const elapsedMs = performance.now() - t0
    const finalMetrics = buildPackingMetrics(
      totalItems,
      globalBest.pass.placements,
      container,
      constraints,
      elapsedMs
    )

    return {
      algorithm: 'ep-annealing',
      container,
      placements: globalBest.pass.placements,
      unplaced,
      metrics: finalMetrics,
      searchMeta: {
        iterations,
        improvedCount,
        seed,
        budgetMs,
      },
    }
  }

  return {
    totalItems,
    seed,
    budgetMs,
    maxIterations,
    stepBatch,
    finalize,
  }
}

/**
 * Synchronous Extreme-Point Simulated Annealing solver (`ep-annealing`).
 */
export function solveEpAnnealing(
  skus: CargoSku[],
  container: ContainerSpec,
  constraints: PackingConstraints,
  options: AnnealingOptions = {}
): PackingResult {
  const stepper = createAnnealingStepper(skus, container, constraints, options)
  let lastReport = performance.now()

  while (true) {
    const { done, progress } = stepper.stepBatch(8)
    const now = performance.now()
    if (options.onProgress && (done || now - lastReport >= 65)) {
      options.onProgress(progress)
      lastReport = now
    }
    if (done) break
  }

  return stepper.finalize()
}
