<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Monitor } from 'lucide-vue-next'
import type {
  AlgorithmMode,
  CargoSku,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
  PresetScenario,
} from './types/packing'
import {
  DEFAULT_CONSTRAINTS,
  PRESET_SCENARIOS,
  generateSeededSkus,
} from './presets'
import { solveDualComparison } from './engine/solver'
import { PackingWorkerClient } from './engine/workerClient'
import TopBar from './components/TopBar.vue'
import LeftControlPanel from './components/LeftControlPanel.vue'
import ViewportStage from './components/ViewportStage.vue'
import RightAnalysisPanel from './components/RightAnalysisPanel.vue'
import { exportBomCsv, exportBomJson } from './utils/export'

const INITIAL_PRESET = PRESET_SCENARIOS[0]

const viewportRef = ref<InstanceType<typeof ViewportStage> | null>(null)
const workerClient = new PackingWorkerClient()

// Core State — First frame solves Preset 1 synchronously so initial paint has ZERO empty flash or modal!
const activePresetId = ref<string>(INITIAL_PRESET.id)
const seed = ref<number>(INITIAL_PRESET.seed)
const container = ref<ContainerSpec>({ ...INITIAL_PRESET.container })
const skus = ref<CargoSku[]>(INITIAL_PRESET.skus.map((s) => ({ ...s })))
const constraints = ref<PackingConstraints>({
  ...DEFAULT_CONSTRAINTS,
  ...(INITIAL_PRESET.constraints ?? {}),
})
const algorithmMode = ref<AlgorithmMode>('extreme-point')

const initialDual = solveDualComparison(
  skus.value,
  container.value,
  constraints.value
)
const extremePointResult = ref<PackingResult>(initialDual.extremePoint)
const layerBaselineResult = ref<PackingResult>(initialDual.layerBaseline)
const isSolving = ref(false)

// Collapsible 3-Pane Layout State
const leftCollapsed = ref(false)
const rightCollapsed = ref(false)
const viewportWidth = ref(
  typeof window !== 'undefined' ? window.innerWidth : 1440
)
const dismissNarrowHint = ref(false)

// Playback & Selection State
const visibleStep = ref<number>(initialDual.extremePoint.placements.length)
const isPlaying = ref(false)
const playbackSpeed = ref(1)
const selectedItemId = ref<string | null>(null)
const toastText = ref<string | null>(null)

let playTimer: number | null = null
let toastTimer: number | null = null

const primaryResult = computed<PackingResult>(() =>
  algorithmMode.value === 'layer-baseline'
    ? layerBaselineResult.value
    : extremePointResult.value
)

const maxPlayStep = computed(() =>
  algorithmMode.value === 'compare'
    ? Math.max(
        extremePointResult.value.placements.length,
        layerBaselineResult.value.placements.length
      )
    : primaryResult.value.placements.length
)

function showToast(msg: string) {
  toastText.value = msg
  if (toastTimer !== null) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastText.value = null
  }, 2400)
}

async function triggerWorkerSolve() {
  isSolving.value = true
  try {
    const dual = await workerClient.solveBoth(
      skus.value,
      container.value,
      constraints.value
    )
    if (!dual) return // Superseded by a newer solve request
    extremePointResult.value = dual.extremePoint
    layerBaselineResult.value = dual.layerBaseline
    stopPlayback()
    visibleStep.value = maxPlayStep.value
    selectedItemId.value = null
  } finally {
    isSolving.value = false
  }
}

function stopPlayback() {
  isPlaying.value = false
  if (playTimer !== null) {
    window.clearInterval(playTimer)
    playTimer = null
  }
}

function startPlaybackTimer() {
  if (playTimer !== null) window.clearInterval(playTimer)
  const intervalMs = Math.max(70, Math.round(380 / playbackSpeed.value))
  playTimer = window.setInterval(() => {
    if (visibleStep.value >= maxPlayStep.value) {
      stopPlayback()
      return
    }
    visibleStep.value += 1
  }, intervalMs)
}

function togglePlay() {
  if (isPlaying.value) {
    stopPlayback()
  } else {
    if (visibleStep.value >= maxPlayStep.value) {
      visibleStep.value = 0
    }
    isPlaying.value = true
    startPlaybackTimer()
  }
}

watch(playbackSpeed, () => {
  if (isPlaying.value) startPlaybackTimer()
})

watch(algorithmMode, () => {
  stopPlayback()
  visibleStep.value = maxPlayStep.value
  selectedItemId.value = null
})

function handleSelectPreset(preset: PresetScenario) {
  activePresetId.value = preset.id
  seed.value = preset.seed
  container.value = { ...preset.container }
  skus.value = preset.skus.map((s) => ({ ...s }))
  constraints.value = {
    ...DEFAULT_CONSTRAINTS,
    ...(preset.constraints ?? {}),
  }
  triggerWorkerSolve()
  showToast(`已切换预置工况：${preset.name}`)
}

function handleReset() {
  const target =
    PRESET_SCENARIOS.find((p) => p.id === activePresetId.value) ??
    PRESET_SCENARIOS[0]
  handleSelectPreset(target)
}

function handleContainerUpdate(spec: ContainerSpec) {
  container.value = { ...spec }
  triggerWorkerSolve()
}

function handleConstraintsUpdate(patch: Partial<PackingConstraints>) {
  constraints.value = { ...constraints.value, ...patch }
  triggerWorkerSolve()
}

function handleUpdateSku(skuId: string, patch: Partial<CargoSku>) {
  activePresetId.value = 'custom'
  skus.value = skus.value.map((s) =>
    s.skuId === skuId ? { ...s, ...patch } : s
  )
  triggerWorkerSolve()
}

