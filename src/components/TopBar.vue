<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import {
  Box,
  ChevronDown,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from 'lucide-vue-next'
import { PRESET_SCENARIOS } from '../presets/scenarios'
import { usePackingStore } from '../stores/packingStore'
import {
  downloadBomCsv,
  downloadSnapshotJson,
  parseAndValidateImportJson,
} from '../utils/bomIO'

const store = usePackingStore()
const fileInputRef = ref<HTMLInputElement | null>(null)
const exportMenuRef = ref<HTMLElement | null>(null)
const isExportOpen = ref(false)

const PRESET_SHORT_LABELS: Record<string, string> = {
  'preset-20gp': '20GP 海运',
  'preset-42m-city': '4.2m 城配',
  'preset-ecommerce-stress': '电商 68件压测',
}

function triggerImportClick() {
  fileInputRef.value?.click()
}

async function handleFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // Reset so re-importing the same filename triggers change
  if (!file) return

  try {
    const text = await file.text()
    const validation = parseAndValidateImportJson(text)
    if (!validation.ok) {
      store.showToast(`导入拦截：${validation.error}`, 'error', 4800)
      return
    }
    store.importOrderPayload(validation.data)
  } catch {
    store.showToast('文件读取失败，请确认文件可读且为 UTF-8 JSON', 'error', 4200)
  }
}

function handleExportCsv() {
  isExportOpen.value = false
  downloadBomCsv(store.currentResult)
  store.showToast('已导出 UTF-8 BOM 装箱清单 (CSV)', 'success', 2400)
}

function handleExportJson() {
  isExportOpen.value = false
  downloadSnapshotJson({
    container: store.container,
    constraints: store.constraints,
    skus: store.skus,
    activeAlgorithm: store.activeAlgorithm,
    result: store.currentResult,
  })
  store.showToast('已导出 zhitu-pack-v1 方案快照 (JSON)', 'success', 2400)
}

function onDocumentClick(e: MouseEvent) {
  if (
    isExportOpen.value &&
    exportMenuRef.value &&
    !exportMenuRef.value.contains(e.target as Node)
  ) {
    isExportOpen.value = false
  }
}

function onDocumentKeyDown(e: KeyboardEvent) {
  if (e.code === 'Escape' && isExportOpen.value) {
    isExportOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeyDown)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeyDown)
})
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

    <!-- Right: 3 Quick Presets + Algo Switcher + Re-solve + Import JSON / Export BOM -->
    <div class="flex items-center gap-1.5 shrink-0">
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
            'px-2 py-1 text-[11px] font-medium rounded-md transition-all cursor-pointer whitespace-nowrap',
            store.activePresetId === preset.id
              ? 'bg-slate-800 text-cyan-200 border border-cyan-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          {{ PRESET_SHORT_LABELS[preset.id] ?? preset.shortLabel }}
        </button>
      </div>

      <!-- Algorithm Switcher -->
      <div
        class="flex items-center bg-[#070b13] border border-slate-700/80 rounded-lg p-0.5 shrink-0"
      >
        <button
          type="button"
          @click="store.setAlgorithm('extreme-point')"
          :class="[
            'px-2 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap',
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
            'px-2 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap',
            store.activeAlgorithm === 'layer-baseline'
              ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          层砌基线
        </button>
      </div>

      <!-- Re-solve -->
      <button
        type="button"
        @click="store.solveBothInWorker()"
        :disabled="store.isSolving"
        title="立即触发 Web Worker 双算法重算"
        class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-cyan-600/90 hover:bg-cyan-500 text-white border border-cyan-400/40 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
      >
        <RefreshCw
          :class="['w-3.5 h-3.5', store.isSolving ? 'animate-spin' : '']"
        />
        <span class="hidden min-[1400px]:inline">重新求解</span>
      </button>

      <!-- Import JSON + Export BOM Dropdown -->
      <div class="flex items-center gap-1 border-l border-slate-800 pl-1.5">
        <input
          ref="fileInputRef"
          type="file"
          accept=".json,application/json"
          class="hidden"
          @change="handleFileSelected"
        />
        <button
          type="button"
          @click="triggerImportClick"
          title="导入 zhitu-pack-v1 方案或精简货单 JSON"
          class="flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Upload class="w-3.5 h-3.5 text-cyan-400" />
          <span>导入 JSON</span>
        </button>

        <div ref="exportMenuRef" class="relative">
          <button
            type="button"
            @click.stop="isExportOpen = !isExportOpen"
            class="flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download class="w-3.5 h-3.5" />
            <span>导出 BOM</span>
            <ChevronDown class="w-3 h-3 opacity-80" />
          </button>

          <div
            v-if="isExportOpen"
            class="absolute right-0 mt-1.5 w-48 bg-[#0e1628] border border-slate-700/90 rounded-lg shadow-2xl py-1 z-50 text-xs"
          >
            <button
              type="button"
              @click="handleExportCsv"
              class="w-full px-3 py-2 text-left hover:bg-slate-800/90 flex items-center gap-2 text-slate-200 cursor-pointer"
            >
              <FileSpreadsheet class="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <div>
                <div class="font-medium">导出 CSV 装箱单</div>
                <div class="text-[10px] text-slate-400">UTF-8 BOM · Excel 零乱码</div>
              </div>
            </button>
            <button
              type="button"
              @click="handleExportJson"
              class="w-full px-3 py-2 text-left hover:bg-slate-800/90 flex items-center gap-2 text-slate-200 cursor-pointer border-t border-slate-800/80"
            >
              <FileJson class="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <div>
                <div class="font-medium">导出 JSON 方案快照</div>
                <div class="text-[10px] text-slate-400">zhitu-pack-v1 标准格式</div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  </header>
</template>
