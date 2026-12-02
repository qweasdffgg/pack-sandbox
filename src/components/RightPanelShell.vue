<script setup lang="ts">
import { computed } from 'vue'
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Crosshair,
  Layers,
  PanelRightClose,
  Trophy,
} from 'lucide-vue-next'
import type { UnplacedReason } from '../types/packing'
import { usePackingStore } from '../stores/packingStore'

const store = usePackingStore()

const epMetrics = computed(() => store.extremePointResult.metrics)
const lyMetrics = computed(() => store.layerBaselineResult.metrics)

const epLeadVolPct = computed(
  () =>
    Math.round(
      (epMetrics.value.volumeUtilization - lyMetrics.value.volumeUtilization) *
        1000
    ) / 10
)

const epLeadLoadPct = computed(
  () =>
    Math.round((epMetrics.value.loadRate - lyMetrics.value.loadRate) * 1000) /
    10
)

const REASON_META: Record<
  UnplacedReason,
  { label: string; badgeClass: string }
> = {
  OVER_DIMENSION: {
    label: '尺寸超限',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  },
  OVER_WEIGHT: {
    label: '整车超重',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
  },
  NO_SUPPORT: {
    label: '支撑不足',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  FRAGILITY_OR_LOAD: {
    label: '易碎/超压',
    badgeClass: 'bg-pink-500/15 text-pink-300 border-pink-500/35',
  },
  NO_SPACE: {
    label: '空间不足',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  },
}

const unplacedSummary = computed(() => {
  const counts = new Map<UnplacedReason, number>()
  for (const item of store.currentResult.unplaced) {
    counts.set(item.reason, (counts.get(item.reason) ?? 0) + 1)
  }
  return Array.from(counts.entries())
})
</script>

<template>
  <aside
    class="w-[294px] min-[1440px]:w-[330px] shrink-0 bg-[#0b101b] border-l border-slate-800/90 flex flex-col h-full overflow-hidden select-none"
  >
    <!-- Panel Header -->
    <div
      class="flex items-center justify-between px-3 py-2 bg-[#080c15] border-b border-slate-800/80 shrink-0"
    >
      <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
        <BarChart3 class="w-3.5 h-3.5 text-cyan-400" />
        <span>算法对比与指标诊断</span>
      </div>
      <button
        type="button"
        @click="store.rightCollapsed = true"
        title="折叠右侧分析栏"
        class="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
      >
        <PanelRightClose class="w-3.5 h-3.5" />
      </button>
    </div>

    <div class="flex-1 overflow-y-auto p-2.5 space-y-2.5">
      <!-- 1. Side-by-Side Comparison Card (Extreme Point vs Layer Baseline) -->
      <section class="bg-[#111827] border border-slate-800/90 rounded-lg p-3 space-y-2.5">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
            <Trophy class="w-3.5 h-3.5 text-amber-400" />
            <span>极点法 vs 层砌基线对照</span>
          </span>
          <span
            v-if="epLeadVolPct >= 0"
            class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
          >
            极点 +{{ epLeadVolPct.toFixed(1) }}% 空间
          </span>
        </div>

        <!-- Comparison Table -->
        <div class="border border-slate-800 rounded-md overflow-hidden text-[11px]">
          <div
            class="grid grid-cols-3 bg-[#090e19] px-2.5 py-1.5 text-[10px] font-semibold text-slate-400 border-b border-slate-800"
          >
            <span>核心指标</span>
            <button
              type="button"
              @click="store.setAlgorithm('extreme-point')"
              :class="[
                'text-right cursor-pointer transition-colors',
                store.activeAlgorithm === 'extreme-point'
                  ? 'text-cyan-300 underline decoration-cyan-400/60 underline-offset-4'
                  : 'text-slate-400 hover:text-cyan-300',
              ]"
            >
              极点法
            </button>
            <button
              type="button"
              @click="store.setAlgorithm('layer-baseline')"
              :class="[
                'text-right cursor-pointer transition-colors',
                store.activeAlgorithm === 'layer-baseline'
                  ? 'text-amber-300 underline decoration-amber-400/60 underline-offset-4'
                  : 'text-slate-400 hover:text-amber-300',
              ]"
            >
              层砌基线
            </button>
          </div>

          <div class="divide-y divide-slate-800/80 font-mono">
            <div class="grid grid-cols-3 px-2.5 py-1.5 items-center">
              <span class="font-sans text-slate-400">装车覆盖率</span>
              <span class="text-right font-semibold text-cyan-300">
                {{ (epMetrics.loadRate * 100).toFixed(1) }}%
              </span>
              <span class="text-right text-amber-300">
                {{ (lyMetrics.loadRate * 100).toFixed(1) }}%
              </span>
            </div>

            <div class="grid grid-cols-3 px-2.5 py-1.5 items-center">
              <span class="font-sans text-slate-400">装入件数</span>
              <span class="text-right text-slate-100">
                {{ epMetrics.loadedItems }}/{{ epMetrics.totalItems }}
              </span>
              <span class="text-right text-slate-300">
                {{ lyMetrics.loadedItems }}/{{ lyMetrics.totalItems }}
              </span>
            </div>

            <div class="grid grid-cols-3 px-2.5 py-1.5 items-center">
              <span class="font-sans text-slate-400">空间利用率</span>
              <span class="text-right font-bold text-cyan-300">
                {{ (epMetrics.volumeUtilization * 100).toFixed(1) }}%
              </span>
              <span class="text-right text-amber-300">
                {{ (lyMetrics.volumeUtilization * 100).toFixed(1) }}%
              </span>
            </div>

            <div class="grid grid-cols-3 px-2.5 py-1.5 items-center">
              <span class="font-sans text-slate-400">载重利用率</span>
              <span class="text-right text-slate-200">
                {{ (epMetrics.weightUtilization * 100).toFixed(1) }}%
              </span>
              <span class="text-right text-slate-300">
                {{ (lyMetrics.weightUtilization * 100).toFixed(1) }}%
              </span>
            </div>

            <div class="grid grid-cols-3 px-2.5 py-1.5 items-center">
              <span class="font-sans text-slate-400">重心合规</span>
              <span
                :class="[
                  'text-right font-sans font-semibold text-[10px]',
                  epMetrics.cog.isBalanced
                    ? 'text-emerald-400'
                    : 'text-rose-400',
                ]"
              >
                {{ epMetrics.cog.isBalanced ? '● 合规' : '▲ 偏载' }}
              </span>
              <span
                :class="[
                  'text-right font-sans font-semibold text-[10px]',
                  lyMetrics.cog.isBalanced
                    ? 'text-emerald-400'
                    : 'text-rose-400',
                ]"
              >
                {{ lyMetrics.cog.isBalanced ? '● 合规' : '▲ 偏载' }}
              </span>
            </div>

            <div class="grid grid-cols-3 px-2.5 py-1.5 items-center">
              <span class="font-sans text-slate-400">Worker 耗时</span>
              <span class="text-right text-slate-300">
                {{ epMetrics.computeTimeMs }}ms
              </span>
              <span class="text-right text-slate-400">
                {{ lyMetrics.computeTimeMs }}ms
              </span>
            </div>
          </div>
        </div>

        <!-- Perceptual Coverage Progress Bars -->
        <div class="space-y-2 pt-0.5 text-[10px]">
          <div>
            <div class="flex justify-between font-mono mb-1">
              <span class="text-cyan-300">极点法 · 空间 / 覆盖</span>
              <span class="text-slate-300">
                {{ (epMetrics.volumeUtilization * 100).toFixed(1) }}% ·
                {{ (epMetrics.loadRate * 100).toFixed(1) }}%
              </span>
            </div>
            <div class="h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                class="h-full bg-gradient-to-r from-cyan-500 to-sky-400 transition-all duration-300"
                :style="{ width: `${Math.min(100, epMetrics.volumeUtilization * 100)}%` }"
              />
            </div>
          </div>

          <div>
            <div class="flex justify-between font-mono mb-1">
              <span class="text-amber-300">层砌基线 · 空间 / 覆盖</span>
              <span class="text-slate-400">
                {{ (lyMetrics.volumeUtilization * 100).toFixed(1) }}% ·
                {{ (lyMetrics.loadRate * 100).toFixed(1) }}%
              </span>
            </div>
            <div class="h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                class="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-300"
                :style="{ width: `${Math.min(100, lyMetrics.volumeUtilization * 100)}%` }"
              />
            </div>
          </div>

          <div
            class="bg-[#090e19] border border-slate-800/90 rounded px-2 py-1.5 text-slate-400 flex justify-between font-mono"
          >
            <span>覆盖率净差值</span>
            <span
              :class="
                epLeadLoadPct >= 0
                  ? 'text-emerald-300 font-semibold'
                  : 'text-amber-300 font-semibold'
              "
            >
              {{ epLeadLoadPct >= 0 ? '+' : '' }}{{ epLeadLoadPct.toFixed(1) }}%
              ({{ epMetrics.loadedItems - lyMetrics.loadedItems >= 0 ? '+' : '' }}{{
                epMetrics.loadedItems - lyMetrics.loadedItems
              }} 件)
            </span>
          </div>
        </div>
      </section>

      <!-- 2. Real-Time 3D CoG Telemetry Card (Step-Synced) -->
      <section class="bg-[#111827] border border-slate-800/90 rounded-lg p-3 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
            <Crosshair class="w-3.5 h-3.5 text-emerald-400" />
            <span>当前步骤三维重心 (CoG)</span>
          </span>
          <span
            :class="[
              'font-mono text-[10px] px-1.5 py-0.5 rounded border',
              store.liveCoG.isBalanced
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : 'bg-rose-500/15 text-rose-300 border-rose-500/40',
            ]"
          >
            {{ store.liveCoG.isBalanced ? '安全区内' : '超限告警' }}
          </span>
        </div>

        <div class="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
          <div class="bg-[#090e19] border border-slate-800 rounded px-2 py-1.5">
            <div class="text-slate-500">X 偏离</div>
            <div
              :class="
                store.liveCoG.offsetXRatio <= store.constraints.cogSafeXRatio
                  ? 'text-emerald-300 font-semibold'
                  : 'text-rose-400 font-semibold'
              "
            >
              {{ (store.liveCoG.offsetXRatio * 100).toFixed(1) }}%
            </div>
            <div class="text-slate-500 text-[9px]">{{ store.liveCoG.x }}mm</div>
          </div>

          <div class="bg-[#090e19] border border-slate-800 rounded px-2 py-1.5">
            <div class="text-slate-500">Z 偏离</div>
            <div
              :class="
                store.liveCoG.offsetZRatio <= store.constraints.cogSafeZRatio
                  ? 'text-emerald-300 font-semibold'
                  : 'text-rose-400 font-semibold'
              "
            >
              {{ (store.liveCoG.offsetZRatio * 100).toFixed(1) }}%
            </div>
            <div class="text-slate-500 text-[9px]">{{ store.liveCoG.z }}mm</div>
          </div>

          <div class="bg-[#090e19] border border-slate-800 rounded px-2 py-1.5">
            <div class="text-slate-500">重心高 Y</div>
            <div class="text-cyan-300 font-semibold">
              {{
                Math.round((store.liveCoG.y / store.container.heightMm) * 100)
              }}%
            </div>
            <div class="text-slate-500 text-[9px]">{{ store.liveCoG.y }}mm</div>
          </div>
        </div>
      </section>

      <!-- 3. Unplaced Count Summary Card -->
      <section class="bg-[#111827] border border-slate-800/90 rounded-lg p-3 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
            <AlertTriangle
              :class="[
                'w-3.5 h-3.5',
                store.currentResult.unplaced.length > 0
                  ? 'text-rose-400'
                  : 'text-emerald-400',
              ]"
            />
            <span>未装件汇总</span>
          </span>
          <span
            :class="[
              'font-mono text-[10px] px-1.5 py-0.5 rounded',
              store.currentResult.unplaced.length > 0
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-emerald-500/15 text-emerald-300',
            ]"
          >
            {{ store.currentResult.unplaced.length }} 件未装
          </span>
        </div>

        <div
          v-if="store.currentResult.unplaced.length === 0"
          class="bg-emerald-950/25 border border-emerald-500/30 rounded-md px-3 py-2.5 flex items-center gap-2 text-xs text-emerald-200"
        >
          <CheckCircle2 class="w-4 h-4 text-emerald-400 shrink-0" />
          <span>当前算法已 100% 合规装入全部 {{ store.currentResult.metrics.totalItems }} 件货物</span>
        </div>

        <div v-else class="flex flex-wrap gap-1.5">
          <span
            v-for="[reason, count] in unplacedSummary"
            :key="reason"
            :class="[
              'text-[10px] font-medium px-2 py-0.5 rounded-full border font-mono',
              REASON_META[reason].badgeClass,
            ]"
          >
            {{ REASON_META[reason].label }} ×{{ count }}
          </span>
        </div>
      </section>

      <!-- 4. Milestone 3 Reserved Extension Slots (ECharts & Diagnostic Drill-down) -->
      <section
        class="bg-[#0d1320]/70 border border-dashed border-slate-800 rounded-lg p-3 space-y-1.5 text-[11px] text-slate-500"
      >
        <div class="flex items-center gap-1.5 text-slate-400 font-medium">
          <Layers class="w-3.5 h-3.5 text-slate-500" />
          <span>Milestone 3 预留扩展区</span>
        </div>
        <p class="text-[10px] leading-relaxed">
          下一阶段将在此分区挂载 ECharts 多维利用率/重心偏载仪表盘、未装件逐件根因诊断明细列表及 BOM（CSV / JSON）导出工作流。
        </p>
      </section>
    </div>
  </aside>
</template>
