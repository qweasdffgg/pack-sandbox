<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  AlertTriangle,
  Crosshair,
  Eye,
  FastForward,
  Loader2,
  PanelLeftOpen,
  PanelRightOpen,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-vue-next'
import type { CameraPreset } from '../types/packing'
import { CATEGORY_LABELS } from '../presets/scenarios'
import { usePackingStore } from '../stores/packingStore'
import type { PlaybackSpeed } from '../stores/packingStore'
import { SceneManager } from '../three/SceneManager'
import type { SceneHoverEvent } from '../three/SceneManager'

const store = usePackingStore()
const canvasHostRef = ref<HTMLElement | null>(null)
const hoveredEvent = ref<SceneHoverEvent | null>(null)

// Plain non-reactive reference: Three.js objects NEVER enter Vue reactive Proxy!
let sceneManager: SceneManager | null = null

const saIterationBadge = computed<string | null>(() => {
  if (store.activeAlgorithm !== 'ep-annealing') return null
  const meta = store.currentResult.searchMeta
  if (!meta) return null
  const epVol = store.extremePointResult.metrics.volumeUtilization
  const saVol = store.currentResult.metrics.volumeUtilization
  const diffVol = Math.round((saVol - epVol) * 1000) / 10
  const diffItems =
    store.currentResult.metrics.loadedItems -
    store.extremePointResult.metrics.loadedItems

  if (diffVol > 0) {
    return `SA · ${meta.iterations} 轮 · +${diffVol.toFixed(1)}% 空间`
  }
  if (diffItems > 0) {
    return `SA · ${meta.iterations} 轮 · +${diffItems} 件`
  }
  return `SA · ${meta.iterations} 轮 · 重心精调`
})

const annealingProgressPct = computed(() => {
  const p = store.annealingProgress
  if (!p) return 0
  const byTime = (p.elapsedMs / Math.max(1, p.budgetMs)) * 100
  const byIter = (p.iterations / 280) * 100
  return Math.min(99, Math.max(8, Math.round(Math.max(byTime, byIter))))
})

function syncFullScene(snapCamera = false) {
  if (!sceneManager) return
  sceneManager.setContainer(store.container, snapCamera)
  sceneManager.setPlacements(store.currentResult.placements, store.currentStep)
  sceneManager.setXrayMode(store.xrayMode)
  sceneManager.setSelectedItem(store.selectedItemId)
  sceneManager.setHighlightedSku(store.highlightedSkuId)
  sceneManager.updateCoG(
    store.liveCoG,
    store.constraints,
    store.showCog && store.currentStep > 0
  )
}

onMounted(() => {
  if (!canvasHostRef.value) return
  sceneManager = new SceneManager(canvasHostRef.value, {
    onHover: (evt) => {
      hoveredEvent.value = evt
      store.hoveredItemId = evt ? evt.placement.itemId : null
    },
    onSelect: (itemId) => {
      store.selectItem(itemId)
    },
    onCameraManualOrbit: () => {
      store.activeCameraPreset = null
    },
  })
  store.registerScreenshotCapture(() => sceneManager?.captureSnapshotPng() ?? null)
  store.registerCameraTrigger((preset) => {
    sceneManager?.setCameraPreset(preset)
  })
  store.activeCameraPreset = 'iso'
  syncFullScene(true)
})

onBeforeUnmount(() => {
  store.registerScreenshotCapture(null)
  store.registerCameraTrigger(null)
  sceneManager?.dispose()
  sceneManager = null
})

watch(
  () => [store.solveVersion, store.activeAlgorithm],
  () => {
    syncFullScene(false)
  }
)

watch(
  () => store.currentStep,
  (step) => {
    if (!sceneManager) return
    sceneManager.setCurrentStep(step, store.playbackSpeed)
    sceneManager.updateCoG(
      store.liveCoG,
      store.constraints,
      store.showCog && step > 0
    )
  }
)

