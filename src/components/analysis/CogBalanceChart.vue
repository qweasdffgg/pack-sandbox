<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { echarts } from '../../utils/echarts'
import type { SeriesOption } from '../../utils/echarts'
import { Crosshair } from 'lucide-vue-next'
import { usePackingStore } from '../../stores/packingStore'

const store = usePackingStore()
const chartRef = ref<HTMLElement | null>(null)
let chart: echarts.ECharts | null = null
let ro: ResizeObserver | null = null

const liveCoG = computed(() => store.liveCoG)
const epCoG = computed(() => store.extremePointResult.metrics.cog)
const lyCoG = computed(() => store.layerBaselineResult.metrics.cog)
const saCoG = computed(() => store.validAnnealingResult?.metrics.cog ?? null)

function renderChart() {
  if (!chart) return
  const L = store.container.lengthMm
  const W = store.container.widthMm
  const halfL = L / 2
  const halfW = W / 2

  const safeXMin = Math.round(halfL * (1 - store.constraints.cogSafeXRatio))
  const safeXMax = Math.round(halfL * (1 + store.constraints.cogSafeXRatio))
  const safeZMin = Math.round(halfW * (1 - store.constraints.cogSafeZRatio))
  const safeZMax = Math.round(halfW * (1 + store.constraints.cogSafeZRatio))

  const cur = liveCoG.value
  const curColor = cur.isBalanced ? '#10B981' : '#EF4444'

  const series: SeriesOption[] = []

  // Reference hollow markers for non-active algorithms
  if (store.activeAlgorithm !== 'layer-baseline') {
    series.push({
      name: '层砌基线终态重心',
      type: 'scatter',
      symbol: 'emptyCircle',
      symbolSize: 9,
      data: [[lyCoG.value.x, lyCoG.value.z]],
      itemStyle: {
        color: 'transparent',
        borderColor: 'rgba(245, 158, 11, 0.75)',
        borderWidth: 1.8,
      },
      z: 3,
    })
  }

  if (store.activeAlgorithm !== 'extreme-point') {
    series.push({
      name: '极点法终态重心',
      type: 'scatter',
      symbol: 'emptyCircle',
      symbolSize: 10,
      data: [[epCoG.value.x, epCoG.value.z]],
      itemStyle: {
        color: 'transparent',
        borderColor: 'rgba(6, 182, 212, 0.8)',
        borderWidth: 2,
      },
      z: 4,
    })
  }

  if (saCoG.value && store.activeAlgorithm !== 'ep-annealing') {
    series.push({
      name: '退火寻优终态重心',
      type: 'scatter',
      symbol: 'diamond',
      symbolSize: 10,
      data: [[saCoG.value.x, saCoG.value.z]],
      itemStyle: {
        color: 'rgba(168, 85, 247, 0.35)',
        borderColor: '#c084fc',
        borderWidth: 1.8,
      },
      z: 5,
    })
  }

  // Active live CoG solid glowing point + safe zone + center crosshairs
  series.push({
    name: '当前动态重心',
    type: 'scatter',
    symbolSize: 12,
    data: store.currentStep > 0 ? [[cur.x, cur.z]] : [],
    itemStyle: {
      color: curColor,
      shadowBlur: 12,
      shadowColor: curColor,
      borderColor: '#0b111e',
      borderWidth: 1.5,
    },
    markArea: {
      silent: true,
      itemStyle: {
        color: 'rgba(16, 185, 129, 0.13)',
        borderColor: '#10B981',
        borderWidth: 1.2,
        borderType: 'dashed',
      },
      data: [
        [
          { xAxis: safeXMin, yAxis: safeZMin },
          { xAxis: safeXMax, yAxis: safeZMax },
        ],
      ],
    },
    markLine: {
      silent: true,
      symbol: 'none',
      label: { show: false },
      lineStyle: { color: '#475569', type: 'dotted', width: 1 },
      data: [{ xAxis: halfL }, { yAxis: halfW }],
    },
    z: 6,
  })

  chart.setOption(
    {
      backgroundColor: '#090e1a',
      animationDuration: 220,
      grid: { left: 38, right: 14, top: 24, bottom: 26 },
      tooltip: {
        trigger: 'item',
        backgroundColor: '#0b1220',
        borderColor: '#334155',
        textStyle: {
          color: '#e2e8f0',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
        formatter: (params: { seriesName: string }) => {
          const target =
            params.seriesName === '当前动态重心'
              ? cur
              : params.seriesName === '退火寻优终态重心' && saCoG.value
                ? saCoG.value
                : params.seriesName === '极点法终态重心'
                  ? epCoG.value
                  : lyCoG.value
          return `<strong>${params.seriesName}</strong><br/>坐标: (${target.x}, ${target.y}, ${target.z}) mm<br/>ΔX: ${(target.offsetXRatio * 100).toFixed(1)}% · ΔZ: ${(target.offsetZRatio * 100).toFixed(1)}%`
        },
      },
      graphic: [
        {
          type: 'text',
          left: 44,
          top: 6,
          style: {
            text: '◀ 车头 (0mm)',
            fill: '#64748b',
            font: '500 9.5px Inter, sans-serif',
          },
        },
        {
          type: 'text',
          right: 18,
          top: 6,
          style: {
            text: `车门 (${L}mm) ▶`,
            fill: '#f59e0b',
            font: '600 9.5px Inter, sans-serif',
          },
        },
      ],
      xAxis: {
        type: 'value',
        min: 0,
        max: L,
        splitNumber: 4,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: {
          color: '#64748b',
          fontSize: 9,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (v: number) => `${(v / 1000).toFixed(1)}m`,
        },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: W,
        splitNumber: 4,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: {
          color: '#64748b',
          fontSize: 9,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (v: number) => `${(v / 1000).toFixed(1)}m`,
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

watch(
  () => [
    liveCoG.value,
    epCoG.value,
    lyCoG.value,
    saCoG.value,
    store.container,
    store.constraints,
    store.activeAlgorithm,
    store.currentStep,
  ],
  () => renderChart(),
  { deep: true }
)
</script>

<template>
  <section class="bg-[#111827] border border-slate-800/90 rounded-lg p-2.5 space-y-2">
    <div class="flex items-center justify-between">
      <span class="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
        <Crosshair class="w-3.5 h-3.5 text-emerald-400" />
        <span>货厢顶视重心靶图 (X × Z)</span>
      </span>
      <span
        :class="[
          'font-mono text-[10px] px-1.5 py-0.5 rounded border',
          liveCoG.isBalanced
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
            : 'bg-rose-500/15 text-rose-300 border-rose-500/40',
        ]"
      >
        {{ liveCoG.isBalanced ? '安全区合规' : '偏载超限' }}
      </span>
    </div>

    <div
      ref="chartRef"
      class="w-full h-[132px] min-[1440px]:h-[158px] rounded-md border border-slate-800/90 overflow-hidden"
    />

    <!-- Dynamic 2/3-Algorithm Legend -->
    <div class="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300 px-0.5">
      <span class="flex items-center gap-1">
        <i
          :class="[
            'w-2.5 h-2.5 rounded-full inline-block',
            liveCoG.isBalanced ? 'bg-emerald-400' : 'bg-rose-400',
          ]"
        />
        当前 (#{{ store.currentStep }})
      </span>
      <span v-if="store.activeAlgorithm !== 'layer-baseline'" class="flex items-center gap-1">
        <i class="w-2.5 h-2.5 rounded-full inline-block border-2 border-amber-400" />
        层砌
      </span>
      <span v-if="store.activeAlgorithm !== 'extreme-point'" class="flex items-center gap-1">
        <i class="w-2.5 h-2.5 rounded-full inline-block border-2 border-cyan-400" />
        极点
      </span>
      <span v-if="saCoG && store.activeAlgorithm !== 'ep-annealing'" class="flex items-center gap-1 text-violet-300">
        <i class="w-2 h-2 rotate-45 inline-block bg-violet-500/50 border border-violet-300" />
        退火
      </span>
    </div>

    <div class="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
      <div class="bg-[#090e19] border border-slate-800 rounded px-1.5 py-1">
        <div class="text-[9.5px] text-slate-400 whitespace-nowrap">
          X 偏离 (≤{{ Math.round(store.constraints.cogSafeXRatio * 100) }}%)
        </div>
        <div
          :class="[
            'font-semibold leading-tight mt-0.5',
            liveCoG.offsetXRatio <= store.constraints.cogSafeXRatio
              ? 'text-emerald-300'
              : 'text-rose-400',
          ]"
        >
          {{ (liveCoG.offsetXRatio * 100).toFixed(1) }}%
        </div>
        <div class="text-[9px] text-slate-400 leading-tight">
          X {{ liveCoG.x }}mm
        </div>
      </div>
      <div class="bg-[#090e19] border border-slate-800 rounded px-1.5 py-1">
        <div class="text-[9.5px] text-slate-400 whitespace-nowrap">
          Z 偏离 (≤{{ Math.round(store.constraints.cogSafeZRatio * 100) }}%)
        </div>
        <div
          :class="[
            'font-semibold leading-tight mt-0.5',
            liveCoG.offsetZRatio <= store.constraints.cogSafeZRatio
              ? 'text-emerald-300'
              : 'text-rose-400',
          ]"
        >
          {{ (liveCoG.offsetZRatio * 100).toFixed(1) }}%
        </div>
        <div class="text-[9px] text-slate-400 leading-tight">
          Z {{ liveCoG.z }}mm
        </div>
      </div>
      <div class="bg-[#090e19] border border-slate-800 rounded px-1.5 py-1">
        <div class="text-[9.5px] text-slate-400 whitespace-nowrap">重心高 Y</div>
        <div class="text-cyan-300 font-semibold leading-tight mt-0.5">
          {{ Math.round((liveCoG.y / store.container.heightMm) * 100) }}%
        </div>
        <div class="text-[9px] text-slate-400 leading-tight">
          Y {{ liveCoG.y }}mm
        </div>
      </div>
    </div>
  </section>
</template>
