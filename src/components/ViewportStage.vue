<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import {
  Box,
  Crosshair,
  Eye,
  FastForward,
  Grid3x3,
  PanelLeftOpen,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-vue-next'
import type {
  AlgorithmMode,
  CameraPreset,
  CoGReport,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
  ViewMode,
} from '../types/packing'
import { PackScene } from '../three/PackScene'
import type { HoverPayload } from '../three/PackScene'
import { computeCoGReport } from '../engine/geometry'
import { CATEGORY_LABELS } from '../presets'

const props = defineProps<{
  container: ContainerSpec
  constraints: PackingConstraints
  algorithmMode: AlgorithmMode
  primaryResult: PackingResult
  extremePointResult: PackingResult
  layerBaselineResult: PackingResult
  visibleStep: number
  isPlaying: boolean
  playbackSpeed: number
  selectedItemId: string | null
  leftCollapsed: boolean
  rightCollapsed: boolean
}>()

const emit = defineEmits<{
  (e: 'update:visibleStep', step: number): void
  (e: 'toggle-play'): void
  (e: 'update:playbackSpeed', speed: number): void
  (e: 'update:selectedItemId', id: string | null): void
  (e: 'expand-left'): void
  (e: 'expand-right'): void
}>()

const primaryMountRef = ref<HTMLElement | null>(null)
const secondaryMountRef = ref<HTMLElement | null>(null)

let primaryScene: PackScene | null = null
let secondaryScene: PackScene | null = null

const viewMode = ref<ViewMode>('xray')
const showCoG = ref(true)
const hoveredInfo = ref<HoverPayload | null>(null)

const isCompareMode = computed(() => props.algorithmMode === 'compare')

const maxStep = computed(() =>
  isCompareMode.value
    ? Math.max(
        props.extremePointResult.placements.length,
        props.layerBaselineResult.placements.length
      )
    : props.primaryResult.placements.length
)

const activeStepItem = computed(() => {
  const list = props.primaryResult.placements
  if (props.visibleStep <= 0 || list.length === 0) return null
  return list[Math.min(props.visibleStep, list.length) - 1] ?? null
})

// Dynamic step-aware CoG & KPIs
const livePrimaryCoG = computed<CoGReport>(() => {
  const list = props.primaryResult.placements
  if (props.visibleStep >= list.length) return props.primaryResult.metrics.cog
  return computeCoGReport(
    list.slice(0, props.visibleStep),
    props.container,
    props.constraints
  )
})

const liveSecondaryCoG = computed<CoGReport>(() => {
  const list = props.layerBaselineResult.placements
  if (props.visibleStep >= list.length)
    return props.layerBaselineResult.metrics.cog
  return computeCoGReport(
    list.slice(0, props.visibleStep),
    props.container,
    props.constraints
  )
})

const liveStepKpis = computed(() => {
  const list = props.primaryResult.placements.slice(0, props.visibleStep)
  const totalItems = props.primaryResult.metrics.totalItems
  const containerVol =
    props.container.lengthMm *
    props.container.widthMm *
    props.container.heightMm
  let vol = 0
  let weight = 0
  for (const p of list) {
    vol += p.dx * p.dy * p.dz
    weight += p.weightKg
  }
  return {
    loaded: list.length,
    total: totalItems,
    loadRatePct: totalItems > 0 ? (list.length / totalItems) * 100 : 100,
    volUtilPct: containerVol > 0 ? (vol / containerVol) * 100 : 0,
    weightKg: Math.round(weight * 10) / 10,
    weightUtilPct:
      props.container.maxWeightKg > 0
        ? (weight / props.container.maxWeightKg) * 100
        : 0,
  }
})

// Comparison delta (Extreme Point minus Layer Baseline)
const compareDelta = computed(() => {
  const ep = props.extremePointResult.metrics
  const ly = props.layerBaselineResult.metrics
  return {
    itemsDiff: ep.loadedItems - ly.loadedItems,
    volDiffPct: Math.round((ep.volumeUtilization - ly.volumeUtilization) * 1000) / 10,
    loadDiffPct: Math.round((ep.loadRate - ly.loadRate) * 1000) / 10,
  }
})

function mountPrimaryScene() {
  if (!primaryMountRef.value) return
  primaryScene = new PackScene(primaryMountRef.value, {
    onHover: (payload) => {
      hoveredInfo.value = payload
    },
    onSelect: (id) => {
      emit('update:selectedItemId', id)
    },
  })
  syncPrimaryScene(true)
}

function mountSecondaryScene() {
  if (!secondaryMountRef.value || secondaryScene) return
  secondaryScene = new PackScene(secondaryMountRef.value, {
    onHover: (payload) => {
      if (!payload) {
        hoveredInfo.value = null
        return
      }
      const primaryW = primaryMountRef.value?.clientWidth ?? 0
      hoveredInfo.value = {
        placement: payload.placement,
        x: payload.x + primaryW,
        y: payload.y,
      }
    },
    onSelect: (id) => {
      emit('update:selectedItemId', id)
    },
  })
  syncSecondaryScene(true)
}

function disposeSecondaryScene() {
  if (secondaryScene) {
    secondaryScene.dispose()
    secondaryScene = null
  }
}

function syncPrimaryScene(rebuildBoxes: boolean) {
  if (!primaryScene) return
  primaryScene.setContainer(props.container)
  primaryScene.setViewMode(viewMode.value)
  if (rebuildBoxes) {
    primaryScene.setPlacements(
      props.primaryResult.placements,
      props.visibleStep
    )
  } else {
    primaryScene.setVisibleStep(props.visibleStep, props.playbackSpeed)
  }
  primaryScene.setSelectedItem(props.selectedItemId)
  primaryScene.updateCoG(livePrimaryCoG.value, props.constraints, showCoG.value)
}

function syncSecondaryScene(rebuildBoxes: boolean) {
  if (!secondaryScene) return
  secondaryScene.setContainer(props.container)
  secondaryScene.setViewMode(viewMode.value)
  if (rebuildBoxes) {
    secondaryScene.setPlacements(
      props.layerBaselineResult.placements,
      props.visibleStep
    )
  } else {
    secondaryScene.setVisibleStep(props.visibleStep, props.playbackSpeed)
  }
  secondaryScene.setSelectedItem(props.selectedItemId)
  secondaryScene.updateCoG(
    liveSecondaryCoG.value,
    props.constraints,
    showCoG.value
  )
}

onMounted(() => {
  mountPrimaryScene()
  if (isCompareMode.value) {
    mountSecondaryScene()
  }
})

onBeforeUnmount(() => {
  primaryScene?.dispose()
  primaryScene = null
  disposeSecondaryScene()
})

watch(
  () => [props.container, props.primaryResult, props.layerBaselineResult],
  () => {
    syncPrimaryScene(true)
    if (isCompareMode.value) syncSecondaryScene(true)
  },
  { deep: false }
)

watch(
  () => isCompareMode.value,
  async (compare) => {
    await nextTick()
    if (compare) {
      mountSecondaryScene()
    } else {
      disposeSecondaryScene()
    }
    syncPrimaryScene(true)
  }
)

watch(
  () => props.visibleStep,
  () => {
    syncPrimaryScene(false)
    if (isCompareMode.value) syncSecondaryScene(false)
  }
)

watch(
  () => [viewMode.value, showCoG.value, props.selectedItemId, props.constraints],
  () => {
    syncPrimaryScene(false)
    if (isCompareMode.value) syncSecondaryScene(false)
  },
  { deep: true }
)

function setCamera(preset: CameraPreset) {
  primaryScene?.setCameraPreset(preset, false)
  secondaryScene?.setCameraPreset(preset, false)
}

function capturePng(): string | null {
  return primaryScene?.capturePng() ?? null
}

defineExpose({ setCamera, capturePng })

const SPEEDS = [0.5, 1, 2, 4]
const CAMERAS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'iso', label: '等轴测' },
  { id: 'top', label: '俯视' },
  { id: 'side', label: '侧视' },
  { id: 'door', label: '车门正视' },
]
</script>

