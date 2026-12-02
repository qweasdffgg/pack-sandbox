import type {
  CargoSku,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
} from '../types/packing'
import { solveDualComparison, solvePacking } from './solver'
import type { DualPackingComparison } from './solver'

export type PackingWorkerRequest =
  | {
      requestId: number
      mode: 'single'
      algorithm: 'extreme-point' | 'layer-baseline'
      skus: CargoSku[]
      container: ContainerSpec
      constraints: PackingConstraints
    }
  | {
      requestId: number
      mode: 'compare'
      skus: CargoSku[]
      container: ContainerSpec
      constraints: PackingConstraints
    }

export interface PackingWorkerResponse {
  requestId: number
  mode: 'single' | 'compare'
  singleResult?: PackingResult
  compareResult?: DualPackingComparison
  error?: string
}

const workerScope = self as unknown as DedicatedWorkerGlobalScope

workerScope.onmessage = (event: MessageEvent<PackingWorkerRequest>) => {
  const payload = event.data
  try {
    if (payload.mode === 'single') {
      const singleResult = solvePacking(
        payload.algorithm,
        payload.skus,
        payload.container,
        payload.constraints
      )
      const response: PackingWorkerResponse = {
        requestId: payload.requestId,
        mode: 'single',
        singleResult,
      }
      workerScope.postMessage(response)
    } else {
      const compareResult = solveDualComparison(
        payload.skus,
        payload.container,
        payload.constraints
      )
      const response: PackingWorkerResponse = {
        requestId: payload.requestId,
        mode: 'compare',
        compareResult,
      }
      workerScope.postMessage(response)
    }
  } catch (err) {
    const response: PackingWorkerResponse = {
      requestId: payload.requestId,
      mode: payload.mode,
      error: err instanceof Error ? err.message : String(err),
    }
    workerScope.postMessage(response)
  }
}
