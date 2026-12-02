import { describe, expect, it } from 'vitest'
import {
  CONTAINER_CATALOG,
  DEFAULT_CONSTRAINTS,
  PRESET_SCENARIOS,
  generateSeededSkus,
} from '../../presets/scenarios'
import { solveDualComparison, solvePacking } from '../solver'
import {
  aabbIntersects,
  evaluateBottomSupport,
  isWithinBounds,
  toDeciKg,
} from '../geometry'
import type {
  CargoSku,
  PackingConstraints,
  PackingResult,
} from '../../types/packing'

function stripTiming(res: PackingResult) {
  return {
    ...res,
    metrics: {
      ...res.metrics,
      computeTimeMs: 0,
    },
  }
}

function assertAllSixInvariants(
  result: PackingResult,
  skus: CargoSku[],
  constraints: PackingConstraints
) {
  const { placements, container } = result
  const skuById = new Map(skus.map((s) => [s.skuId, s]))

  // Invariant 1: Zero out-of-bounds + exact integer mm coordinates
  for (const p of placements) {
    expect(Number.isInteger(p.x)).toBe(true)
    expect(Number.isInteger(p.y)).toBe(true)
    expect(Number.isInteger(p.z)).toBe(true)
    expect(Number.isInteger(p.dx)).toBe(true)
    expect(Number.isInteger(p.dy)).toBe(true)
    expect(Number.isInteger(p.dz)).toBe(true)
    expect(
      isWithinBounds(p.x, p.y, p.z, p.dx, p.dy, p.dz, container)
    ).toBe(true)
  }

  // Invariant 2: Zero AABB overlaps
  for (let i = 0; i < placements.length; i++) {
    for (let j = i + 1; j < placements.length; j++) {
      expect(aabbIntersects(placements[i], placements[j])).toBe(false)
    }
  }

  // Invariant 3: Total weight does not exceed container maxWeightKg
  if (constraints.enforceWeightLimit) {
    expect(result.metrics.totalWeightKg).toBeLessThanOrEqual(
      container.maxWeightKg + 1e-6
    )
  }

  // Invariant 4: Every y > 0 placement satisfies supportRatio >= minSupportRatio
  const directLoadDeciByItem = new Map<string, number>()
  for (const p of placements) {
    directLoadDeciByItem.set(p.itemId, 0)
  }

  for (const p of placements) {
    const sup = evaluateBottomSupport(p.x, p.y, p.z, p.dx, p.dz, placements)
    if (p.y > 0) {
      expect(sup.supportRatio).toBeGreaterThanOrEqual(
        constraints.minSupportRatio - 1e-9
      )
    } else {
      expect(sup.supportRatio).toBe(1)
    }

    // Invariant 5a: Zero fragile crushed + accumulate proportional direct top load
    if (!sup.onFloor && sup.supportedAreaMm2 > 0) {
      const pWeightDeci = toDeciKg(p.weightKg)
      for (const c of sup.contacts) {
        if (constraints.enforceFragility) {
          expect(c.placement.fragile).toBe(false)
        }
        const share = c.overlapAreaMm2 / sup.supportedAreaMm2
        const added = Math.ceil(pWeightDeci * share)
        directLoadDeciByItem.set(
          c.placement.itemId,
          (directLoadDeciByItem.get(c.placement.itemId) ?? 0) + added
        )
      }
    }
  }

  // Invariant 5b: Zero direct top-load bearing violations
  if (constraints.enforceLoadBearing) {
    for (const p of placements) {
      const sku = skuById.get(p.skuId)
      expect(sku).toBeDefined()
      const maxDeci = sku!.fragile ? 0 : toDeciKg(sku!.maxTopLoadKg)
      const actualDeci = directLoadDeciByItem.get(p.itemId) ?? 0
      expect(actualDeci).toBeLessThanOrEqual(maxDeci)
    }
  }
}

describe('Pack Sandbox — 6 Hard Invariants (3 Presets × 2 Algorithms)', () => {
  const algorithms = ['layer-baseline', 'extreme-point'] as const

  for (const preset of PRESET_SCENARIOS) {
    for (const alg of algorithms) {
      it(`[${preset.id}] × [${alg}] passes all 6 hard physical & determinism invariants`, () => {
        const constraints: PackingConstraints = {
          ...DEFAULT_CONSTRAINTS,
          ...(preset.constraints ?? {}),
        }

        const run1 = solvePacking(alg, preset.skus, preset.container, constraints)
        const run2 = solvePacking(alg, preset.skus, preset.container, constraints)

        expect(run1.placements.length + run1.unplaced.length).toBe(
          run1.metrics.totalItems
        )
        expect(run1.metrics.loadedItems).toBeGreaterThan(0)

        // Invariants 1..5
        assertAllSixInvariants(run1, preset.skus, constraints)

        // Invariant 6: 100% identical JSON output across repeated runs
        expect(JSON.stringify(stripTiming(run1))).toBe(
          JSON.stringify(stripTiming(run2))
        )
      })
    }
  }

  it('produces 100% identical results across repeated seeded Mulberry32 runs', () => {
    const container = CONTAINER_CATALOG[1]
    const seed = 998877

    const skusA = generateSeededSkus(seed, container)
    const skusB = generateSeededSkus(seed, container)
    expect(JSON.stringify(skusA)).toBe(JSON.stringify(skusB))

    const epA = solvePacking('extreme-point', skusA, container, DEFAULT_CONSTRAINTS)
    const epB = solvePacking('extreme-point', skusB, container, DEFAULT_CONSTRAINTS)

    assertAllSixInvariants(epA, skusA, DEFAULT_CONSTRAINTS)
    expect(JSON.stringify(stripTiming(epA))).toBe(
      JSON.stringify(stripTiming(epB))
    )
  })

  it('Extreme Point beats Layer Baseline on E-commerce Multi-SKU Stress preset within fast compute budget', () => {
    const stress = PRESET_SCENARIOS[2]
    expect(stress.skus.reduce((sum, s) => sum + s.quantity, 0)).toBeGreaterThanOrEqual(65)

    const { extremePoint, layerBaseline } = solveDualComparison(
      stress.skus,
      stress.container,
      DEFAULT_CONSTRAINTS
    )

    // Effectiveness assertion: higher load rate OR higher volume utilization (actually both!)
    const beatsLoadOrVol =
      extremePoint.metrics.loadRate > layerBaseline.metrics.loadRate ||
      extremePoint.metrics.volumeUtilization >
        layerBaseline.metrics.volumeUtilization
    expect(beatsLoadOrVol).toBe(true)
    expect(extremePoint.metrics.volumeUtilization).toBeGreaterThan(
      layerBaseline.metrics.volumeUtilization
    )

    // Performance assertion: single solve completes quickly (< 500 ms)
    expect(extremePoint.metrics.computeTimeMs).toBeLessThan(500)
    expect(layerBaseline.metrics.computeTimeMs).toBeLessThan(500)
  })
})
