<script setup lang="ts">
import {
  Box,
  Camera,
  Columns2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  RotateCcw,
} from 'lucide-vue-next'
import type { AlgorithmMode, PresetScenario } from '../types/packing'
import { PRESET_SCENARIOS } from '../presets'

defineProps<{
  activePresetId: string
  algorithmMode: AlgorithmMode
  isSolving: boolean
}>()

const emit = defineEmits<{
  (e: 'select-preset', preset: PresetScenario): void
  (e: 'update:algorithmMode', mode: AlgorithmMode): void
  (e: 'reset'): void
  (e: 'export-csv'): void
  (e: 'export-json'): void
  (e: 'capture-png'): void
}>()

function onPresetChange(event: Event) {
  const id = (event.target as HTMLSelectElement).value
  const found = PRESET_SCENARIOS.find((p) => p.id === id)
  if (found) emit('select-preset', found)
}
</script>

<template>
  <header
    class="h-12 shrink-0 bg-[#0c1220] border-b border-slate-800/90 px-3 flex items-center justify-between gap-2 select-none z-30"
  >
    <!-- Left: Brand + Dual-Suite Navigation Switch Capsule -->
    <div class="flex items-center gap-2.5 min-w-0 shrink-0">
      <div class="flex items-center gap-2 shrink-0">
        <div
          class="w-7 h-7 rounded-md bg-gradient-to-br from-cyan-500/25 via-sky-500/15 to-emerald-500/20 border border-cyan-400/40 flex items-center justify-center"
        >
          <Box class="w-4 h-4 text-cyan-300" />
        </div>
        <div class="flex items-baseline gap-1.5 whitespace-nowrap">
          <span class="text-sm font-bold tracking-tight text-slate-100">
            智途 · <span class="text-cyan-400">3D 智能装箱沙盘</span>
          </span>
          <span
            class="hidden 2xl:inline text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-400 border border-slate-700/80"
          >
            pack-sandbox
          </span>
        </div>
      </div>

      <!-- Dual-Suite Nav Capsule (Current Module / Direct Jump to VRP) -->
      <nav
        aria-label="智途物流优化双件套导航"
        class="flex items-center bg-[#080d17] border border-slate-800 rounded-full p-0.5 shrink-0"
      >
        <span
          class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 whitespace-nowrap"
        >
          3D 装箱优化
        </span>
        <a
          href="https://vrp-sandbox.pages.dev"
          target="_blank"
          rel="noopener noreferrer"
          title="跳转至智途 VRP 车辆路径规划沙盘（vrp-sandbox.pages.dev）"
          class="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium text-slate-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
        >
          <span>智途 VRP 路径规划</span>
          <ExternalLink class="w-3 h-3 opacity-80" />
        </a>
      </nav>
    </div>

    <!-- Right: Preset Selector + Algorithm Switcher + Reset + BOM Export -->
    <div class="flex items-center gap-2 shrink-0">
      <!-- Built-in Preset Selector -->
      <select
        :value="activePresetId"
        @change="onPresetChange"
        aria-label="内置预置工况"
        class="h-7.5 bg-slate-900 border border-slate-700/80 hover:border-cyan-500/50 rounded-md px-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer w-[178px] min-[1440px]:w-[218px] truncate shrink-0"
      >
        <option
          v-for="p in PRESET_SCENARIOS"
          :key="p.id"
          :value="p.id"
          class="bg-slate-900 text-slate-200"
        >
          {{ p.shortLabel }} · {{ p.badge }}
        </option>
        <option
          v-if="activePresetId === 'custom'"
          value="custom"
          class="bg-slate-900 text-slate-200"
        >
          自定义 / 随机种子工况
        </option>
      </select>

      <!-- Algorithm Switcher (Extreme Point / Layer Baseline / Split Compare) -->
      <div
        class="flex items-center bg-[#080d17] border border-slate-700/80 rounded-lg p-0.5 shrink-0"
      >
        <button
          type="button"
          @click="emit('update:algorithmMode', 'extreme-point')"
          :class="[
            'px-2.5 py-1 text-[11px] font-medium rounded-md transition-all cursor-pointer whitespace-nowrap',
            algorithmMode === 'extreme-point'
              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          极点法
        </button>
        <button
          type="button"
          @click="emit('update:algorithmMode', 'layer-baseline')"
          :class="[
            'px-2.5 py-1 text-[11px] font-medium rounded-md transition-all cursor-pointer whitespace-nowrap',
            algorithmMode === 'layer-baseline'
              ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          层砌法
        </button>
        <button
          type="button"
          @click="emit('update:algorithmMode', 'compare')"
          :class="[
            'flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap',
            algorithmMode === 'compare'
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
              : 'text-slate-300 hover:text-emerald-200 border border-transparent',
          ]"
        >
          <Columns2 class="w-3.5 h-3.5" />
          <span>同屏对比</span>
        </button>
      </div>

      <!-- Solver Status Pulse -->
      <span
        v-if="isSolving"
        class="text-[10px] font-mono text-cyan-400 animate-pulse hidden xl:inline"
      >
        Worker 求解中...
      </span>

      <!-- Action Buttons: Reset + PNG + CSV + JSON -->
      <div class="flex items-center gap-1 border-l border-slate-800 pl-2">
        <button
          type="button"
          @click="emit('reset')"
          title="重置当前预设与约束"
          class="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RotateCcw class="w-3.5 h-3.5" />
          <span class="hidden xl:inline">重置</span>
        </button>
        <button
          type="button"
          @click="emit('capture-png')"
          title="导出 3D 视口高清 PNG 快照"
          class="p-1.5 rounded-md text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Camera class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          @click="emit('export-csv')"
          title="导出 BOM 装车清单 (CSV)"
          class="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-slate-800/90 hover:bg-slate-700 text-emerald-300 border border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
        >
          <FileSpreadsheet class="w-3.5 h-3.5" />
          <span>CSV</span>
        </button>
        <button
          type="button"
          @click="emit('export-json')"
          title="导出完整三维结果 (JSON)"
          class="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-slate-800/90 hover:bg-slate-700 text-cyan-300 border border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download class="w-3.5 h-3.5" />
          <span>JSON</span>
        </button>
      </div>
    </div>
  </header>
</template>
