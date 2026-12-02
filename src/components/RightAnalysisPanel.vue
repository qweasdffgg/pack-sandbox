<script setup lang="ts">
import { computed } from 'vue'
import {
  AlertTriangle,
  BarChart3,
  ListOrdered,
  PanelRightClose,
} from 'lucide-vue-next'
import { usePackingStore } from '../stores/packingStore'
import AlgorithmCompareChart from './analysis/AlgorithmCompareChart.vue'
import CogBalanceChart from './analysis/CogBalanceChart.vue'
import LoadSequenceTable from './analysis/LoadSequenceTable.vue'
import UnplacedDiagnosticList from './analysis/UnplacedDiagnosticList.vue'

const store = usePackingStore()

const unplacedCount = computed(() => store.currentResult.unplaced.length)
</script>

<template>
  <aside
    class="w-[296px] min-[1440px]:w-[340px] shrink-0 bg-[#0b101b] border-l border-slate-800/90 flex flex-col h-full overflow-hidden select-none"
  >
    <!-- Top Compact 3-Tab Strip + Collapse Button -->
    <div
      class="flex items-center justify-between gap-1 p-1.5 bg-[#080c15] border-b border-slate-800/80 shrink-0"
    >
      <div class="grid grid-cols-3 gap-1 flex-1 min-w-0">
        <button
          type="button"
          @click="store.activeRightTab = 'charts'"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap',
            store.activeRightTab === 'charts'
              ? 'bg-slate-800 text-cyan-300 border border-cyan-500/35 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          <BarChart3 class="w-3 h-3 shrink-0" />
          <span>指标与图表</span>
        </button>

        <button
          type="button"
          @click="store.activeRightTab = 'sequence'"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap',
            store.activeRightTab === 'sequence'
              ? 'bg-slate-800 text-cyan-300 border border-cyan-500/35 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          <ListOrdered class="w-3 h-3 shrink-0" />
          <span>装车序列</span>
        </button>

        <button
          type="button"
          @click="store.activeRightTab = 'diagnostics'"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap',
            store.activeRightTab === 'diagnostics'
              ? 'bg-slate-800 text-cyan-300 border border-cyan-500/35 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          <AlertTriangle
            v-if="unplacedCount === 0"
            class="w-3 h-3 shrink-0 text-emerald-400"
          />
          <span>异常诊断</span>
          <span
            v-if="unplacedCount > 0"
            class="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-500 text-white leading-none"
          >
            {{ unplacedCount }}
          </span>
        </button>
      </div>

      <button
        type="button"
        @click="store.rightCollapsed = true"
        title="折叠右侧分析面板"
        class="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
      >
        <PanelRightClose class="w-3.5 h-3.5" />
      </button>
    </div>

    <!-- Tab 1: ECharts Analytics Dashboard (v-show preserves chart state; ResizeObserver resizes automatically) -->
    <div
      v-show="store.activeRightTab === 'charts'"
      class="flex-1 overflow-y-auto p-2 space-y-2 min-[1440px]:p-2.5 min-[1440px]:space-y-2.5"
    >
      <AlgorithmCompareChart />
      <CogBalanceChart />
    </div>

    <!-- Tab 2: Bidirectional Load Sequence Table -->
    <div
      v-show="store.activeRightTab === 'sequence'"
      class="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      <LoadSequenceTable :is-visible="store.activeRightTab === 'sequence'" />
    </div>

    <!-- Tab 3: Unplaced Root-Cause Diagnostics -->
    <div
      v-show="store.activeRightTab === 'diagnostics'"
      class="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      <UnplacedDiagnosticList />
    </div>
  </aside>
</template>
