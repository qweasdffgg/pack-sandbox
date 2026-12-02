<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Crosshair,
  PanelRightClose,
} from 'lucide-vue-next'
import type {
  CoGReport,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
  UnplacedReason,
} from '../types/packing'
import { computeCoGReport } from '../engine/geometry'

const props = defineProps<{
  container: ContainerSpec
  constraints: PackingConstraints
  primaryResult: PackingResult
  extremePointResult: PackingResult
  layerBaselineResult: PackingResult
  visibleStep: number
}>()

const emit = defineEmits<{
  (e: 'collapse'): void
}>()

const compareChartEl = ref<HTMLElement | null>(null)
const cogChartEl = ref<HTMLElement | null>(null)
const activeFilter = ref<UnplacedReason | 'ALL'>('ALL')

let compareChart: echarts.ECharts | null = null
let cogChart: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null

const REASON_META: Record<
  UnplacedReason,
  { label: string; chip: string; border: string }
> = {
  OVER_DIMENSION: {
    label: '尺寸超限',
    chip: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    border: 'border-rose-500/35',
  },
  OVER_WEIGHT: {
    label: '整车超重',
    chip: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    border: 'border-orange-500/35',
  },
  NO_SUPPORT: {
    label: '支撑不足',
    chip: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    border: 'border-amber-500/35',
  },
  FRAGILITY_OR_LOAD: {
    label: '易碎/超压',
    chip: 'bg-pink-500/20 text-pink-300 border-pink-500/40',
    border: 'border-pink-500/35',
  },
  NO_SPACE: {
    label: '空间不足',
    chip: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    border: 'border-sky-500/35',
  },
}

const liveCoG = computed<CoGReport>(() => {
  const list = props.primaryResult.placements
  if (props.visibleStep >= list.length) return props.primaryResult.metrics.cog
  return computeCoGReport(
    list.slice(0, props.visibleStep),
    props.container,
    props.constraints
  )
})

const reasonCounts = computed(() => {
  const map = new Map<UnplacedReason, number>()
  for (const u of props.primaryResult.unplaced) {
    map.set(u.reason, (map.get(u.reason) ?? 0) + 1)
  }
  return Array.from(map.entries())
})

const filteredUnplaced = computed(() => {
  if (activeFilter.value === 'ALL') return props.primaryResult.unplaced
  return props.primaryResult.unplaced.filter(
    (u) => u.reason === activeFilter.value
  )
})

function updateCompareChart() {
  if (!compareChart) return
  const ep = props.extremePointResult.metrics
  const ly = props.layerBaselineResult.metrics

  compareChart.setOption({
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: '#0f172a',
      borderColor: '#334155',
      textStyle: { color: '#e2e8f0', fontSize: 11 },
      valueFormatter: (v: unknown) => `${Number(v).toFixed(1)}%`,
    },
    legend: {
      top: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 8,
      textStyle: { color: '#94a3b8', fontSize: 10 },
      data: ['极点法', '层砌基线'],
    },
    grid: { left: 34, right: 10, top: 30, bottom: 22 },
    xAxis: {
      type: 'category',
      data: ['装车覆盖率', '空间利用率', '载重利用率'],
      axisLine: { lineStyle: { color: '#334155' } },
      axisLabel: { color: '#94a3b8', fontSize: 10 },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 100,
      interval: 25,
      axisLabel: { color: '#64748b', fontSize: 10, formatter: '{value}%' },
      splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
    },
    series: [
      {
        name: '极点法',
        type: 'bar',
        barMaxWidth: 18,
        itemStyle: { color: '#06b6d4', borderRadius: [3, 3, 0, 0] },
        label: {
          show: true,
          position: 'top',
          color: '#67e8f9',
          fontSize: 9,
          fontFamily: 'JetBrains Mono',
          formatter: ({ value }: { value: number }) => `${value.toFixed(0)}%`,
        },
        data: [
          Math.round(ep.loadRate * 1000) / 10,
          Math.round(ep.volumeUtilization * 1000) / 10,
          Math.round(ep.weightUtilization * 1000) / 10,
        ],
      },
      {
        name: '层砌基线',
        type: 'bar',
        barMaxWidth: 18,
        itemStyle: { color: '#f59e0b', borderRadius: [3, 3, 0, 0] },
        label: {
          show: true,
          position: 'top',
          color: '#fcd34d',
          fontSize: 9,
          fontFamily: 'JetBrains Mono',
          formatter: ({ value }: { value: number }) => `${value.toFixed(0)}%`,
        },
        data: [
          Math.round(ly.loadRate * 1000) / 10,
          Math.round(ly.volumeUtilization * 1000) / 10,
          Math.round(ly.weightUtilization * 1000) / 10,
        ],
      },
    ],
  })
}

