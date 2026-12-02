import type {
  AlgorithmType,
  CargoSku,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
} from '../types/packing'
import { solveExtremePoint } from './extremePoint'
import { solveLayerBaseline } from './layerBaseline'
import { solveEpAnnealing } from './metaHeuristic'
import type { AnnealingOptions } from './metaHeuristic'

export interface DualPackingComparison {
  extremePoint: PackingResult
  layerBaseline: PackingResult
}

export function solvePacking(
  algorithm: AlgorithmType,
  skus: CargoSku[],
  container: ContainerSpec,
  constraints: PackingConstraints,
  annealingOptions?: AnnealingOptions
): PackingResult {
  if (algorithm === 'layer-baseline') {
    return solveLayerBaseline(skus, container, constraints)
  }
  if (algorithm === 'ep-annealing') {
    return solveEpAnnealing(skus, container, constraints, annealingOptions)
  }
  return solveExtremePoint(skus, container, constraints)
}

export function solveDualComparison(
  skus: CargoSku[],
  container: ContainerSpec,
  constraints: PackingConstraints
): DualPackingComparison {
  return {
    extremePoint: solveExtremePoint(skus, container, constraints),
    layerBaseline: solveLayerBaseline(skus, container, constraints),
  }
}
