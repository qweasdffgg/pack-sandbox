import type {
  AlgorithmType,
  CargoSku,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
} from '../types/packing'
import { solveExtremePoint } from './extremePoint'
import { solveLayerBaseline } from './layerBaseline'

export interface DualPackingComparison {
  extremePoint: PackingResult
  layerBaseline: PackingResult
}

export function solvePacking(
  algorithm: Exclude<AlgorithmType, 'ortools-remote'>,
  skus: CargoSku[],
  container: ContainerSpec,
  constraints: PackingConstraints
): PackingResult {
  if (algorithm === 'layer-baseline') {
    return solveLayerBaseline(skus, container, constraints)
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