function updateCoGChart() {
  if (!cogChart) return
  const cog = liveCoG.value
  const L = props.container.lengthMm
  const W = props.container.widthMm

  // Signed percentage offsets relative to geometric center (L/2, W/2)
  const relX = Math.round(((cog.x - L / 2) / Math.max(1, L / 2)) * 1000) / 10
  const relZ = Math.round(((cog.z - W / 2) / Math.max(1, W / 2)) * 1000) / 10
  const safeX = Math.round(props.constraints.cogSafeXRatio * 1000) / 10
  const safeZ = Math.round(props.constraints.cogSafeZRatio * 1000) / 10
  const dotColor = cog.isBalanced ? '#10B981' : '#EF4444'

  cogChart.setOption({
    backgroundColor: '#090f1c',
    grid: { left: 36, right: 14, top: 14, bottom: 22 },
    tooltip: {
      trigger: 'item',
      backgroundColor: '#0f172a',
      borderColor: '#334155',
      textStyle: { color: '#e2e8f0', fontSize: 11 },
      formatter: () =>
        `重心坐标: (${cog.x}, ${cog.y}, ${cog.z}) mm<br/>X 偏离: ${relX >= 0 ? '+' : ''}${relX}% (安全 ±${safeX}%)<br/>Z 偏离: ${relZ >= 0 ? '+' : ''}${relZ}% (安全 ±${safeZ}%)`,
    },
    xAxis: {
      type: 'value',
      min: -50,
      max: 50,
      interval: 25,
      axisLine: { lineStyle: { color: '#334155' } },
      axisLabel: { color: '#64748b', fontSize: 9, formatter: '{value}%' },
      splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
    },
    yAxis: {
      type: 'value',
      min: -50,
      max: 50,
      interval: 25,
      axisLine: { lineStyle: { color: '#334155' } },
      axisLabel: { color: '#64748b', fontSize: 9, formatter: '{value}%' },
      splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
    },
    series: [
      {
        type: 'scatter',
        symbolSize: 12,
        data: [[relX, relZ]],
        itemStyle: {
          color: dotColor,
          shadowBlur: 10,
          shadowColor: dotColor,
          borderColor: '#0f172a',
          borderWidth: 1.5,
        },
        markArea: {
          silent: true,
          itemStyle: {
            color: cog.isBalanced
              ? 'rgba(16, 185, 129, 0.14)'
              : 'rgba(239, 68, 68, 0.12)',
            borderColor: dotColor,
            borderWidth: 1,
            borderType: 'dashed',
          },
          data: [[{ xAxis: -safeX, yAxis: -safeZ }, { xAxis: safeX, yAxis: safeZ }]],
        },
        markLine: {
          silent: true,
          symbol: 'none',
          label: { show: false },
          lineStyle: { color: '#475569', type: 'dotted', width: 1 },
          data: [{ xAxis: 0 }, { yAxis: 0 }],
        },
      },
    ],
  })
}

onMounted(() => {
  if (compareChartEl.value) {
    compareChart = echarts.init(compareChartEl.value)
    updateCompareChart()
  }
  if (cogChartEl.value) {
    cogChart = echarts.init(cogChartEl.value)
    updateCoGChart()
  }

  resizeObserver = new ResizeObserver(() => {
    compareChart?.resize()
    cogChart?.resize()
  })
  if (compareChartEl.value) resizeObserver.observe(compareChartEl.value)
  if (cogChartEl.value) resizeObserver.observe(cogChartEl.value)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  compareChart?.dispose()
  cogChart?.dispose()
})

