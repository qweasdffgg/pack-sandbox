<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { echarts } from '../../utils/echarts'
import type { SeriesOption } from '../../utils/echarts'
import { AlertCircle, Sparkles } from 'lucide-vue-next'
import { usePackingStore } from '../../stores/packingStore'

const store = usePackingStore()
const chartRef = ref<HTMLElement | null>(null)
let chart: echarts.ECharts | null = null
let ro: ResizeObserver | null = null

const ly = computed(() => store.layerBaselineResult.metrics)
const ep = computed(() => store.extremePointResult.metrics)
const sa = computed(() => store.validAnnealingResult?.metrics ?? null)

const coverageWarning = computed<string | null>(() => {
  const counts = [ly.value.loadedItems, ep.value.loadedItems]
  if (sa.value) counts.push(sa.value.loadedItems)
  const minLoaded = Math.min(...counts)
  const maxLoaded = Math.max(...counts)
  if (minLoaded === maxLoaded) return null

  if (sa.value && sa.value.loadedItems > ep.value.loadedItems) {
    const diffEp = sa.value.loadedItems - ep.value.loadedItems
    const diffLy = sa.value.loadedItems - ly.value.loadedItems
    return `退火寻优较极点法多装 ${diffEp} 件（较层砌多装 ${diffLy} 件），对比空间利用率时需结合装车率`
  }

  const diff = ep.value.loadedItems - ly.value.loadedItems
  if (diff > 0) {
    return `极点法多装 ${diff} 件（${(ep.value.loadRate * 100).toFixed(1)}% vs ${(ly.value.loadRate * 100).toFixed(1)}%），对比空间利用率时需结合装车率`
  }
  return `层砌基线多装 ${Math.abs(diff)} 件，对比空间利用率时需结合装车率`
})

function renderChart() {
  if (!chart) return

  const lyData = [
    Math.round(ly.value.loadRate * 1000) / 10,
    Math.round(ly.value.volumeUtilization * 1000) / 10,
    Math.round(ly.value.weightUtilization * 1000) / 10,
  ]
  const epData = [
    Math.round(ep.value.loadRate * 1000) / 10,
    Math.round(ep.value.volumeUtilization * 1000) / 10,
    Math.round(ep.value.weightUtilization * 1000) / 10,
  ]

  const hasSa = Boolean(sa.value)
  const legendData = hasSa
    ? ['层砌基线', '极点法', '退火寻优']
    : ['层砌基线', '极点法']

  // Consistent integer-rounded bar labels with generous barGap prevent collisions on 296-340px panels
  // while tooltips always display full 1-decimal precision (e.g., 56.5%).
  const barWidth = hasSa ? 12 : 18
  const barGap = hasSa ? '36%' : '26%'
  const labelFontSize = hasSa ? 8.5 : 9
  const formatBarLabel = ({ value }: { value: unknown }) =>
    `${Math.round(Number(value))}%`

  const series: SeriesOption[] = [
    {
      name: '层砌基线',
      type: 'bar',
      barMaxWidth: barWidth,
      barGap,
      barCategoryGap: hasSa ? '22%' : '28%',
      itemStyle: { color: '#f59e0b', borderRadius: [3, 3, 0, 0] },
      label: {
        show: true,
        position: 'top',
        distance: 3,
        color: '#fcd34d',
        fontSize: labelFontSize,
        fontFamily: 'JetBrains Mono, monospace',
        formatter: formatBarLabel,
      },
      labelLayout: { moveOverlap: 'shiftY' },
      data: lyData,
    },
    {
      name: '极点法',
      type: 'bar',
      barMaxWidth: barWidth,
      barGap,
      barCategoryGap: hasSa ? '22%' : '28%',
      itemStyle: { color: '#06b6d4', borderRadius: [3, 3, 0, 0] },
      label: {
        show: true,
        position: 'top',
        distance: 3,
        color: '#67e8f9',
        fontSize: labelFontSize,
        fontFamily: 'JetBrains Mono, monospace',
        formatter: formatBarLabel,
      },
      labelLayout: { moveOverlap: 'shiftY' },
      data: epData,
    },
  ]

  if (sa.value) {
    series.push({
      name: '退火寻优',
      type: 'bar',
      barMaxWidth: barWidth,
      barGap,
      barCategoryGap: '22%',
      itemStyle: { color: '#a855f7', borderRadius: [3, 3, 0, 0] },
      label: {
        show: true,
        position: 'top',
        distance: 3,
        color: '#d8b4fe',
        fontSize: labelFontSize,
        fontFamily: 'JetBrains Mono, monospace',
        formatter: formatBarLabel,
      },
      labelLayout: { moveOverlap: 'shiftY' },
      data: [
        Math.round(sa.value.loadRate * 1000) / 10,
        Math.round(sa.value.volumeUtilization * 1000) / 10,
        Math.round(sa.value.weightUtilization * 1000) / 10,
      ],
    })
  }

  chart.setOption(
    {
      backgroundColor: 'transparent',
      animationDuration: 280,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0b1220',
        borderColor: '#334155',
        textStyle: {
          color: '#e2e8f0',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
        valueFormatter: (val: unknown) => `${Number(val).toFixed(1)}%`,
      },
      legend: {
        top: 0,
        right: 2,
        itemWidth: 9,
        itemHeight: 8,
        textStyle: { color: '#cbd5e1', fontSize: 10 },
        data: legendData,
      },
      grid: { left: 34, right: 8, top: 28, bottom: 20 },
      xAxis: {
        type: 'category',
        data: ['装车率', '空间利用率', '载重比'],
        axisLine: { lineStyle: { color: '#334155' } },
        axisTick: { show: false },
        axisLabel: { color: '#cbd5e1', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 115,
        interval: 25,
        axisLabel: {
          color: '#94a3b8',
          fontSize: 9.5,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (v: number) => (v <= 100 ? `${v}%` : ''),
        },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      series,
    },
    true
  )
}

onMounted(() => {
  if (!chartRef.value) return
  chart = echarts.init(chartRef.value)
  renderChart()

  ro = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (!entry || !chart) return
    const { width, height } = entry.contentRect
    if (width > 10 && height > 10) {
      chart.resize()
    }
  })
  ro.observe(chartRef.value)
})