function handleDeleteSku(skuId: string) {
  activePresetId.value = 'custom'
  skus.value = skus.value.filter((s) => s.skuId !== skuId)
  triggerWorkerSolve()
}

function handleAddSku(sku: CargoSku) {
  activePresetId.value = 'custom'
  skus.value = [...skus.value, sku]
  triggerWorkerSolve()
  showToast(`已添加 ${sku.name} ×${sku.quantity}`)
}

function handleGenerateSeeded(nextSeed: number) {
  const normalized = Math.max(1, Math.floor(Math.abs(nextSeed || 1)))
  seed.value = normalized
  activePresetId.value = 'custom'
  skus.value = generateSeededSkus(normalized, container.value)
  triggerWorkerSolve()
  showToast(`已按 Seed #${normalized} 确定性生成货单并完成 Worker 求解`)
}

function handleCapturePng() {
  const url = viewportRef.value?.capturePng()
  if (!url) return
  const a = document.createElement('a')
  a.href = url
  a.download = `pack-sandbox-${algorithmMode.value}-${Date.now()}.png`
  a.click()
  showToast('高清 3D 视口快照已保存 (PNG)')
}

function handleExportCsv() {
  exportBomCsv(primaryResult.value)
  showToast('已导出 BOM 装车清单 (CSV)')
}

function handleExportJson() {
  exportBomJson(primaryResult.value)
  showToast('已导出三维装箱方案 (JSON)')
}

function onKeyDown(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  if (e.code === 'Space') {
    e.preventDefault()
    togglePlay()
  } else if (e.code === 'ArrowRight') {
    stopPlayback()
    visibleStep.value = Math.min(maxPlayStep.value, visibleStep.value + 1)
  } else if (e.code === 'ArrowLeft') {
    stopPlayback()
    visibleStep.value = Math.max(0, visibleStep.value - 1)
  } else if (e.code === 'Escape') {
    selectedItemId.value = null
  }
}

function onWindowResize() {
  viewportWidth.value = window.innerWidth
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('resize', onWindowResize)
})

onBeforeUnmount(() => {
  stopPlayback()
  workerClient.dispose()
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('resize', onWindowResize)
})
</script>

<template>
  <div class="h-screen w-screen flex flex-col bg-[#090d16] text-slate-100 overflow-hidden">
    <!-- Narrow Viewport (<1024px) Concise Widescreen Advisory Notice (Spec Section 1) -->
    <div
      v-if="viewportWidth < 1024 && !dismissNarrowHint"
      class="bg-amber-950/90 border-b border-amber-500/40 px-4 py-2 flex items-center justify-between gap-3 text-xs text-amber-200 z-50 shrink-0"
    >
      <div class="flex items-center gap-2">
        <Monitor class="w-4 h-4 text-amber-400 shrink-0" />
        <span>
          当前视口宽度 ({{ viewportWidth }}px) 较窄，智途 3D 智能装箱沙盘面向
          <strong>1280px+ 桌面宽屏</strong> 深度优化，建议在宽屏桌面端获得最佳 3D 交互体验。
        </span>
      </div>
      <button
        type="button"
        @click="dismissNarrowHint = true"
        class="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 shrink-0 cursor-pointer"
      >
        继续浏览
      </button>
    </div>

    <!-- Top Command Bar (48px) -->
    <TopBar
      :active-preset-id="activePresetId"
      :algorithm-mode="algorithmMode"
      :is-solving="isSolving"
      @select-preset="handleSelectPreset"
      @update:algorithm-mode="algorithmMode = $event"
      @reset="handleReset"
      @export-csv="handleExportCsv"
      @export-json="handleExportJson"
      @capture-png="handleCapturePng"
    />

    <!-- Main 3-Pane Industrial Workbench (Center 3D Viewport > 55% at 1280px+) -->
    <div class="flex-1 flex min-h-0 overflow-hidden relative">
      <LeftControlPanel
        v-show="!leftCollapsed"
        :container="container"
        :constraints="constraints"
        :skus="skus"
        :seed="seed"
        @collapse="leftCollapsed = true"
        @update:container="handleContainerUpdate"
        @update:constraints="handleConstraintsUpdate"
        @update-sku="handleUpdateSku"
        @delete-sku="handleDeleteSku"
        @add-sku="handleAddSku"
        @generate-seeded="handleGenerateSeeded"
      />

      <ViewportStage
        ref="viewportRef"
        :container="container"
        :constraints="constraints"
        :algorithm-mode="algorithmMode"
        :primary-result="primaryResult"
        :extreme-point-result="extremePointResult"
        :layer-baseline-result="layerBaselineResult"
        :visible-step="visibleStep"
        :is-playing="isPlaying"
        :playback-speed="playbackSpeed"
        :selected-item-id="selectedItemId"
        :left-collapsed="leftCollapsed"
        :right-collapsed="rightCollapsed"
        @update:visible-step="
          (s) => {
            stopPlayback()
            visibleStep = s
          }
        "
        @toggle-play="togglePlay"
        @update:playback-speed="playbackSpeed = $event"
        @update:selected-item-id="selectedItemId = $event"
        @expand-left="leftCollapsed = false"
        @expand-right="rightCollapsed = false"
      />

      <RightAnalysisPanel
        v-show="!rightCollapsed"
        :container="container"
        :constraints="constraints"
        :primary-result="primaryResult"
        :extreme-point-result="extremePointResult"
        :layer-baseline-result="layerBaselineResult"
        :visible-step="visibleStep"
        @collapse="rightCollapsed = true"
      />

      <!-- Floating Non-Blocking Toast -->
      <div
        v-if="toastText"
        class="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full bg-slate-900/95 border border-cyan-500/45 text-cyan-200 text-xs shadow-2xl"
      >
        {{ toastText }}
      </div>
    </div>
  </div>
</template>