watch(
  () => store.xrayMode,
  (enabled) => {
    sceneManager?.setXrayMode(enabled)
  }
)

watch(
  () => [store.showCog, store.constraints, store.liveCoG],
  () => {
    sceneManager?.updateCoG(
      store.liveCoG,
      store.constraints,
      store.showCog && store.currentStep > 0
    )
  },
  { deep: true }
)

watch(
  () => store.selectedItemId,
  (id) => {
    sceneManager?.setSelectedItem(id)
  }
)

watch(
  () => store.highlightedSkuId,
  (skuId) => {
    sceneManager?.setHighlightedSku(skuId)
  }
)

function triggerCamera(preset: CameraPreset) {
  store.triggerCameraPreset(preset)
}

const CAMERAS: Array<{
  id: CameraPreset
  label: string
  shortLabel: string
  shortcut: string
}> = [
  { id: 'iso', label: '等轴测', shortLabel: '等轴', shortcut: '1 / R' },
  { id: 'top', label: '俯视', shortLabel: '俯视', shortcut: '2' },
  { id: 'side', label: '侧视', shortLabel: '侧视', shortcut: '3' },
  { id: 'door', label: '车门正视', shortLabel: '车门', shortcut: '4' },
]

const SPEEDS: PlaybackSpeed[] = [1, 2, 4]
</script>