onBeforeUnmount(() => {
  ro?.disconnect()
  ro = null
  chart?.dispose()
  chart = null
})

watch([ly, ep, sa], () => {
  renderChart()
})
</script>

<template>
  <section class="bg-[#111827] border border-slate-800/90 rounded-lg p-2.5 space-y-2">
    <div class="flex items-center justify-between">
      <span class="text-xs font-semibold text-slate-100">
        {{ sa ? '三算法核心指标对比' : '双算法核心指标对比' }}
      </span>
      <span class="font-mono text-[10px] text-slate-400">
        EP {{ ep.computeTimeMs }}ms · Layer {{ ly.computeTimeMs }}ms
      </span>
    </div>

    <!-- Coverage Difference Alert Strip -->
    <div
      v-if="coverageWarning"
      class="flex items-start gap-1.5 px-2.5 py-1.5 rounded-md bg-amber-500/12 border border-amber-500/35 text-[10px] text-amber-200 leading-snug"
    >
      <AlertCircle class="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
      <span>{{ coverageWarning }}</span>
    </div>

    <div ref="chartRef" class="w-full h-[136px] min-[1440px]:h-[166px]" />

    <!-- Quick 2/3-Tier Switch Strip -->
    <div class="grid grid-cols-3 gap-1 pt-1 border-t border-slate-800/80 font-mono text-[10px]">
      <button
        type="button"
        @click="store.setAlgorithm('layer-baseline')"
        :class="[
          'px-1.5 py-1 rounded border text-left transition-colors cursor-pointer',
          store.activeAlgorithm === 'layer-baseline'
            ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
            : 'bg-[#0a101d] border-slate-800 text-slate-400 hover:text-slate-200',
        ]"
      >
        <div class="font-sans font-semibold text-[10px]">层砌基线</div>
        <div>{{ ly.loadedItems }}/{{ ly.totalItems }} · {{ (ly.volumeUtilization * 100).toFixed(1) }}%</div>
      </button>

      <button
        type="button"
        @click="store.setAlgorithm('extreme-point')"
        :class="[
          'px-1.5 py-1 rounded border text-left transition-colors cursor-pointer',
          store.activeAlgorithm === 'extreme-point'
            ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-200'
            : 'bg-[#0a101d] border-slate-800 text-slate-400 hover:text-slate-200',
        ]"
      >
        <div class="font-sans font-semibold text-[10px]">极点法</div>
        <div>{{ ep.loadedItems }}/{{ ep.totalItems }} · {{ (ep.volumeUtilization * 100).toFixed(1) }}%</div>
      </button>

      <button
        type="button"
        @click="store.setAlgorithm('ep-annealing')"
        :class="[
          'px-1.5 py-1 rounded border text-left transition-colors cursor-pointer',
          store.activeAlgorithm === 'ep-annealing'
            ? 'bg-violet-500/20 border-violet-400/55 text-violet-200'
            : sa
              ? 'bg-[#0a101d] border-violet-500/30 text-violet-300 hover:border-violet-400/50'
              : 'bg-[#0a101d] border-slate-800 text-slate-400 hover:text-violet-300',
        ]"
      >
        <div class="font-sans font-semibold text-[10px] flex items-center gap-0.5">
          <Sparkles class="w-2.5 h-2.5 text-violet-400" />
          <span>退火寻优</span>
        </div>
        <div v-if="sa">
          {{ sa.loadedItems }}/{{ sa.totalItems }} · {{ (sa.volumeUtilization * 100).toFixed(1) }}%
        </div>
        <div v-else class="font-sans text-[9px] text-violet-400/90">
          {{ store.annealingStale ? '已过期·点击重算' : '点击运行 1.5s' }}
        </div>
      </button>
    </div>
  </section>
</template>
