import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import type {
  AlgorithmType,
  AnnealingProgress,
  CargoSku,
  CoGReport,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
  Placement,
  PresetScenario,
} from '../types/packing'
import {
  DEFAULT_CONSTRAINTS,
  PRESET_SCENARIOS,
  generateSeededSkus,
} from '../presets/scenarios'
import { computeCoGReport } from '../engine/geometry'
import { solveDualComparison } from '../engine/solver'
import { solveEpAnnealing } from '../engine/metaHeuristic'
import type {
  PackingWorkerRequest,
  PackingWorkerResponse,
} from '../engine/packing.worker'

export type SolverAlgoKey = AlgorithmType
export type PlaybackSpeed = 1 | 2 | 4
export type ToastType = 'success' | 'error' | 'info'
export type RightPanelTab = 'charts' | 'sequence' | 'diagnostics'

export interface ToastMessage {
  type: ToastType
  text: string
}

export interface ImportedOrderData {
  container?: ContainerSpec
  constraints?: Partial<PackingConstraints>
  skus: CargoSku[]
  activeAlgorithm?: SolverAlgoKey
}

export const usePackingStore = defineStore('packing', () => {
  const defaultPreset = PRESET_SCENARIOS[0]

  // Core input state
  const activePresetId = ref<string>(defaultPreset.id)
  const container = ref<ContainerSpec>({ ...defaultPreset.container })
  const skus = ref<CargoSku[]>(defaultPreset.skus.map((s) => ({ ...s })))
  const seed = ref<number>(defaultPreset.seed)
  const constraints = ref<PackingConstraints>({
    ...DEFAULT_CONSTRAINTS,
    ...(defaultPreset.constraints ?? {}),
  })

  // Active viewed algorithm (3 tiers)
  const activeAlgorithm = ref<SolverAlgoKey>('extreme-point')

  // Instant first-frame baseline solutions (zero empty flash)
  const initialDual = solveDualComparison(
    skus.value,
    container.value,
    constraints.value
  )
  const extremePointResult = shallowRef<PackingResult>(initialDual.extremePoint)
  const layerBaselineResult = shallowRef<PackingResult>(
    initialDual.layerBaseline
  )
  const annealingResult = shallowRef<PackingResult | null>(null)
  const annealingStale = ref<boolean>(false)

  const isSolving = ref<boolean>(false)
  const isAnnealing = ref<boolean>(false)
  const annealingProgress = ref<AnnealingProgress | null>(null)
  const solveVersion = ref<number>(1)

  // Step-by-step playback state
  const currentStep = ref<number>(initialDual.extremePoint.placements.length)
  const isPlaying = ref<boolean>(false)
  const playbackSpeed = ref<PlaybackSpeed>(1)

  // 3D overlay toggles
  const showCog = ref<boolean>(true)
  const xrayMode = ref<boolean>(false)

  // Hover, single-box selection & SKU batch highlight state
  const hoveredItemId = ref<string | null>(null)
  const selectedItemId = ref<string | null>(null)
  const highlightedSkuId = ref<string | null>(null)

  // Modals state
  const isSkuModalOpen = ref<boolean>(false)
  const editingSkuId = ref<string | null>(null)
  const isAlgoModalOpen = ref<boolean>(false)

  // Collapsible sidebars & active right analysis tab
  const leftCollapsed = ref<boolean>(false)
  const rightCollapsed = ref<boolean>(false)
  const activeRightTab = ref<RightPanelTab>('charts')

  // Camera preset state (for UI indicator & keyboard shortcuts)
  const activeCameraPreset = ref<'iso' | 'top' | 'side' | 'door' | null>('iso')
  let cameraPresetTriggerFn: ((preset: 'iso' | 'top' | 'side' | 'door') => void) | null = null

  // Non-blocking dark Toast state
  const toast = ref<ToastMessage | null>(null)
  let toastTimer: number | null = null

  // Non-reactive Worker, requestId guards & on-demand PNG capture callback
  let worker: Worker | null = null
  let latestCompareRequestId = 0
  let latestAnnealingRequestId = 0
  let playbackTimer: number | null = null
  let screenshotCaptureFn: (() => string | null) | null = null

  function showToast(
    text: string,
    type: ToastType = 'info',
    durationMs = 3200
  ): void {
    toast.value = { type, text }
    if (toastTimer !== null) window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => {
      toast.value = null
    }, durationMs)
  }

  function clearToast(): void {
    toast.value = null
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer)
      toastTimer = null
    }
  }

  function ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null
    if (!worker) {
      worker = new Worker(
        new URL('../engine/packing.worker.ts', import.meta.url),
        { type: 'module' }
      )
      worker.onmessage = (event: MessageEvent<PackingWorkerResponse>) => {
        const res = event.data

        if (res.mode === 'annealing') {
          if (res.requestId !== latestAnnealingRequestId) return

          if (res.type === 'progress' && res.progress) {
            annealingProgress.value = res.progress
            return
          }
          if (res.type === 'aborted') {
            isAnnealing.value = false
            annealingProgress.value = null
            return
          }

          isAnnealing.value = false
          annealingProgress.value = null
          if (res.error || !res.annealingResult) {
            showToast(`退火寻优失败：${res.error ?? '未知错误'}`, 'error')
            return
          }

          annealingResult.value = res.annealingResult
          annealingStale.value = false
          activeAlgorithm.value = 'ep-annealing'
          solveVersion.value += 1
          stopPlayback()
          currentStep.value = res.annealingResult.placements.length
          selectedItemId.value = null
          hoveredItemId.value = null
          highlightedSkuId.value = null

          const m = res.annealingResult.metrics
          const iters = res.annealingResult.searchMeta?.iterations ?? 0
          showToast(
            `退火寻优完成（${iters} 轮 · ${Math.round(m.computeTimeMs)}ms）：装入 ${m.loadedItems}/${m.totalItems} 件 · 空间 ${(m.volumeUtilization * 100).toFixed(1)}%`,
            'success',
            3600
          )
          return
        }

        // Fast dual EP + Layer response
        if (res.requestId < latestCompareRequestId) return
        isSolving.value = false
        if (res.error || !res.compareResult) return

        extremePointResult.value = res.compareResult.extremePoint
        layerBaselineResult.value = res.compareResult.layerBaseline
        solveVersion.value += 1

        stopPlayback()
        currentStep.value = currentResult.value.placements.length
        selectedItemId.value = null
        hoveredItemId.value = null
        highlightedSkuId.value = null
      }
      worker.onerror = () => {
        isSolving.value = false
        isAnnealing.value = false
        annealingProgress.value = null
      }
    }
    return worker
  }

  // Fresh non-stale annealing result (used by ECharts & 3-algorithm comparisons)
  const validAnnealingResult = computed<PackingResult | null>(() =>
    annealingResult.value && !annealingStale.value ? annealingResult.value : null
  )

  const currentResult = computed<PackingResult>(() => {
    if (activeAlgorithm.value === 'ep-annealing' && annealingResult.value) {
      return annealingResult.value
    }
    if (activeAlgorithm.value === 'layer-baseline') {
      return layerBaselineResult.value
    }
    return extremePointResult.value
  })

  const otherResult = computed<PackingResult>(() => {
    if (activeAlgorithm.value === 'ep-annealing') {
      return extremePointResult.value
    }
    if (activeAlgorithm.value === 'extreme-point') {
      return layerBaselineResult.value
    }
    return extremePointResult.value
  })

  const maxSteps = computed<number>(() => currentResult.value.placements.length)

  const visiblePlacements = computed<Placement[]>(() =>
    currentResult.value.placements.slice(0, currentStep.value)
  )

  const activeStepPlacement = computed<Placement | null>(() => {
    const list = currentResult.value.placements
    if (currentStep.value <= 0 || list.length === 0) return null
    return list[Math.min(currentStep.value, list.length) - 1] ?? null
  })

  const editingSku = computed<CargoSku | null>(() => {
    if (!editingSkuId.value) return null
    return skus.value.find((s) => s.skuId === editingSkuId.value) ?? null
  })

  const selectedPlacement = computed<Placement | null>(() => {
    if (!selectedItemId.value) return null
    return (
      currentResult.value.placements.find(
        (p) => p.itemId === selectedItemId.value
      ) ?? null
    )
  })

  const highlightedSkuSummary = computed<{
    skuId: string
    name: string
    color: string
    placedCount: number
  } | null>(() => {
    if (!highlightedSkuId.value) return null
    const sku = skus.value.find((s) => s.skuId === highlightedSkuId.value)
    const placed = currentResult.value.placements.filter(
      (p) => p.skuId === highlightedSkuId.value
    )
    return {
      skuId: highlightedSkuId.value,
      name: sku?.name ?? placed[0]?.name ?? highlightedSkuId.value,
      color: sku?.color ?? placed[0]?.color ?? '#f59e0b',
      placedCount: placed.length,
    }
  })

  const liveCoG = computed<CoGReport>(() => {
    if (currentStep.value >= currentResult.value.placements.length) {
      return currentResult.value.metrics.cog
    }
    return computeCoGReport(
      visiblePlacements.value,
      container.value,
      constraints.value
    )
  })

  const liveKpis = computed(() => {
    const visible = visiblePlacements.value
    const curMetrics = currentResult.value.metrics
    if (currentStep.value >= curMetrics.loadedItems) {
      return {
        loadedItems: curMetrics.loadedItems,
        totalItems: curMetrics.totalItems,
        loadRatePct: curMetrics.loadRate * 100,
        volumeUtilPct: curMetrics.volumeUtilization * 100,
        totalWeightKg: curMetrics.totalWeightKg,
        weightUtilPct: curMetrics.weightUtilization * 100,
      }
    }
    const totalItems = curMetrics.totalItems
    const containerVolMm3 =
      container.value.lengthMm *
      container.value.widthMm *
      container.value.heightMm
    let volMm3 = 0
    let weightKg = 0
    for (let i = 0; i < visible.length; i++) {
      const p = visible[i]
      volMm3 += p.dx * p.dy * p.dz
      weightKg += p.weightKg
    }
    return {
      loadedItems: visible.length,
      totalItems,
      loadRatePct: totalItems > 0 ? (visible.length / totalItems) * 100 : 100,
      volumeUtilPct: containerVolMm3 > 0 ? (volMm3 / containerVolMm3) * 100 : 0,
      totalWeightKg: Math.round(weightKg * 10) / 10,
      weightUtilPct:
        container.value.maxWeightKg > 0
          ? (weightKg / container.value.maxWeightKg) * 100
          : 0,
    }
  })

  const comparisonDelta = computed(() => {
    const cur = currentResult.value.metrics
    const oth = otherResult.value.metrics
    return {
      otherLabel:
        activeAlgorithm.value === 'ep-annealing'
          ? '极点'
          : activeAlgorithm.value === 'extreme-point'
            ? '层砌'
            : '极点',
      loadRateDiffPct:
        Math.round((cur.loadRate - oth.loadRate) * 1000) / 10,
      volumeUtilDiffPct:
        Math.round((cur.volumeUtilization - oth.volumeUtilization) * 1000) / 10,
      itemsDiff: cur.loadedItems - oth.loadedItems,
    }
  })

  /** Marks cached annealing result stale and cancels any active SA search when inputs mutate */
  function invalidateAnnealingCache(): void {
    if (isAnnealing.value) {
      cancelAnnealing(true)
    }
    if (annealingResult.value) {
      annealingStale.value = true
    }
    if (activeAlgorithm.value === 'ep-annealing') {
      activeAlgorithm.value = 'extreme-point'
    }
  }

  // Fast dual EP + Layer Worker solve
  function solveBothInWorker(preserveAnnealing = false): void {
    if (!preserveAnnealing) {
      invalidateAnnealingCache()
    }

    const requestId = ++latestCompareRequestId
    isSolving.value = true

    const plainSkus: CargoSku[] = skus.value.map((s) => ({ ...s }))
    const plainContainer: ContainerSpec = { ...container.value }
    const plainConstraints: PackingConstraints = { ...constraints.value }

    const w = ensureWorker()
    if (!w) {
      const dual = solveDualComparison(
        plainSkus,
        plainContainer,
        plainConstraints
      )
      if (requestId === latestCompareRequestId) {
        extremePointResult.value = dual.extremePoint
        layerBaselineResult.value = dual.layerBaseline
        solveVersion.value += 1
        stopPlayback()
        currentStep.value = currentResult.value.placements.length
        isSolving.value = false
      }
      return
    }

    const req: PackingWorkerRequest = {
      requestId,
      mode: 'compare',
      skus: plainSkus,
      container: plainContainer,
      constraints: plainConstraints,
    }
    w.postMessage(req)
  }

  // 3rd-tier Asynchronous Simulated Annealing in Web Worker (default budget 1500ms)
  function startAnnealing(budgetMs = 1500, maxIterations = 280): void {
    if (isAnnealing.value) {
      cancelAnnealing(true)
    }

    const requestId = ++latestAnnealingRequestId
    isAnnealing.value = true
    annealingProgress.value = {
      requestId,
      iterations: 0,
      elapsedMs: 0,
      budgetMs,
      bestLoadedItems: extremePointResult.value.metrics.loadedItems,
      totalItems: extremePointResult.value.metrics.totalItems,
      bestLoadRate: extremePointResult.value.metrics.loadRate,
      bestVolumeUtilization: extremePointResult.value.metrics.volumeUtilization,
      improvedCount: 0,
    }

    const plainSkus: CargoSku[] = skus.value.map((s) => ({ ...s }))
    const plainContainer: ContainerSpec = { ...container.value }
    const plainConstraints: PackingConstraints = { ...constraints.value }

    const w = ensureWorker()
    if (!w) {
      const sa = solveEpAnnealing(plainSkus, plainContainer, plainConstraints, {
        seed: seed.value,
        budgetMs,
        maxIterations,
      })
      annealingResult.value = sa
      annealingStale.value = false
      isAnnealing.value = false
      annealingProgress.value = null
      activeAlgorithm.value = 'ep-annealing'
      solveVersion.value += 1
      currentStep.value = sa.placements.length
      return
    }

    const req: PackingWorkerRequest = {
      requestId,
      mode: 'annealing',
      skus: plainSkus,
      container: plainContainer,
      constraints: plainConstraints,
      seed: seed.value,
      budgetMs,
      maxIterations,
    }
    w.postMessage(req)
  }

  function cancelAnnealing(silent = false): void {
    if (!isAnnealing.value) return
    const reqId = latestAnnealingRequestId
    latestAnnealingRequestId += 1
    isAnnealing.value = false
    annealingProgress.value = null
    if (worker) {
      const abortReq: PackingWorkerRequest = {
        requestId: reqId,
        mode: 'abort-annealing',
      }
      worker.postMessage(abortReq)
    }
    if (!silent) {
      showToast('已取消退火寻优，保留当前极点法结果', 'info', 2200)
    }
  }

  // On-demand High-Res PNG Snapshot registration & trigger (zero preserveDrawingBuffer overhead!)
  function registerScreenshotCapture(fn: (() => string | null) | null): void {
    screenshotCaptureFn = fn
  }

  function exportSnapshotPng(): void {
    const dataUrl = screenshotCaptureFn?.()
    if (!dataUrl) {
      showToast('3D 视口尚未就绪，暂无法导出截图', 'error', 2400)
      return
    }
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = 'pack-sandbox-snapshot.png'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    showToast('已导出高清 3D 截图：pack-sandbox-snapshot.png', 'success', 2400)
  }

  // Playback loop helpers
  function stopPlayback(): void {
    isPlaying.value = false
    if (playbackTimer !== null) {
      window.clearInterval(playbackTimer)
      playbackTimer = null
    }
  }

  function startPlaybackTimer(): void {
    if (playbackTimer !== null) window.clearInterval(playbackTimer)
    const intervalMs = Math.max(85, Math.round(380 / playbackSpeed.value))
    playbackTimer = window.setInterval(() => {
      if (currentStep.value >= maxSteps.value) {
        stopPlayback()
        return
      }
      currentStep.value += 1
    }, intervalMs)
  }

  function togglePlay(): void {
    if (isPlaying.value) {
      stopPlayback()
    } else {
      if (currentStep.value >= maxSteps.value) {
        currentStep.value = 0
      }
      isPlaying.value = true
      startPlaybackTimer()
    }
  }

  function setCurrentStep(step: number): void {
    stopPlayback()
    currentStep.value = Math.max(0, Math.min(maxSteps.value, Math.round(step)))
  }

  function stepForward(): void {
    setCurrentStep(currentStep.value + 1)
  }

  function stepBackward(): void {
    setCurrentStep(currentStep.value - 1)
  }

  function setPlaybackSpeed(speed: PlaybackSpeed): void {
    playbackSpeed.value = speed
    if (isPlaying.value) startPlaybackTimer()
  }

  // Selection & 3D cross-highlighting
  function selectItem(itemId: string | null): void {
    highlightedSkuId.value = null
    if (itemId !== null && selectedItemId.value === itemId) {
      selectedItemId.value = null
      return
    }
    selectedItemId.value = itemId
  }

  /**
   * Locates a placement in 3D without rewinding playback if it is already visible
   * (preserving full-load ghost context); advances currentStep only if the item is not yet visible.
   */
  function inspectPlacement(placement: Placement): void {
    stopPlayback()
    highlightedSkuId.value = null
    if (placement.stepOrder > currentStep.value) {
      currentStep.value = placement.stepOrder
    }
    selectedItemId.value =
      selectedItemId.value === placement.itemId ? null : placement.itemId
  }

  function focusPlacement(placement: Placement): void {
    stopPlayback()
    highlightedSkuId.value = null
    currentStep.value = placement.stepOrder
    selectedItemId.value = placement.itemId
  }

  function highlightSkuIn3D(skuId: string | null, toggle = false): void {
    selectedItemId.value = null
    if (!skuId || (toggle && highlightedSkuId.value === skuId)) {
      highlightedSkuId.value = null
      return
    }
    stopPlayback()
    currentStep.value = maxSteps.value
    highlightedSkuId.value = skuId
    const count = currentResult.value.placements.filter(
      (p) => p.skuId === skuId
    ).length
    if (count === 0) {
      showToast('该 SKU 当前暂无已装件（全部未装入）', 'info', 2400)
    }
  }

  function openRightTab(tab: RightPanelTab): void {
    activeRightTab.value = tab
    if (rightCollapsed.value) {
      rightCollapsed.value = false
    }
  }

  function registerCameraTrigger(
    fn: ((preset: 'iso' | 'top' | 'side' | 'door') => void) | null
  ): void {
    cameraPresetTriggerFn = fn
  }

  function triggerCameraPreset(preset: 'iso' | 'top' | 'side' | 'door'): void {
    activeCameraPreset.value = preset
    cameraPresetTriggerFn?.(preset)
  }

  function clearSelectionsOrModal(): void {
    if (isAlgoModalOpen.value) {
      isAlgoModalOpen.value = false
      return
    }
    if (isSkuModalOpen.value) {
      closeSkuModal()
      return
    }
    selectedItemId.value = null
    highlightedSkuId.value = null
  }

  // SKU Editor Modal actions
  function openAddSkuModal(): void {
    editingSkuId.value = null
    isSkuModalOpen.value = true
  }

  function openEditSkuModal(skuId: string): void {
    editingSkuId.value = skuId
    isSkuModalOpen.value = true
  }

  function closeSkuModal(): void {
    isSkuModalOpen.value = false
    editingSkuId.value = null
  }

  function upsertSku(sku: CargoSku): void {
    activePresetId.value = 'custom'
    const normalized: CargoSku = {
      ...sku,
      lengthMm: Math.max(10, Math.round(sku.lengthMm)),
      widthMm: Math.max(10, Math.round(sku.widthMm)),
      heightMm: Math.max(10, Math.round(sku.heightMm)),
      weightKg: Math.max(0.1, Math.round(sku.weightKg * 10) / 10),
      quantity: Math.max(0, Math.min(200, Math.round(sku.quantity))),
      maxTopLoadKg: sku.fragile
        ? 0
        : Math.max(0, Math.round(sku.maxTopLoadKg * 10) / 10),
    }

    const idx = skus.value.findIndex((s) => s.skuId === normalized.skuId)
    if (idx >= 0) {
      const copy = [...skus.value]
      copy[idx] = normalized
      skus.value = copy
      showToast(`已更新 SKU「${normalized.name}」并触发重算`, 'success', 2200)
    } else {
      skus.value = [...skus.value, normalized]
      showToast(
        `已新增 SKU「${normalized.name}」×${normalized.quantity}`,
        'success',
        2200
      )
    }

    closeSkuModal()
    solveBothInWorker()
  }

  function deleteSku(skuId: string): void {
    const target = skus.value.find((s) => s.skuId === skuId)
    activePresetId.value = 'custom'
    skus.value = skus.value.filter((s) => s.skuId !== skuId)
    if (highlightedSkuId.value === skuId) highlightedSkuId.value = null
    if (target) {
      showToast(`已删除 SKU「${target.name}」`, 'info', 2000)
    }
    solveBothInWorker()
  }

  function updateContainerSpec(patch: Partial<ContainerSpec>): void {
    container.value = {
      ...container.value,
      ...patch,
      id: patch.id ?? 'custom',
      name: patch.name ?? '自定义货厢规格',
      lengthMm: Math.max(
        500,
        Math.round(patch.lengthMm ?? container.value.lengthMm)
      ),
      widthMm: Math.max(
        500,
        Math.round(patch.widthMm ?? container.value.widthMm)
      ),
      heightMm: Math.max(
        500,
        Math.round(patch.heightMm ?? container.value.heightMm)
      ),
      maxWeightKg: Math.max(
        100,
        Math.round(patch.maxWeightKg ?? container.value.maxWeightKg)
      ),
    }
    solveBothInWorker()
  }

  // Domain mutation actions
  function selectPreset(preset: PresetScenario): void {
    activePresetId.value = preset.id
    seed.value = preset.seed
    container.value = { ...preset.container }
    skus.value = preset.skus.map((s) => ({ ...s }))
    constraints.value = {
      ...DEFAULT_CONSTRAINTS,
      ...(preset.constraints ?? {}),
    }
    highlightedSkuId.value = null
    selectedItemId.value = null
    annealingResult.value = null
    annealingStale.value = false
    if (activeAlgorithm.value === 'ep-annealing') {
      activeAlgorithm.value = 'extreme-point'
    }
    solveBothInWorker()
  }

  function setAlgorithm(alg: SolverAlgoKey): void {
    if (alg === 'ep-annealing') {
      if (annealingResult.value && !annealingStale.value) {
        activeAlgorithm.value = 'ep-annealing'
        stopPlayback()
        currentStep.value = annealingResult.value.placements.length
        selectedItemId.value = null
        hoveredItemId.value = null
        highlightedSkuId.value = null
      } else {
        startAnnealing()
      }
      return
    }

    if (activeAlgorithm.value === alg) return
    activeAlgorithm.value = alg
    stopPlayback()
    currentStep.value = currentResult.value.placements.length
    selectedItemId.value = null
    hoveredItemId.value = null
    highlightedSkuId.value = null
  }

  function updateConstraints(patch: Partial<PackingConstraints>): void {
    constraints.value = { ...constraints.value, ...patch }
    solveBothInWorker()
  }

  function updateSkuQuantity(skuId: string, delta: number): void {
    activePresetId.value = 'custom'
    skus.value = skus.value.map((s) =>
      s.skuId === skuId
        ? { ...s, quantity: Math.max(0, Math.min(200, s.quantity + delta)) }
        : s
    )
    solveBothInWorker()
  }

  function toggleSkuFlag(skuId: string, flag: 'keepUp' | 'fragile'): void {
    activePresetId.value = 'custom'
    skus.value = skus.value.map((s) => {
      if (s.skuId !== skuId) return s
      if (flag === 'keepUp') return { ...s, keepUp: !s.keepUp }
      const nextFragile = !s.fragile
      return {
        ...s,
        fragile: nextFragile,
        maxTopLoadKg: nextFragile
          ? 0
          : Math.max(120, Math.round(s.weightKg * 2.5)),
      }
    })
    solveBothInWorker()
  }

  function randomizeBySeed(customSeed?: number): void {
    const nextSeed =
      customSeed !== undefined
        ? Math.max(1, Math.floor(Math.abs(customSeed)))
        : (((seed.value * 1664525 + 1013904223) >>> 0) % 999999) || 202699
    seed.value = nextSeed
    activePresetId.value = 'custom'
    skus.value = generateSeededSkus(nextSeed, container.value)
    solveBothInWorker()
  }

  function importOrderPayload(data: ImportedOrderData): void {
    activePresetId.value = 'custom'
    if (data.container) {
      container.value = { ...data.container }
    }
    if (data.constraints) {
      constraints.value = { ...constraints.value, ...data.constraints }
    }
    skus.value = data.skus.map((s) => ({ ...s }))
    highlightedSkuId.value = null
    selectedItemId.value = null
    annealingResult.value = null
    annealingStale.value = false
    if (
      data.activeAlgorithm === 'extreme-point' ||
      data.activeAlgorithm === 'layer-baseline'
    ) {
      activeAlgorithm.value = data.activeAlgorithm
    } else {
      activeAlgorithm.value = 'extreme-point'
    }
    solveBothInWorker()
    const totalCount = data.skus.reduce((s, k) => s + k.quantity, 0)
    showToast(
      `导入成功：已载入 ${data.skus.length} 类 SKU（共 ${totalCount} 件）并完成重算`,
      'success'
    )
  }

  function dispose(): void {
    stopPlayback()
    clearToast()
    if (worker) {
      worker.terminate()
      worker = null
    }
  }

  return {
    // State
    activePresetId,
    container,
    skus,
    seed,
    constraints,
    activeAlgorithm,
    extremePointResult,
    layerBaselineResult,
    annealingResult,
    annealingStale,
    isSolving,
    isAnnealing,
    annealingProgress,
    solveVersion,
    currentStep,
    isPlaying,
    playbackSpeed,
    showCog,
    xrayMode,
    hoveredItemId,
    selectedItemId,
    highlightedSkuId,
    isSkuModalOpen,
    editingSkuId,
    isAlgoModalOpen,
    leftCollapsed,
    rightCollapsed,
    activeRightTab,
    activeCameraPreset,
    toast,
    // Getters
    validAnnealingResult,
    currentResult,
    otherResult,
    maxSteps,
    visiblePlacements,
    activeStepPlacement,
    editingSku,
    selectedPlacement,
    highlightedSkuSummary,
    liveCoG,
    liveKpis,
    comparisonDelta,
    // Actions
    showToast,
    clearToast,
    solveBothInWorker,
    startAnnealing,
    cancelAnnealing,
    registerScreenshotCapture,
    exportSnapshotPng,
    registerCameraTrigger,
    triggerCameraPreset,
    openRightTab,
    selectPreset,
    setAlgorithm,
    updateConstraints,
    updateContainerSpec,
    updateSkuQuantity,
    toggleSkuFlag,
    upsertSku,
    deleteSku,
    randomizeBySeed,
    importOrderPayload,
    setCurrentStep,
    stepForward,
    stepBackward,
    togglePlay,
    stopPlayback,
    setPlaybackSpeed,
    selectItem,
    inspectPlacement,
    focusPlacement,
    highlightSkuIn3D,
    clearSelectionsOrModal,
    openAddSkuModal,
    openEditSkuModal,
    closeSkuModal,
    dispose,
  }
})
