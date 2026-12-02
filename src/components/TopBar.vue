<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import {
  BookOpen,
  Box,
  Camera,
  ChevronDown,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Sparkles,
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
  'preset-ecommerce-stress': '电商 68件',
}

function triggerImportClick() {
  fileInputRef.value?.click()
}

async function handleFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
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
    <!-- Left: Brand + Always-Visible Dual-Suite Navigation Capsule -->
    <div class="flex items-center gap-2 min-w-0 shrink-0">
      <div class="flex items-center gap-1.5 shrink-0">
        <div
          class="w-7 h-7 rounded-md bg-gradient-to-br from-cyan-500/25 via-sky-500/15 to-violet-500/25 border border-cyan-400/40 flex items-center justify-center"
        >
          <Box class="w-4 h-4 text-cyan-300" />
        </div>
        <span class="text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
          智途<span class="hidden min-[1440px]:inline"> · <span class="text-cyan-400">3D 智能装箱沙盘</span></span>
        </span>
      </div>

      <nav
        aria-label="智途双件套模块切换"
        class="flex items-center bg-[#070b13] border border-slate-800 rounded-full p-0.5 shrink-0"
      >
        <span
          class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 whitespace-nowrap"
        >
          <span class="min-[1440px]:hidden">3D 装箱</span>
          <span class="hidden min-[1440px]:inline">3D 智能装箱</span>
        </span>
        <a
          href="https://vrp-sandbox.pages.dev"
          target="_blank"
          rel="noopener noreferrer"
          title="在新标签页打开智途 VRP 路径规划沙盘（vrp-sandbox.pages.dev）"
          class="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-slate-300 hover:text-emerald-300 transition-colors whitespace-nowrap"
        >
          <span class="min-[1440px]:hidden">VRP 路径</span>
          <span class="hidden min-[1440px]:inline">智途 VRP 路径规划</span>
          <ExternalLink class="w-3 h-3 opacity-80" />
        </a>
      </nav>
    </div>

    <!-- Right: 3 Presets + 3-Tier Algorithm Switcher + Actions -->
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

      <!-- 3-Tier Algorithm Switcher: Layer Baseline / Extreme Point / SA (1.5s) -->
      <div
        class="flex items-center bg-[#070b13] border border-slate-700/80 rounded-lg p-0.5 shrink-0"
      >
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
          @click="store.setAlgorithm('ep-annealing')"
          :title="
            store.annealingStale
              ? '当前货单/约束已变更，点击重新运行模拟退火寻优（最大预算 1.5s）'
              : '在 Web Worker 中运行极点模拟退火元启发式寻优（最大预算 1.5s，收敛后提前完成）'
          "
          :class="[
            'relative flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap',
            store.activeAlgorithm === 'ep-annealing'
              ? 'bg-violet-500/25 text-violet-200 border border-violet-400/60 shadow-sm'
              : store.isAnnealing
                ? 'bg-violet-500/15 text-violet-300 border border-violet-500/40'
                : 'text-slate-300 hover:text-violet-200 border border-transparent',
          ]"
        >
          <Loader2
            v-if="store.isAnnealing"
            class="w-3 h-3 animate-spin text-violet-300"
          />
          <Sparkles v-else class="w-3 h-3 text-violet-400" />
          <span>退火寻优</span>
          <span
            v-if="store.annealingStale && !store.isAnnealing"
            title="旧退火结果已过期"
            class="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block"
          />
        </button>
      </div>

      <!-- Re-solve -->
      <button
        type="button"
        @click="
          store.activeAlgorithm === 'ep-annealing'
            ? store.startAnnealing()
            : store.solveBothInWorker()
        "
        :disabled="store.isSolving || store.isAnnealing"
        title="重新求解当前算法"
        class="p-1.5 rounded-md bg-cyan-600/90 hover:bg-cyan-500 text-white border border-cyan-400/40 transition-colors cursor-pointer disabled:opacity-50"
      >
        <RefreshCw
          :class="[
            'w-3.5 h-3.5',
            store.isSolving || store.isAnnealing ? 'animate-spin' : '',
          ]"
        />
      </button>

      <!-- Utility Actions: Algo Docs + Screenshot + Import JSON + Export BOM -->
      <div class="flex items-center gap-1 border-l border-slate-800 pl-1.5">
        <button
          type="button"
          @click="store.isAlgoModalOpen = true"
          title="算法原理、6 项物理约束与快捷键说明"
          class="p-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-cyan-300 border border-slate-700/80 transition-colors cursor-pointer"
        >
          <BookOpen class="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          @click="store.exportSnapshotPng()"
          title="导出高清 3D 视口快照 (pack-sandbox-snapshot.png)"
          class="p-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-amber-300 border border-slate-700/80 transition-colors cursor-pointer"
        >
          <Camera class="w-3.5 h-3.5" />
        </button>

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
          title="导入 zhitu-pack-v1 方案、VRP 单车货单或精简货单 JSON"
          class="flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Upload class="w-3.5 h-3.5 text-cyan-400" />
          <span class="min-[1440px]:hidden">导入</span>
          <span class="hidden min-[1440px]:inline">导入 JSON</span>
        </button>

        <div ref="exportMenuRef" class="relative">
          <button
            type="button"
            @click.stop="isExportOpen = !isExportOpen"
            class="flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download class="w-3.5 h-3.5" />
            <span class="min-[1440px]:hidden">导出</span>
            <span class="hidden min-[1440px]:inline">导出 BOM</span>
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
