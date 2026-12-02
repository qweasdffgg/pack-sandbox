import type {
  CargoSku,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
} from '../types/packing'
import { solveDualComparison, solvePacking } from './solver'
import type { DualPackingComparison } from './solver'
import type {
  PackingWorkerRequest,
  PackingWorkerResponse,
} from './packing.worker'

/**
 * Web Worker client for executing `extreme-point` and `layer-baseline`
 * off the main UI thread via `packing.worker.ts`, with stale-request cancellation.
 */
export class PackingWorkerClient {
  private worker: Worker | null = null
  private nextRequestId = 1
  private latestRequestId = 0
  private pending = new Map<
    number,
    {
      resolve: (value: PackingWorkerResponse | null) => void
      reject: (reason?: unknown) => void
    }
  >()

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null
    if (!this.worker) {
      this.worker = new Worker(
        new URL('./packing.worker.ts', import.meta.url),
        { type: 'module' }
      )
      this.worker.onmessage = (event: MessageEvent<PackingWorkerResponse>) => {
        const res = event.data
        if (res.type === 'progress') return
        const entry = this.pending.get(res.requestId)
        if (!entry) return
        this.pending.delete(res.requestId)

        if (res.requestId < this.latestRequestId) {
          entry.resolve(null)
          return
        }
        if (res.error) {
          entry.reject(new Error(res.error))
        } else {
          entry.resolve(res)
        }
      }
      this.worker.onerror = (err) => {
        for (const [, entry] of this.pending) {
          entry.reject(err)
        }
        this.pending.clear()
      }
    }
    return this.worker
  }

  public async solveSingle(
    algorithm: 'extreme-point' | 'layer-baseline',
    skus: CargoSku[],
    container: ContainerSpec,
    constraints: PackingConstraints
  ): Promise<PackingResult | null> {
    const requestId = this.nextRequestId++
    this.latestRequestId = requestId

    const plainSkus: CargoSku[] = skus.map((s) => ({ ...s }))
    const plainContainer: ContainerSpec = { ...container }
    const plainConstraints: PackingConstraints = { ...constraints }

    const worker = this.ensureWorker()
    if (!worker) {
      return solvePacking(algorithm, plainSkus, plainContainer, plainConstraints)
    }

    const res = await new Promise<PackingWorkerResponse | null>(
      (resolve, reject) => {
        this.pending.set(requestId, { resolve, reject })
        const req: PackingWorkerRequest = {
          requestId,
          mode: 'single',
          algorithm,
          skus: plainSkus,
          container: plainContainer,
          constraints: plainConstraints,
        }
        worker.postMessage(req)
      }
    )
    return res?.singleResult ?? null
  }

  public async solveBoth(
    skus: CargoSku[],
    container: ContainerSpec,
    constraints: PackingConstraints
  ): Promise<DualPackingComparison | null> {
    const requestId = this.nextRequestId++
    this.latestRequestId = requestId

    const plainSkus: CargoSku[] = skus.map((s) => ({ ...s }))
    const plainContainer: ContainerSpec = { ...container }
    const plainConstraints: PackingConstraints = { ...constraints }

    const worker = this.ensureWorker()
    if (!worker) {
      return solveDualComparison(plainSkus, plainContainer, plainConstraints)
    }

    const res = await new Promise<PackingWorkerResponse | null>(
      (resolve, reject) => {
        this.pending.set(requestId, { resolve, reject })
        const req: PackingWorkerRequest = {
          requestId,
          mode: 'compare',
          skus: plainSkus,
          container: plainContainer,
          constraints: plainConstraints,
        }
        worker.postMessage(req)
      }
    )
    return res?.compareResult ?? null
  }

  public dispose(): void {
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
    this.pending.clear()
  }
}
