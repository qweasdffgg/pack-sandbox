<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  Crosshair,
  Eye,
  FastForward,
  PanelLeftOpen,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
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
  })
  syncFullScene(true)
})

onBeforeUnmount(() => {
  sceneManager?.dispose()
  sceneManager = null
})

// Re-sync container & boxes whenever solver result or active algorithm changes
watch(
  () => [store.solveVersion, store.activeAlgorithm],
  () => {
    syncFullScene(false)
  }
)

// Sync playback step smoothly (triggers easeOutCubic slide-in + smooth CoG lerp)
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
  sceneManager?.setCameraPreset(preset)
}

const CAMERAS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'iso', label: '等轴测' },
  { id: 'top', label: '俯视' },
  { id: 'side', label: '侧视' },
  { id: 'door', label: '车门正视' },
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
      title="展开右侧对比面板"
      class="absolute right-2 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-md bg-slate-900/90 hover:bg-slate-800 text-cyan-300 border border-slate-700/80 shadow-lg cursor-pointer"
    >
      <PanelRightOpen class="w-4 h-4" />
    </button>

    <!-- Full-Bleed Three.js WebGL Canvas Mount -->
    <div ref="canvasHostRef" class="w-full h-full" />

    <!-- TOP-CENTER FLOATING GLASSMORPHISM KPI STRIP -->
    <div
      class="absolute top-3 left-1/2 -translate-x-1/2 z-10 max-w-[96%] bg-slate-950/80 backdrop-blur-xl border border-slate-700/75 rounded-xl px-3.5 py-2 shadow-2xl shadow-black/50 flex items-center gap-3 text-[11px]"
    >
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
        <span
          :class="[
            'inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold border',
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
        </span>
      </div>
    </div>

    <!-- RAYCASTER HOVER HUD TOOLTIP -->
    <div
      v-if="hoveredEvent"
      class="pointer-events-none absolute z-30 w-60 bg-slate-950/92 backdrop-blur-md border border-cyan-500/50 rounded-lg p-2.5 shadow-2xl text-xs"
      :style="{
        left: `${Math.min(hoveredEvent.x + 16, (canvasHostRef?.clientWidth ?? 720) - 255)}px`,
        top: `${Math.max(58, Math.min(hoveredEvent.y - 10, (canvasHostRef?.clientHeight ?? 680) - 185))}px`,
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

      <div class="grid grid-cols-2 gap-y-1 text-[11px] font-mono">
        <span class="text-slate-400">SKU / 品类</span>
        <span class="text-right text-slate-200">
          {{ hoveredEvent.placement.skuId }} ·
          {{ CATEGORY_LABELS[hoveredEvent.placement.category] }}
        </span>
        <span class="text-slate-400">摆放尺寸</span>
        <span class="text-right text-slate-200">
          {{ hoveredEvent.placement.dx }}×{{ hoveredEvent.placement.dz }}×{{
            hoveredEvent.placement.dy
          }}mm
        </span>
        <span class="text-slate-400">落位坐标</span>
        <span class="text-right text-cyan-300">
          ({{ hoveredEvent.placement.x }}, {{ hoveredEvent.placement.y }},
          {{ hoveredEvent.placement.z }})
        </span>
        <span class="text-slate-400">单件重量</span>
        <span class="text-right text-slate-200">
          {{ hoveredEvent.placement.weightKg }} kg
        </span>
        <span class="text-slate-400">底面支撑比</span>
        <span class="text-right text-emerald-300">
          {{ Math.round(hoveredEvent.placement.supportRatio * 100) }}%
        </span>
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
    </div>

    <!-- BOTTOM-CENTER FLOATING PLAYBACK & CAMERA CONSOLE -->
    <div
      class="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(95%,740px)] bg-slate-950/88 backdrop-blur-xl border border-slate-700/80 rounded-xl px-3.5 py-2.5 shadow-2xl shadow-black/60 space-y-2"
    >
      <!-- Row 1: Current Step Telemetry + 4 Camera Presets + CoG & X-Ray Toggles -->
      <div class="flex items-center justify-between gap-2 text-[11px]">
        <div class="flex items-center gap-1.5 flex-1 min-w-0 overflow-hidden">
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
            <span class="font-mono text-[10px] text-slate-400 hidden xl:inline shrink-0">
              ({{ store.activeStepPlacement.x }}, {{ store.activeStepPlacement.y }},
              {{ store.activeStepPlacement.z }})mm
            </span>
          </template>
          <span v-else class="text-slate-400 truncate">
            空箱就绪 · 按空格播放从车门滑入装车动画
          </span>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <!-- 4 Quick Engineering Views -->
          <div
            class="flex items-center gap-0.5 bg-slate-900 border border-slate-800 rounded-md p-0.5"
          >
            <button
              v-for="cam in CAMERAS"
              :key="cam.id"
              type="button"
              @click="triggerCamera(cam.id)"
              class="px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:text-cyan-300 hover:bg-slate-800 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              {{ cam.label }}
            </button>
          </div>

          <!-- CoG & X-Ray Toggles -->
          <div
            class="flex items-center gap-0.5 bg-slate-900 border border-slate-800 rounded-md p-0.5"
          >
            <button
              type="button"
              @click="store.showCog = !store.showCog"
              title="显示/隐藏三维重心球与安全区"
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
              title="切换 X-Ray 半透明透视模式观察内部堆叠支撑"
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

      <!-- Row 2: Transport Buttons + Scrubber + 1x/2x/4x Speed + Counter -->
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

        <!-- 1x / 2x / 4x Speed Selector -->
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
