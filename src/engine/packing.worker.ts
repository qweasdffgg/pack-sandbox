import type {
  AnnealingProgress,
  CargoSku,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
} from '../types/packing'
import { solveDualComparison, solvePacking } from './solver'
import type { DualPackingComparison } from './solver'
import { createAnnealingStepper } from './metaHeuristic'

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
  | {
      requestId: number
      mode: 'annealing'
      skus: CargoSku[]
      container: ContainerSpec
      constraints: PackingConstraints
      seed: number
      budgetMs: number
      maxIterations?: number
    }
  | {
      requestId: number
      mode: 'abort-annealing'
    }

export interface PackingWorkerResponse {
  requestId: number
  mode: 'single' | 'compare' | 'annealing'
  type: 'result' | 'progress' | 'aborted'
  singleResult?: PackingResult
  compareResult?: DualPackingComparison
  annealingResult?: PackingResult
  progress?: AnnealingProgress
  error?: string
}

const workerScope = self as unknown as DedicatedWorkerGlobalScope

let activeAnnealingRequestId = 0
let abortedAnnealingRequestId = 0

function yieldMacroTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

async function runChunkedAnnealing(
  payload: Extract<PackingWorkerRequest, { mode: 'annealing' }>
): Promise<void> {
  const { requestId, skus, container, constraints, seed, budgetMs, maxIterations } =
    payload
  activeAnnealingRequestId = requestId

  try {
    const stepper = createAnnealingStepper(skus, container, constraints, {
      seed,
      budgetMs,
      maxIterations,
      requestId,
      shouldAbort: () =>
        abortedAnnealingRequestId === requestId ||
        activeAnnealingRequestId !== requestId,
    })

    let lastProgressSent = 0

    while (true) {
      if (
        abortedAnnealingRequestId === requestId ||
        activeAnnealingRequestId !== requestId
      ) {
        const abortedMsg: PackingWorkerResponse = {
          requestId,
          mode: 'annealing',
          type: 'aborted',
        }
        workerScope.postMessage(abortedMsg)
        return
      }

      const { done, progress } = stepper.stepBatch(6)
      const now = performance.now()

      if (done || now - lastProgressSent >= 70) {
        const progressMsg: PackingWorkerResponse = {
          requestId,
          mode: 'annealing',
          type: 'progress',
          progress,
        }
        workerScope.postMessage(progressMsg)
        lastProgressSent = now
      }

      if (done) break

      // Yield between micro-batches so abort messages and progress frames flow without blocking!
      await yieldMacroTask()
    }

    if (
      abortedAnnealingRequestId === requestId ||
      activeAnnealingRequestId !== requestId
    ) {
      const abortedMsg: PackingWorkerResponse = {
        requestId,
        mode: 'annealing',
        type: 'aborted',
      }
      workerScope.postMessage(abortedMsg)
      return
    }

    const annealingResult = stepper.finalize()
    const doneMsg: PackingWorkerResponse = {
      requestId,
      mode: 'annealing',
      type: 'result',
      annealingResult,
    }
    workerScope.postMessage(doneMsg)
  } catch (err) {
    const errMsg: PackingWorkerResponse = {
      requestId,
      mode: 'annealing',
      type: 'result',
      error: err instanceof Error ? err.message : String(err),
    }
    workerScope.postMessage(errMsg)
  }
}

workerScope.onmessage = (event: MessageEvent<PackingWorkerRequest>) => {
  const payload = event.data

  if (payload.mode === 'abort-annealing') {
    abortedAnnealingRequestId = payload.requestId
    return
  }

  if (payload.mode === 'annealing') {
    void runChunkedAnnealing(payload)
    return
  }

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
        type: 'result',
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
        type: 'result',
        compareResult,
      }
      workerScope.postMessage(response)
    }
  } catch (err) {
    const response: PackingWorkerResponse = {
      requestId: payload.requestId,
      mode: payload.mode,
      type: 'result',
      error: err instanceof Error ? err.message : String(err),
    }
    workerScope.postMessage(response)
  }
}