<template>
  <main class="relative flex-1 min-w-0 h-full bg-[#0B0F17] overflow-hidden select-none">
    <!-- Left / Right Sidebar Unfold Handles -->
    <button
      v-if="store.leftCollapsed"
      type="button"
      @click="store.leftCollapsed = false"
      title="展开左侧控制栏"
      class="absolute left-2 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-md bg-slate-900/90 hover:bg-slate-800 text-cyan-300 border border-slate-700/80 shadow-lg cursor-pointer"
    >
      <PanelLeftOpen class="w-4 h-4" />
    </button>
    <button
      v-if="store.rightCollapsed"
      type="button"
      @click="store.rightCollapsed = false"
      title="展开右侧分析面板"
      class="absolute right-2 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-md bg-slate-900/90 hover:bg-slate-800 text-cyan-300 border border-slate-700/80 shadow-lg cursor-pointer"
    >
      <PanelRightOpen class="w-4 h-4" />
    </button>

    <!-- Full-Bleed Three.js WebGL Canvas Mount -->
    <div ref="canvasHostRef" class="w-full h-full" />

    <!-- TOP-CENTER FLOATING GLASSMORPHISM KPI STRIP -->
    <div
      class="absolute top-3 left-1/2 -translate-x-1/2 z-10 max-w-[96%] bg-slate-950/82 backdrop-blur-xl border border-slate-700/75 rounded-xl px-3.5 py-2 shadow-2xl shadow-black/50 flex items-center gap-2.5 text-[11px]"
    >
      <!-- SA Iteration Badge when viewing ep-annealing -->
      <span
        v-if="saIterationBadge"
        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold bg-violet-500/20 text-violet-200 border border-violet-400/50 whitespace-nowrap"
      >
        <Sparkles class="w-3 h-3 text-violet-300" />
        {{ saIterationBadge }}
      </span>

      <div class="flex items-baseline gap-1.5 whitespace-nowrap">
        <span class="text-slate-400">装车率</span>
        <span class="font-mono font-bold text-slate-100">
          {{ store.liveKpis.loadRatePct.toFixed(1) }}%
        </span>
        <span class="font-mono text-[10px] text-slate-500">
          ({{ store.liveKpis.loadedItems }}/{{ store.liveKpis.totalItems }})
        </span>
      </div>

      <div class="w-px h-3.5 bg-slate-800 shrink-0" />

      <div class="flex items-baseline gap-1.5 whitespace-nowrap">
        <span class="text-slate-400">空间利用率</span>
        <span class="font-mono font-bold text-cyan-300">
          {{ store.liveKpis.volumeUtilPct.toFixed(1) }}%
        </span>
        <span
          v-if="!saIterationBadge"
          :class="[
            'font-mono text-[10px] px-1.5 py-0.5 rounded border',
            store.comparisonDelta.volumeUtilDiffPct >= 0
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
              : 'bg-amber-500/15 text-amber-300 border-amber-500/35',
          ]"
        >
          较{{ store.comparisonDelta.otherLabel }}
          {{ store.comparisonDelta.volumeUtilDiffPct >= 0 ? '+' : '' }}{{
            store.comparisonDelta.volumeUtilDiffPct.toFixed(1)
          }}%
        </span>
      </div>

      <div class="w-px h-3.5 bg-slate-800 shrink-0 hidden xl:block" />

      <div class="hidden xl:flex items-baseline gap-1.5 whitespace-nowrap">
        <span class="text-slate-400">载重比</span>
        <span class="font-mono font-bold text-slate-100">
          {{ store.liveKpis.weightUtilPct.toFixed(1) }}%
        </span>
        <span class="font-mono text-[10px] text-slate-500">
          ({{ store.liveKpis.totalWeightKg }}kg)
        </span>
      </div>

      <div class="w-px h-3.5 bg-slate-800 shrink-0" />

      <div class="flex items-center gap-1.5 whitespace-nowrap">
        <span class="text-slate-400">重心</span>
        <button
          type="button"
          @click="store.openRightTab('charts')"
          title="点击查看右侧货厢顶视重心靶图"
          :class="[
            'inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold border cursor-pointer transition-opacity hover:opacity-90',
            store.liveCoG.isBalanced
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              : 'bg-rose-500/15 text-rose-300 border-rose-500/40',
          ]"
        >
          <i
            :class="[
              'w-1.5 h-1.5 rounded-full',
              store.liveCoG.isBalanced ? 'bg-emerald-400' : 'bg-rose-400',
            ]"
          />
          {{ store.liveCoG.isBalanced ? '安全合规' : '偏载告警' }}
        </button>
      </div>

      <template v-if="store.currentResult.unplaced.length > 0">
        <div class="w-px h-3.5 bg-slate-800 shrink-0" />
        <button
          type="button"
          @click="store.openRightTab('diagnostics')"
          title="点击打开右侧异常诊断面板定位未装件根因"
          class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/45 cursor-pointer whitespace-nowrap transition-colors"
        >
          <AlertTriangle class="w-3 h-3 text-rose-400" />
          <span>未装 {{ store.currentResult.unplaced.length }} 件</span>
        </button>
      </template>
    </div>

    <!-- ACTIVE 3D SELECTION / SKU ISOLATION INSPECTOR PILL -->
    <div
      v-if="store.selectedPlacement"
      class="absolute top-14 left-3 z-20 max-w-[min(92%,380px)] bg-slate-950/90 backdrop-blur-xl border border-cyan-500/50 rounded-lg px-2.5 py-1.5 shadow-xl flex items-center gap-2 text-[11px]"
    >
      <span
        class="w-2.5 h-2.5 rounded-sm shrink-0"
        :style="{ backgroundColor: store.selectedPlacement.color }"
      />
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5">
          <span class="font-mono text-[10px] font-bold text-cyan-300 shrink-0">
            #{{ store.selectedPlacement.stepOrder }}
          </span>
          <span class="font-semibold text-slate-100 truncate">
            {{ store.selectedPlacement.name }}
          </span>
        </div>
        <div class="font-mono text-[10px] text-slate-400 truncate">
          {{ store.selectedPlacement.dx }}×{{ store.selectedPlacement.dz }}×{{ store.selectedPlacement.dy }}mm · {{ store.selectedPlacement.weightKg }}kg
        </div>
      </div>
      <button
        type="button"
        @click="store.openEditSkuModal(store.selectedPlacement.skuId)"
        title="编辑此货箱所属 SKU 参数"
        class="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[10px] font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/40 cursor-pointer shrink-0 whitespace-nowrap"
      >
        <Pencil class="w-2.5 h-2.5" />
        <span>编辑 SKU</span>
      </button>
      <button
        type="button"
        @click="store.selectItem(null)"
        title="退出聚焦隔离 (Esc 或点击空白处)"
        class="inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-[10px] text-slate-300 hover:text-white bg-slate-800/90 hover:bg-slate-700 border border-slate-700 cursor-pointer shrink-0 whitespace-nowrap"
      >
        <X class="w-3 h-3" />
        <span>取消</span>
      </button>
    </div>

    <div
      v-else-if="store.highlightedSkuSummary"
      class="absolute top-14 left-3 z-20 max-w-[min(92%,380px)] bg-slate-950/90 backdrop-blur-xl border border-amber-500/50 rounded-lg px-2.5 py-1.5 shadow-xl flex items-center gap-2 text-[11px]"
    >
      <span
        class="w-2.5 h-2.5 rounded-sm shrink-0"
        :style="{ backgroundColor: store.highlightedSkuSummary.color }"
      />
      <div class="min-w-0 flex-1">
        <div class="font-semibold text-amber-100 truncate">
          高亮 SKU：{{ store.highlightedSkuSummary.name }}
        </div>
        <div class="font-mono text-[10px] text-amber-300/80">
          3D 已装 {{ store.highlightedSkuSummary.placedCount }} 件 · 按 Esc 恢复全景
        </div>
      </div>
      <button
        type="button"
        @click="store.highlightSkuIn3D(null)"
        class="inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-[10px] text-amber-200 hover:text-white bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 cursor-pointer shrink-0 whitespace-nowrap"
      >
        <X class="w-3 h-3" />
        <span>取消高亮</span>
      </button>
    </div>

    <!-- NON-BLOCKING FLOATING ANNEALING PROGRESS BAR -->
    <div
      v-if="store.isAnnealing && store.annealingProgress"
      class="absolute top-14 left-1/2 -translate-x-1/2 z-20 w-[min(92%,470px)] bg-slate-950/92 backdrop-blur-xl border border-violet-500/50 rounded-xl px-3.5 py-2.5 shadow-2xl space-y-1.5 text-xs"
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-violet-200 font-semibold">
          <Loader2 class="w-3.5 h-3.5 animate-spin text-violet-400" />
          <span>Web Worker 极点模拟退火寻优中...</span>
        </div>
        <button
          type="button"
          @click="store.cancelAnnealing()"
          class="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 border border-slate-700 hover:border-rose-500/40 cursor-pointer"
        >
          <X class="w-3 h-3" />
          <span>取消</span>
        </button>
      </div>

      <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
        <div
          class="h-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 transition-all duration-150"
          :style="{ width: `${annealingProgressPct}%` }"
        />
      </div>

      <div class="flex items-center justify-between font-mono text-[10px] text-slate-400">
        <span>
          第 <strong class="text-violet-300">{{ store.annealingProgress.iterations }}</strong> 轮 ·
          {{ store.annealingProgress.elapsedMs }}ms / {{ store.annealingProgress.budgetMs }}ms
        </span>
        <span class="text-emerald-300">
          当前最优 {{ store.annealingProgress.bestLoadedItems }}/{{ store.annealingProgress.totalItems }}件 ·
          {{ (store.annealingProgress.bestVolumeUtilization * 100).toFixed(1) }}%
        </span>
      </div>
    </div>

    <!-- RAYCASTER HOVER HUD TOOLTIP -->
    <div
      v-if="hoveredEvent"
      class="pointer-events-none absolute z-30 w-64 bg-slate-950/94 backdrop-blur-md border border-cyan-500/50 rounded-lg p-2.5 shadow-2xl text-xs"
      :style="{
        left: `${Math.min(hoveredEvent.x + 16, (canvasHostRef?.clientWidth ?? 720) - 270)}px`,
        top: `${Math.max(58, Math.min(hoveredEvent.y - 10, (canvasHostRef?.clientHeight ?? 680) - 210))}px`,
      }"
    >
      <div class="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-800">
        <div class="flex items-center gap-1.5 min-w-0">
          <span
            class="w-2.5 h-2.5 rounded-sm shrink-0"
            :style="{ backgroundColor: hoveredEvent.placement.color }"
          />
          <span class="font-semibold text-slate-100 truncate">
            {{ hoveredEvent.placement.name }}
          </span>
        </div>
        <span class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 shrink-0">
          #{{ hoveredEvent.placement.stepOrder }}
        </span>
      </div>

      <div class="space-y-1 text-[11px] font-mono">
        <div class="flex items-center justify-between gap-2">
          <span class="font-sans text-slate-400 shrink-0">SKU / 品类</span>
          <span class="text-right text-slate-200 whitespace-nowrap truncate">
            {{ hoveredEvent.placement.skuId }} · {{ CATEGORY_LABELS[hoveredEvent.placement.category] }}
          </span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="font-sans text-slate-400 shrink-0">摆放尺寸</span>
          <span class="text-right text-slate-200 whitespace-nowrap">
            {{ hoveredEvent.placement.dx }}×{{ hoveredEvent.placement.dz }}×{{
              hoveredEvent.placement.dy
            }} mm
          </span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="font-sans text-slate-400 shrink-0">落位坐标</span>
          <span class="text-right text-cyan-300 whitespace-nowrap">
            ({{ hoveredEvent.placement.x }}, {{ hoveredEvent.placement.y }}, {{ hoveredEvent.placement.z }}) mm
          </span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="font-sans text-slate-400 shrink-0">单件重量</span>
          <span class="text-right text-slate-200 whitespace-nowrap">
            {{ hoveredEvent.placement.weightKg }} kg
          </span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="font-sans text-slate-400 shrink-0">底面支撑比</span>
          <span class="text-right text-emerald-300 whitespace-nowrap">
            {{ Math.round(hoveredEvent.placement.supportRatio * 100) }}%
          </span>
        </div>
      </div>

      <div
        v-if="hoveredEvent.placement.fragile || hoveredEvent.placement.keepUp"
        class="mt-1.5 pt-1.5 border-t border-slate-800/90 flex items-center gap-1.5 text-[10px]"
      >
        <span
          v-if="hoveredEvent.placement.keepUp"
          class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30"
        >
          禁倒置
        </span>
        <span
          v-if="hoveredEvent.placement.fragile"
          class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/35"
        >
          易碎品 · 禁止上压
        </span>
      </div>

      <div class="mt-1.5 pt-1 border-t border-slate-800/70 text-[9.5px] text-slate-400">
        左键点击聚焦隔离 · 空白处或 Esc 恢复
      </div>
    </div>

    <!-- BOTTOM-CENTER FLOATING PLAYBACK & CAMERA CONSOLE -->
    <div
      class="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(95%,740px)] bg-slate-950/88 backdrop-blur-xl border border-slate-700/80 rounded-xl px-3.5 py-2.5 shadow-2xl shadow-black/60 space-y-2"
    >
      <div class="flex items-center justify-between gap-2 text-[11px]">
        <div class="flex items-center gap-1.5 flex-1 min-w-0 overflow-hidden pr-2">
          <span
            class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0"
          >
            逐件回放
          </span>
          <template v-if="store.activeStepPlacement">
            <span
              class="w-2 h-2 rounded-sm shrink-0"
              :style="{ backgroundColor: store.activeStepPlacement.color }"
            />
            <span class="font-semibold text-slate-100 truncate">
              {{ store.activeStepPlacement.name }}
            </span>
            <span class="font-mono text-[10px] text-slate-400 hidden min-[1440px]:inline shrink-0">
              ({{ store.activeStepPlacement.x }}, {{ store.activeStepPlacement.y }},
              {{ store.activeStepPlacement.z }})mm
            </span>
          </template>
          <span v-else class="text-slate-400 truncate">
            空箱就绪 · 按 Space 播放逐件装车动画
          </span>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <div
            class="flex items-center gap-0.5 bg-slate-900 border border-slate-800 rounded-md p-0.5"
          >
            <button
              v-for="cam in CAMERAS"
              :key="cam.id"
              type="button"
              @click="triggerCamera(cam.id)"
              :title="`切换${cam.label}视角 (快捷键 ${cam.shortcut})`"
              :class="[
                'px-2 py-0.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap',
                store.activeCameraPreset === cam.id
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-300 hover:text-cyan-300 hover:bg-slate-800 border border-transparent',
              ]"
            >
              <span class="min-[1440px]:hidden">{{ cam.shortLabel }}</span>
              <span class="hidden min-[1440px]:inline">{{ cam.label }}</span>
            </button>
          </div>

          <div
            class="flex items-center gap-0.5 bg-slate-900 border border-slate-800 rounded-md p-0.5"
          >
            <button
              type="button"
              @click="store.showCog = !store.showCog"
              title="显示/隐藏三维重心球与安全区 (快捷键 C)"
              :class="[
                'flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap',
                store.showCog
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200',
              ]"
            >
              <Crosshair class="w-3 h-3" />
              <span>重心</span>
            </button>
            <button
              type="button"
              @click="store.xrayMode = !store.xrayMode"
              title="切换 X-Ray 半透明透视模式观察内部堆叠支撑 (快捷键 X)"
              :class="[
                'flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap',
                store.xrayMode
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200',
              ]"
            >
              <Eye class="w-3 h-3" />
              <span>X-Ray</span>
            </button>
          </div>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <div class="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            @click="store.setCurrentStep(0)"
            title="重置至第 0 步"
            class="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            @click="store.stepBackward()"
            :disabled="store.currentStep <= 0"
            title="上一步 (-1 / ←)"
            class="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
          >
            <SkipBack class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            @click="store.togglePlay()"
            :title="store.isPlaying ? '暂停 (Space)' : '播放逐件装车 (Space)'"
            class="w-7 h-7 rounded-md flex items-center justify-center bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow cursor-pointer"
          >
            <Pause v-if="store.isPlaying" class="w-3.5 h-3.5 fill-current" />
            <Play v-else class="w-3.5 h-3.5 fill-current ml-0.5" />
          </button>
          <button
            type="button"
            @click="store.stepForward()"
            :disabled="store.currentStep >= store.maxSteps"
            title="下一步 (+1 / →)"
            class="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
          >
            <SkipForward class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            @click="store.setCurrentStep(store.maxSteps)"
            title="跳至满载终态"
            class="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <FastForward class="w-3.5 h-3.5" />
          </button>
        </div>

        <input
          type="range"
          :min="0"
          :max="store.maxSteps"
          :value="store.currentStep"
          @input="
            store.setCurrentStep(
              Number(($event.target as HTMLInputElement).value)
            )
          "
          class="flex-1 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
        />

        <div
          class="flex items-center bg-slate-900 border border-slate-800 rounded p-0.5 shrink-0"
        >
          <button
            v-for="spd in SPEEDS"
            :key="spd"
            type="button"
            @click="store.setPlaybackSpeed(spd)"
            :class="[
              'px-1.5 py-0.5 text-[10px] font-mono rounded cursor-pointer',
              store.playbackSpeed === spd
                ? 'bg-cyan-500/25 text-cyan-300 font-semibold'
                : 'text-slate-500 hover:text-slate-300',
            ]"
          >
            {{ spd }}x
          </button>
        </div>

        <div class="font-mono text-[11px] shrink-0 min-w-[66px] text-right">
          <span class="text-cyan-300 font-bold">{{ store.currentStep }}</span>
          <span class="text-slate-500">/{{ store.maxSteps }}件</span>
        </div>
      </div>
    </div>
  </main>
</template>
