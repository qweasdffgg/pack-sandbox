<script setup lang="ts">
import { Box, ExternalLink, RefreshCw } from 'lucide-vue-next'
import { PRESET_SCENARIOS } from '../presets/scenarios'
import { usePackingStore } from '../stores/packingStore'

const store = usePackingStore()

const PRESET_SHORT_LABELS: Record<string, string> = {
  'preset-20gp': '20GP 海运',
  'preset-42m-city': '4.2m 城配',
  'preset-ecommerce-stress': '电商 68件压测',
}
</script>

<template>
  <header
    class="h-12 shrink-0 bg-[#0b101b] border-b border-slate-800/90 px-3 flex items-center justify-between gap-2 select-none z-30"
  >
    <!-- Left: Brand + Dual-Suite Navigation Capsule -->
    <div class="flex items-center gap-2.5 min-w-0 shrink-0">
      <div class="flex items-center gap-2 shrink-0">
        <div
          class="w-7 h-7 rounded-md bg-gradient-to-br from-cyan-500/25 via-sky-500/15 to-emerald-500/20 border border-cyan-400/40 flex items-center justify-center"
        >
          <Box class="w-4 h-4 text-cyan-300" />
        </div>
        <span class="text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
          智途 · <span class="text-cyan-400">3D 智能装箱沙盘</span>
        </span>
      </div>

      <!-- Navigation Switch Capsule -->
      <nav
        aria-label="智途双件套模块切换"
        class="flex items-center bg-[#070b13] border border-slate-800 rounded-full p-0.5 shrink-0"
      >
        <span
          class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 whitespace-nowrap"
        >
          3D 智能装箱
        </span>
        <a
          href="https://vrp-sandbox.pages.dev"
          target="_blank"
          rel="noopener noreferrer"
          title="跳转至智途 VRP 路径规划沙盘"
          class="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium text-slate-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
        >
          <span>智途 VRP 路径规划</span>
          <ExternalLink class="w-3 h-3 opacity-80" />
        </a>
      </nav>
    </div>

    <!-- Right: 3 Quick Presets + Algorithm Toggle + Re-solve -->
    <div class="flex items-center gap-2 shrink-0">
      <!-- 3 Built-In Preset Quick Switcher -->
      <div
        class="flex items-center bg-[#070b13] border border-slate-800 rounded-lg p-0.5 shrink-0"
      >
        <button
          v-for="preset in PRESET_SCENARIOS"
          :key="preset.id"
          type="button"
          @click="store.selectPreset(preset)"
          :title="`${preset.name} — ${preset.description}`"
          :class="[
            'px-2.5 py-1 text-[11px] font-medium rounded-md transition-all cursor-pointer whitespace-nowrap',
            store.activePresetId === preset.id
              ? 'bg-slate-800 text-cyan-200 border border-cyan-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          {{ PRESET_SHORT_LABELS[preset.id] ?? preset.shortLabel }}
        </button>
      </div>

      <!-- Algorithm Switcher: Extreme Point vs Layer Baseline -->
      <div
        class="flex items-center bg-[#070b13] border border-slate-700/80 rounded-lg p-0.5 shrink-0"
      >
        <button
          type="button"
          @click="store.setAlgorithm('extreme-point')"
          :class="[
            'px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap',
            store.activeAlgorithm === 'extreme-point'
              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          极点法
        </button>
        <button
          type="button"
          @click="store.setAlgorithm('layer-baseline')"
          :class="[
            'px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap',
            store.activeAlgorithm === 'layer-baseline'
              ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          层砌基线
        </button>
      </div>

      <!-- Re-solve Button -->
      <button
        type="button"
        @click="store.solveBothInWorker()"
        :disabled="store.isSolving"
        class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600/90 hover:bg-cyan-500 text-white border border-cyan-400/40 shadow-sm transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
      >
        <RefreshCw
          :class="['w-3.5 h-3.5', store.isSolving ? 'animate-spin' : '']"
        />
        <span>{{ store.isSolving ? '求解中' : '重新求解' }}</span>
      </button>
    </div>
  </header>
</template>