watch(
  () => [props.extremePointResult, props.layerBaselineResult],
  () => updateCompareChart()
)

watch(
  () => [liveCoG.value, props.constraints, props.container],
  () => updateCoGChart(),
  { deep: true }
)

watch(
  () => props.primaryResult,
  () => {
    activeFilter.value = 'ALL'
  }
)
</script>

<template>
  <aside
    class="w-[296px] min-[1440px]:w-[340px] shrink-0 bg-[#0b111e] border-l border-slate-800/90 flex flex-col h-full overflow-hidden select-none"
  >
    <!-- Panel Header -->
    <div
      class="flex items-center justify-between px-3 py-2 bg-[#080d17] border-b border-slate-800/80 shrink-0"
    >
      <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
        <BarChart3 class="w-3.5 h-3.5 text-cyan-400" />
        <span>工程分析与诊断面板</span>
      </div>
      <div class="flex items-center gap-2">
        <span class="font-mono text-[10px] text-slate-400">
          {{ primaryResult.metrics.computeTimeMs }}ms
        </span>
        <button
          type="button"
          @click="emit('collapse')"
          title="折叠右侧分析栏"
          class="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <PanelRightClose class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <!-- Scrollable Analysis Content -->
    <div class="flex-1 overflow-y-auto p-2.5 space-y-2.5">
      <!-- 1. ECharts Dual-Algorithm Comparison Chart -->
      <section class="bg-[#11192b] border border-slate-800 rounded-lg p-2.5">
        <div class="flex items-center justify-between mb-1">
          <span class="text-[11px] font-semibold text-slate-200">
            空间 / 载重 / 双算法实时对比
          </span>
          <span class="font-mono text-[10px] text-cyan-400">
            EP {{ extremePointResult.metrics.computeTimeMs }}ms · Layer
            {{ layerBaselineResult.metrics.computeTimeMs }}ms
          </span>
        </div>
        <div ref="compareChartEl" class="w-full h-[152px]" />
      </section>

      <!-- 2. ECharts 3D CoG X/Z Balance Target Panel -->
      <section class="bg-[#11192b] border border-slate-800 rounded-lg p-2.5 space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-semibold text-slate-200 flex items-center gap-1">
            <Crosshair class="w-3.5 h-3.5 text-emerald-400" />
            <span>三维重心 X / Z 偏载仪表盘</span>
          </span>
          <span
            :class="[
              'text-[10px] font-mono px-1.5 py-0.5 rounded border',
              liveCoG.isBalanced
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : 'bg-rose-500/15 text-rose-300 border-rose-500/40',
            ]"
          >
            {{ liveCoG.isBalanced ? '平衡合规' : '偏载超限' }}
          </span>
        </div>

        <div ref="cogChartEl" class="w-full h-[142px] rounded border border-slate-800/80" />

        <div class="grid grid-cols-3 gap-1.5 font-mono text-[10px] pt-0.5">
          <div class="bg-slate-950/70 border border-slate-800/80 rounded px-2 py-1">
            <div class="text-slate-500">X 偏离 (≤{{ Math.round(constraints.cogSafeXRatio * 100) }}%)</div>
            <div
              :class="
                liveCoG.offsetXRatio <= constraints.cogSafeXRatio
                  ? 'text-emerald-300 font-semibold'
                  : 'text-rose-400 font-semibold'
              "
            >
              {{ (liveCoG.offsetXRatio * 100).toFixed(1) }}% · {{ liveCoG.x }}mm
            </div>
          </div>
          <div class="bg-slate-950/70 border border-slate-800/80 rounded px-2 py-1">
            <div class="text-slate-500">Z 偏离 (≤{{ Math.round(constraints.cogSafeZRatio * 100) }}%)</div>
            <div
              :class="
                liveCoG.offsetZRatio <= constraints.cogSafeZRatio
                  ? 'text-emerald-300 font-semibold'
                  : 'text-rose-400 font-semibold'
              "
            >
              {{ (liveCoG.offsetZRatio * 100).toFixed(1) }}% · {{ liveCoG.z }}mm
            </div>
          </div>
          <div class="bg-slate-950/70 border border-slate-800/80 rounded px-2 py-1">
            <div class="text-slate-500">重心高度 Y</div>
            <div class="text-cyan-300 font-semibold">
              {{ liveCoG.y }}mm ({{ Math.round((liveCoG.y / container.heightMm) * 100) }}%)
            </div>
          </div>
        </div>
      </section>

      <!-- 3. Categorized Unplaced Item Diagnostics List -->
      <section class="bg-[#11192b] border border-slate-800 rounded-lg p-2.5 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
            <AlertTriangle
              :class="[
                'w-3.5 h-3.5',
                primaryResult.unplaced.length > 0
                  ? 'text-rose-400'
                  : 'text-emerald-400',
              ]"
            />
            <span>未装件异常诊断列表</span>
          </span>
          <span
            :class="[
              'font-mono text-[10px] px-1.5 py-0.5 rounded',
              primaryResult.unplaced.length > 0
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-emerald-500/15 text-emerald-300',
            ]"
          >
            {{ primaryResult.unplaced.length }} 件未装
          </span>
        </div>

        <div
          v-if="primaryResult.unplaced.length === 0"
          class="bg-emerald-950/25 border border-emerald-500/30 rounded-md p-3 text-center space-y-1"
        >
          <CheckCircle2 class="w-5 h-5 text-emerald-400 mx-auto" />
          <div class="text-xs font-medium text-emerald-200">
            全部 {{ primaryResult.metrics.totalItems }} 件货物已 100% 装入
          </div>
          <p class="text-[10px] text-slate-400">
            所有物理约束（支撑比、易碎防压、承重与限载）均合规通过
          </p>
        </div>

        <template v-else>
          <!-- Reason Filter Pills -->
          <div class="flex flex-wrap gap-1">
            <button
              type="button"
              @click="activeFilter = 'ALL'"
              :class="[
                'text-[10px] px-2 py-0.5 rounded-full border cursor-pointer',
                activeFilter === 'ALL'
                  ? 'bg-slate-700 text-white border-slate-500'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200',
              ]"
            >
              全部 ({{ primaryResult.unplaced.length }})
            </button>
            <button
              v-for="[reason, count] in reasonCounts"
              :key="reason"
              type="button"
              @click="activeFilter = reason"
              :class="[
                'text-[10px] px-2 py-0.5 rounded-full border cursor-pointer transition-opacity',
                REASON_META[reason].chip,
                activeFilter !== 'ALL' && activeFilter !== reason
                  ? 'opacity-45'
                  : 'opacity-100',
              ]"
            >
              {{ REASON_META[reason].label }} ×{{ count }}
            </button>
          </div>

          <!-- Diagnostic Cards -->
          <div class="space-y-1.5 max-h-[260px] overflow-y-auto pr-0.5">
            <div
              v-for="item in filteredUnplaced"
              :key="item.itemId"
              :class="[
                'bg-[#0d1525] border rounded-md p-2 space-y-1 text-[11px]',
                REASON_META[item.reason].border,
              ]"
            >
              <div class="flex items-center justify-between gap-1.5">
                <span class="font-semibold text-slate-100 truncate">
                  {{ item.name }}
                  <span class="font-mono text-[10px] text-slate-400">
                    ({{ item.itemId }})
                  </span>
                </span>
                <span
                  :class="[
                    'text-[9px] font-semibold px-1.5 py-0.5 rounded border shrink-0',
                    REASON_META[item.reason].chip,
                  ]"
                >
                  {{ REASON_META[item.reason].label }}
                </span>
              </div>
              <div class="font-mono text-[10px] text-slate-400">
                {{ item.lengthMm }}×{{ item.widthMm }}×{{ item.heightMm }}mm ·
                {{ item.weightKg }}kg
              </div>
              <p class="text-[10px] text-slate-300 leading-relaxed">
                {{ item.detail }}
              </p>
            </div>
          </div>
        </template>
      </section>
    </div>
  </aside>
</template>
