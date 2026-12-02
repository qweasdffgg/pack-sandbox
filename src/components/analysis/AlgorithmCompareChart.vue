<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import { AlertCircle } from 'lucide-vue-next'
import { usePackingStore } from '../../stores/packingStore'

const store = usePackingStore()
const chartRef = ref<HTMLElement | null>(null)
let chart: echarts.ECharts | null = null
let ro: ResizeObserver | null = null

const ep = computed(() => store.extremePointResult.metrics)
const ly = computed(() => store.layerBaselineResult.metrics)

const coverageWarning = computed<string | null>(() => {
  const diff = ep.value.loadedItems - ly.value.loadedItems
  if (diff === 0) return null
  if (diff > 0) {
    return `极点法多装 ${diff} 件（${(ep.value.loadRate * 100).toFixed(1)}% vs ${(ly.value.loadRate * 100).toFixed(1)}%），对比空间利用率时需结合装车率`
  }
  return `层砌基线多装 ${Math.abs(diff)} 件（${(ly.value.loadRate * 100).toFixed(1)}% vs ${(ep.value.loadRate * 100).toFixed(1)}%），对比空间利用率时需结合装车率`
})

function renderChart() {
  if (!chart) return
  const epData = [
    Math.round(ep.value.loadRate * 1000) / 10,
    Math.round(ep.value.volumeUtilization * 1000) / 10,
    Math.round(ep.value.weightUtilization * 1000) / 10,
  ]
  const lyData = [
    Math.round(ly.value.loadRate * 1000) / 10,
    Math.round(ly.value.volumeUtilization * 1000) / 10,
    Math.round(ly.value.weightUtilization * 1000) / 10,
  ]

  chart.setOption({
    backgroundColor: 'transparent',
    animationDuration: 320,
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
      itemWidth: 10,
      itemHeight: 8,
      textStyle: { color: '#94a3b8', fontSize: 10 },
      data: ['极点法', '层砌基线'],
    },
    grid: { left: 36, right: 10, top: 28, bottom: 22 },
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
      max: 100,
      interval: 25,
      axisLabel: {
        color: '#64748b',
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
        formatter: '{value}%',
      },
      splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
    },
    series: [
      {
        name: '极点法',
        type: 'bar',
        barMaxWidth: 20,
        itemStyle: {
          color: '#06b6d4',
          borderRadius: [3, 3, 0, 0],
        },
        label: {
          show: true,
          position: 'top',
          color: '#67e8f9',
          fontSize: 9.5,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: ({ value }: { value: number }) => `${value.toFixed(1)}%`,
        },
        data: epData,
      },
      {
        name: '层砌基线',
        type: 'bar',
        barMaxWidth: 20,
        itemStyle: {
          color: '#f59e0b',
          borderRadius: [3, 3, 0, 0],
        },
        label: {
          show: true,
          position: 'top',
          color: '#fcd34d',
          fontSize: 9.5,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: ({ value }: { value: number }) => `${value.toFixed(1)}%`,
        },
        data: lyData,
      },
    ],
  })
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

watch([ep, ly], () => {
  renderChart()
})
</script>

<template>
  <section class="bg-[#111827] border border-slate-800/90 rounded-lg p-2.5 space-y-2">
    <div class="flex items-center justify-between">
      <span class="text-xs font-semibold text-slate-100">
        双算法核心指标对比
      </span>
      <span class="font-mono text-[10px] text-slate-400">
        EP {{ ep.computeTimeMs }}ms · Layer {{ ly.computeTimeMs }}ms
      </span>
    </div>

    <!-- Coverage Difference Alert Strip (Required when loadedItems differ) -->
    <div
      v-if="coverageWarning"
      class="flex items-start gap-1.5 px-2.5 py-1.5 rounded-md bg-amber-500/12 border border-amber-500/35 text-[10px] text-amber-200 leading-snug"
    >
      <AlertCircle class="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
      <span>{{ coverageWarning }}</span>
    </div>

    <div ref="chartRef" class="w-full h-[168px]" />

    <!-- Quick Algo Switch Strip -->
    <div class="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800/80 font-mono text-[10px]">
      <button
        type="button"
        @click="store.setAlgorithm('extreme-point')"
        :class="[
          'px-2 py-1 rounded border text-left transition-colors cursor-pointer',
          store.activeAlgorithm === 'extreme-point'
            ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-200'
            : 'bg-[#0a101d] border-slate-800 text-slate-400 hover:text-slate-200',
        ]"
      >
        <div class="font-sans font-semibold text-[10px]">极点法</div>
        <div>{{ ep.loadedItems }}/{{ ep.totalItems }}件 · {{ (ep.volumeUtilization * 100).toFixed(1) }}%</div>
      </button>
      <button
        type="button"
        @click="store.setAlgorithm('layer-baseline')"
        :class="[
          'px-2 py-1 rounded border text-left transition-colors cursor-pointer',
          store.activeAlgorithm === 'layer-baseline'
            ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
            : 'bg-[#0a101d] border-slate-800 text-slate-400 hover:text-slate-200',
        ]"
      >
        <div class="font-sans font-semibold text-[10px]">层砌基线</div>
        <div>{{ ly.loadedItems }}/{{ ly.totalItems }}件 · {{ (ly.volumeUtilization * 100).toFixed(1) }}%</div>
      </button>
    </div>
  </section>
</template>
