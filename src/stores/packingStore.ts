import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import type {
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
import type {
  PackingWorkerRequest,
  PackingWorkerResponse,
} from '../engine/packing.worker'

export type SolverAlgoKey = 'extreme-point' | 'layer-baseline'
export type PlaybackSpeed = 1 | 2 | 4
export type ToastType = 'success' | 'error' | 'info'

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

  // Active viewed algorithm
  const activeAlgorithm = ref<SolverAlgoKey>('extreme-point')

  // Instant first-frame baseline solution (zero empty flash on initial paint)
  const initialDual = solveDualComparison(
    skus.value,
    container.value,
    constraints.value
  )
  const extremePointResult = shallowRef<PackingResult>(initialDual.extremePoint)
  const layerBaselineResult = shallowRef<PackingResult>(
    initialDual.layerBaseline
  )
  const isSolving = ref<boolean>(false)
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

  // SKU Editor Modal state
  const isSkuModalOpen = ref<boolean>(false)
  const editingSkuId = ref<string | null>(null)

  // Collapsible sidebars
  const leftCollapsed = ref<boolean>(false)
  const rightCollapsed = ref<boolean>(false)

  // Non-blocking dark Toast state
  const toast = ref<ToastMessage | null>(null)
  let toastTimer: number | null = null

  // Dedicated non-reactive Web Worker instance + monotonic requestId guard
  let worker: Worker | null = null
  let latestRequestId = 0
  let playbackTimer: number | null = null

  function showToast(text: string, type: ToastType = 'info', durationMs = 3200): void {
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
        if (res.requestId < latestRequestId) return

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
      }
    }
    return worker
  }

  // Computed active / comparison results
  const currentResult = computed<PackingResult>(() =>
    activeAlgorithm.value === 'extreme-point'
      ? extremePointResult.value
      : layerBaselineResult.value
  )

  const otherResult = computed<PackingResult>(() =>
    activeAlgorithm.value === 'extreme-point'
      ? layerBaselineResult.value
      : extremePointResult.value
  )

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
      otherLabel: activeAlgorithm.value === 'extreme-point' ? '层砌' : '极点',
      loadRateDiffPct:
        Math.round((cur.loadRate - oth.loadRate) * 1000) / 10,
      volumeUtilDiffPct:
        Math.round((cur.volumeUtilization - oth.volumeUtilization) * 1000) / 10,
      itemsDiff: cur.loadedItems - oth.loadedItems,
    }
  })

  // Worker solve dispatch with monotonic requestId protection
  function solveBothInWorker(): void {
    const requestId = ++latestRequestId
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
      if (requestId === latestRequestId) {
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
    selectedItemId.value = itemId
  }

  function focusPlacement(placement: Placement): void {
    stopPlayback()
    highlightedSkuId.value = null
    currentStep.value = placement.stepOrder
    selectedItemId.value = placement.itemId
  }

  function highlightSkuIn3D(skuId: string | null): void {
    selectedItemId.value = null
    if (!skuId) {
      highlightedSkuId.value = null
      return
    }
    stopPlayback()
    currentStep.value = maxSteps.value
    highlightedSkuId.value = skuId
    const count = currentResult.value.placements.filter(
      (p) => p.skuId === skuId
    ).length
    if (count > 0) {
      showToast(`已在 3D 视口高亮该 SKU 的 ${count} 件已装货箱`, 'info', 2400)
    } else {
      showToast('该 SKU 当前暂无已装件（全部未装入）', 'info', 2400)
    }
  }

  function clearSelectionsOrModal(): void {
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
      showToast(`已新增 SKU「${normalized.name}」×${normalized.quantity}`, 'success', 2200)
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
    solveBothInWorker()
  }

  function setAlgorithm(alg: SolverAlgoKey): void {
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
    if (data.activeAlgorithm) {
      activeAlgorithm.value = data.activeAlgorithm
    }
    skus.value = data.skus.map((s) => ({ ...s }))
    highlightedSkuId.value = null
    selectedItemId.value = null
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
    isSolving,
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
    leftCollapsed,
    rightCollapsed,
    toast,
    // Getters
    currentResult,
    otherResult,
    maxSteps,
    visiblePlacements,
    activeStepPlacement,
    editingSku,
    liveCoG,
    liveKpis,
    comparisonDelta,
    // Actions
    showToast,
    clearToast,
    solveBothInWorker,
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
    focusPlacement,
    highlightSkuIn3D,
    clearSelectionsOrModal,
    openAddSkuModal,
    openEditSkuModal,
    closeSkuModal,
    dispose,
  }
})