<template>
  <main class="relative flex-1 min-w-0 h-full bg-[#090d16] overflow-hidden select-none">
    <!-- Left / Right Panel Unfold Handles when Collapsed -->
    <button
      v-if="leftCollapsed"
      type="button"
      @click="emit('expand-left')"
      title="展开左侧控制栏"
      class="absolute left-2 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-md bg-slate-900/90 hover:bg-slate-800 text-cyan-300 border border-slate-700/80 shadow-lg cursor-pointer"
    >
      <PanelLeftOpen class="w-4 h-4" />
    </button>
    <button
      v-if="rightCollapsed"
      type="button"
      @click="emit('expand-right')"
      title="展开右侧分析诊断栏"
      class="absolute right-2 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-md bg-slate-900/90 hover:bg-slate-800 text-cyan-300 border border-slate-700/80 shadow-lg cursor-pointer"
    >
      <PanelRightOpen class="w-4 h-4" />
    </button>

    <!-- 3D WebGL Viewport Container (Single or True Dual Split-Screen Comparison) -->
    <div class="w-full h-full flex">
      <div class="relative flex-1 min-w-0 h-full">
        <div ref="primaryMountRef" class="w-full h-full" />
        <div
          v-if="isCompareMode"
          class="absolute bottom-[98px] left-3 z-10 px-2.5 py-1 rounded-md bg-cyan-950/90 border border-cyan-500/50 text-[11px] font-semibold text-cyan-200 pointer-events-none backdrop-blur-sm shadow-lg"
        >
          极点法 (Extreme Point) ·
          <span class="font-mono text-cyan-300">
            {{ (extremePointResult.metrics.volumeUtilization * 100).toFixed(1) }}% ·
            {{ extremePointResult.metrics.loadedItems }}/{{ extremePointResult.metrics.totalItems }}件
          </span>
        </div>
      </div>

      <div
        v-if="isCompareMode"
        class="relative flex-1 min-w-0 h-full border-l border-slate-700/90"
      >
        <div ref="secondaryMountRef" class="w-full h-full" />
        <div
          class="absolute bottom-[98px] left-3 z-10 px-2.5 py-1 rounded-md bg-amber-950/90 border border-amber-500/50 text-[11px] font-semibold text-amber-200 pointer-events-none backdrop-blur-sm shadow-lg"
        >
          层砌基线 (Layer Baseline) ·
          <span class="font-mono text-amber-300">
            {{ (layerBaselineResult.metrics.volumeUtilization * 100).toFixed(1) }}% ·
            {{ layerBaselineResult.metrics.loadedItems }}/{{ layerBaselineResult.metrics.totalItems }}件
          </span>
        </div>
      </div>
    </div>

    <!-- TOP FLOATING COMPACT TELEMETRY BAR (Section 6) -->
    <div
      class="absolute top-2.5 inset-x-3 z-10 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none"
    >
      <!-- Core 4 Real-Time Metrics Strip -->
      <div
        class="flex items-center gap-3 bg-slate-950/88 backdrop-blur-md border border-slate-700/75 rounded-lg px-3 py-1.5 shadow-xl pointer-events-auto text-[11px]"
      >
        <div class="flex items-baseline gap-1.5 whitespace-nowrap">
          <span class="text-slate-400">装车率</span>
          <span class="font-mono font-bold text-slate-100">
            {{ liveStepKpis.loadRatePct.toFixed(1) }}%
          </span>
          <span class="font-mono text-[10px] text-slate-500">
            ({{ liveStepKpis.loaded }}/{{ liveStepKpis.total }})
          </span>
        </div>
        <div class="w-px h-3.5 bg-slate-800" />
        <div class="flex items-baseline gap-1.5 whitespace-nowrap">
          <span class="text-slate-400">空间利用率</span>
          <span class="font-mono font-bold text-cyan-300">
            {{ liveStepKpis.volUtilPct.toFixed(1) }}%
          </span>
        </div>
        <div class="w-px h-3.5 bg-slate-800" />
        <div class="flex items-baseline gap-1.5 whitespace-nowrap">
          <span class="text-slate-400">载重比</span>
          <span class="font-mono font-bold text-slate-100">
            {{ liveStepKpis.weightUtilPct.toFixed(1) }}%
          </span>
          <span class="font-mono text-[10px] text-slate-500 hidden xl:inline">
            ({{ liveStepKpis.weightKg }}kg)
          </span>
        </div>
        <div class="w-px h-3.5 bg-slate-800" />
        <div class="flex items-center gap-1.5 whitespace-nowrap">
          <span class="text-slate-400">重心</span>
          <span
            :class="[
              'inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold border',
              livePrimaryCoG.isBalanced
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-rose-500/15 text-rose-300 border-rose-500/40',
            ]"
          >
            <i
              :class="[
                'w-1.5 h-1.5 rounded-full',
                livePrimaryCoG.isBalanced ? 'bg-emerald-400' : 'bg-rose-400',
              ]"
            />
            {{ livePrimaryCoG.isBalanced ? '安全区合规' : '重心偏载告警' }}
          </span>
        </div>

        <!-- Comparison Delta Badge (auto-shown in Compare Mode) -->
        <template v-if="isCompareMode">
          <div class="w-px h-3.5 bg-slate-800" />
          <span
            class="font-mono text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 whitespace-nowrap"
          >
            极点 vs 层砌:
            {{ compareDelta.volDiffPct >= 0 ? '+' : '' }}{{ compareDelta.volDiffPct }}% 空间 ·
            {{ compareDelta.itemsDiff >= 0 ? '+' : '' }}{{ compareDelta.itemsDiff }} 件
          </span>
        </template>
      </div>

      <!-- View Mode & CoG Overlay Switcher -->
      <div
        class="flex items-center gap-1 bg-slate-950/88 backdrop-blur-md border border-slate-700/75 rounded-lg p-0.5 shadow-xl pointer-events-auto"
      >
        <button
          type="button"
          @click="viewMode = 'xray'"
          :class="[
            'flex items-center gap-1 px-2 py-1 text-[11px] rounded transition-colors cursor-pointer',
            viewMode === 'xray'
              ? 'bg-cyan-500/20 text-cyan-300'
              : 'text-slate-400 hover:text-slate-200',
          ]"
        >
          <Eye class="w-3 h-3" />
          <span>透视</span>
        </button>
        <button
          type="button"
          @click="viewMode = 'solid'"
          :class="[
            'flex items-center gap-1 px-2 py-1 text-[11px] rounded transition-colors cursor-pointer',
            viewMode === 'solid'
              ? 'bg-cyan-500/20 text-cyan-300'
              : 'text-slate-400 hover:text-slate-200',
          ]"
        >
          <Box class="w-3 h-3" />
          <span>实体</span>
        </button>
        <button
          type="button"
          @click="viewMode = 'wireframe'"
          :class="[
            'flex items-center gap-1 px-2 py-1 text-[11px] rounded transition-colors cursor-pointer',
            viewMode === 'wireframe'
              ? 'bg-cyan-500/20 text-cyan-300'
              : 'text-slate-400 hover:text-slate-200',
          ]"
        >
          <Grid3x3 class="w-3 h-3" />
          <span>线框</span>
        </button>
        <div class="w-px h-3.5 bg-slate-800 mx-0.5" />
        <button
          type="button"
          @click="showCoG = !showCoG"
          title="显示/隐藏三维重心球与安全区矩形"
          :class="[
            'flex items-center gap-1 px-2 py-1 text-[11px] rounded transition-colors cursor-pointer',
            showCoG
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'text-slate-400 hover:text-slate-200',
          ]"
        >
          <Crosshair class="w-3 h-3" />
          <span>重心</span>
        </button>
      </div>
    </div>

    <!-- RAYCASTER HOVER HUD TOOLTIP (Section 5) -->
    <div
      v-if="hoveredInfo"
      class="pointer-events-none absolute z-30 w-60 bg-slate-950/94 backdrop-blur-md border border-cyan-500/50 rounded-lg p-2.5 shadow-2xl text-xs"
      :style="{
        left: `${Math.min(hoveredInfo.x + 16, 520)}px`,
        top: `${Math.max(58, Math.min(hoveredInfo.y - 10, 560))}px`,
      }"
    >
      <div class="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-800">
        <div class="flex items-center gap-1.5 min-w-0">
          <span
            class="w-2.5 h-2.5 rounded-sm shrink-0"
            :style="{ backgroundColor: hoveredInfo.placement.color }"
          />
          <span class="font-semibold text-slate-100 truncate">
            {{ hoveredInfo.placement.name }}
          </span>
        </div>
        <span class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 shrink-0">
          #{{ hoveredInfo.placement.stepOrder }}
        </span>
      </div>
      <div class="grid grid-cols-2 gap-y-1 text-[11px] font-mono">
        <span class="text-slate-400">SKU / 品类</span>
        <span class="text-right text-slate-200">
          {{ hoveredInfo.placement.skuId }} · {{ CATEGORY_LABELS[hoveredInfo.placement.category] }}
        </span>
        <span class="text-slate-400">摆放尺寸</span>
        <span class="text-right text-slate-200">
          {{ hoveredInfo.placement.dx }}×{{ hoveredInfo.placement.dz }}×{{ hoveredInfo.placement.dy }}mm
        </span>
        <span class="text-slate-400">内角坐标</span>
        <span class="text-right text-cyan-300">
          ({{ hoveredInfo.placement.x }}, {{ hoveredInfo.placement.y }}, {{ hoveredInfo.placement.z }})
        </span>
        <span class="text-slate-400">单件重量</span>
        <span class="text-right text-slate-200">
          {{ hoveredInfo.placement.weightKg }} kg
        </span>
        <span class="text-slate-400">底面支撑比</span>
        <span class="text-right text-emerald-300">
          {{ Math.round(hoveredInfo.placement.supportRatio * 100) }}%
        </span>
      </div>
      <div
        v-if="hoveredInfo.placement.fragile"
        class="mt-1.5 text-[10px] text-rose-300 bg-rose-500/15 border border-rose-500/35 rounded px-1.5 py-0.5 text-center"
      >
        易碎件 · 顶面禁止直接承压
      </div>
    </div>

    <!-- BOTTOM FLOATING PLAYBACK CONSOLE + 4-VIEW CAMERA SWITCHER (Section 5 & 6) -->
    <div
      class="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(95%,780px)] bg-slate-950/92 backdrop-blur-xl border border-slate-700/80 rounded-xl px-3.5 py-2 shadow-2xl shadow-black/60"
    >
      <!-- Row 1: Current Step Info + 4 Quick Engineering Camera Presets -->
      <div class="flex items-center justify-between gap-2 mb-2 text-[11px]">
        <div class="flex items-center gap-1.5 flex-1 min-w-0 overflow-hidden">
          <span
            class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0"
          >
            装车回放
          </span>
          <template v-if="activeStepItem">
            <span
              class="w-2 h-2 rounded-sm shrink-0"
              :style="{ backgroundColor: activeStepItem.color }"
            />
            <span class="font-semibold text-slate-100 truncate">
              {{ activeStepItem.name }}
            </span>
            <span class="font-mono text-slate-400 hidden xl:inline shrink-0">
              ({{ activeStepItem.x }}, {{ activeStepItem.y }}, {{ activeStepItem.z }})mm
            </span>
            <span class="font-mono text-[10px] text-slate-400 shrink-0">
              · {{ activeStepItem.weightKg }}kg
            </span>
          </template>
          <span v-else class="text-slate-400 truncate">
            空箱待装（按空格键演示从车门沿 X 轴滑入落位）
          </span>
        </div>

        <!-- 4 Quick Engineering Views -->
        <div class="flex items-center gap-0.5 bg-slate-900 border border-slate-800 rounded-md p-0.5 shrink-0">
          <button
            v-for="cam in CAMERAS"
            :key="cam.id"
            type="button"
            @click="setCamera(cam.id)"
            class="px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:text-cyan-300 hover:bg-slate-800 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            {{ cam.label }}
          </button>
        </div>
      </div>

      <!-- Row 2: Transport Buttons + Step Scrubber + Speed + Counter -->
      <div class="flex items-center gap-2">
        <div class="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            @click="emit('update:visibleStep', 0)"
            title="回到空箱 (0)"
            class="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            @click="emit('update:visibleStep', Math.max(0, visibleStep - 1))"
            :disabled="visibleStep <= 0"
            title="上一步 (←)"
            class="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
          >
            <SkipBack class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            @click="emit('toggle-play')"
            :title="isPlaying ? '暂停 (Space)' : '播放逐件装车 (Space)'"
            class="w-7 h-7 rounded-md flex items-center justify-center bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold shadow cursor-pointer"
          >
            <Pause v-if="isPlaying" class="w-3.5 h-3.5 fill-current" />
            <Play v-else class="w-3.5 h-3.5 fill-current ml-0.5" />
          </button>
          <button
            type="button"
            @click="emit('update:visibleStep', Math.min(maxStep, visibleStep + 1))"
            :disabled="visibleStep >= maxStep"
            title="下一步 (→)"
            class="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
          >
            <SkipForward class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            @click="emit('update:visibleStep', maxStep)"
            title="跳至终态"
            class="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <FastForward class="w-3.5 h-3.5" />
          </button>
        </div>

        <input
          type="range"
          :min="0"
          :max="maxStep"
          :value="visibleStep"
          @input="
            emit(
              'update:visibleStep',
              Number(($event.target as HTMLInputElement).value)
            )
          "
          class="flex-1 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
        />

        <div class="flex items-center bg-slate-900 border border-slate-800 rounded p-0.5 shrink-0">
          <button
            v-for="spd in SPEEDS"
            :key="spd"
            type="button"
            @click="emit('update:playbackSpeed', spd)"
            :class="[
              'px-1.5 py-0.5 text-[10px] font-mono rounded cursor-pointer',
              playbackSpeed === spd
                ? 'bg-cyan-500/25 text-cyan-300 font-semibold'
                : 'text-slate-500 hover:text-slate-300',
            ]"
          >
            {{ spd }}x
          </button>
        </div>

        <div class="font-mono text-[11px] shrink-0 min-w-[66px] text-right">
          <span class="text-cyan-300 font-bold">{{ visibleStep }}</span>
          <span class="text-slate-500">/{{ maxStep }}件</span>
        </div>
      </div>
    </div>
  </main>
</template>
