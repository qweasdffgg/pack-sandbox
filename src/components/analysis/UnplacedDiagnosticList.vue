<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  CheckCircle2,
  Crosshair,
  Sliders,
} from 'lucide-vue-next'
import type { UnplacedReason } from '../../types/packing'
import { usePackingStore } from '../../stores/packingStore'

const store = usePackingStore()
const activeReason = ref<UnplacedReason | 'ALL'>('ALL')

const ALL_REASONS: Array<{
  code: UnplacedReason
  label: string
  chip: string
  border: string
}> = [
  {
    code: 'OVER_DIMENSION',
    label: '超尺寸',
    chip: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    border: 'border-rose-500/35',
  },
  {
    code: 'OVER_WEIGHT',
    label: '超限重',
    chip: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    border: 'border-orange-500/35',
  },
  {
    code: 'NO_SUPPORT',
    label: '无合格支撑面',
    chip: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    border: 'border-amber-500/35',
  },
  {
    code: 'FRAGILITY_OR_LOAD',
    label: '易碎/承压受限',
    chip: 'bg-pink-500/20 text-pink-300 border-pink-500/40',
    border: 'border-pink-500/35',
  },
  {
    code: 'NO_SPACE',
    label: '空间碎片不足',
    chip: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    border: 'border-sky-500/35',
  },
]

const reasonMetaByCode = Object.fromEntries(
  ALL_REASONS.map((r) => [r.code, r])
) as Record<UnplacedReason, (typeof ALL_REASONS)[number]>

const unplaced = computed(() => store.currentResult.unplaced)

const countByReason = computed(() => {
  const map: Record<UnplacedReason, number> = {
    OVER_DIMENSION: 0,
    OVER_WEIGHT: 0,
    NO_SUPPORT: 0,
    FRAGILITY_OR_LOAD: 0,
    NO_SPACE: 0,
  }
  for (const item of unplaced.value) {
    map[item.reason] += 1
  }
  return map
})

const filteredItems = computed(() => {
  if (activeReason.value === 'ALL') return unplaced.value
  return unplaced.value.filter((u) => u.reason === activeReason.value)
})

watch(
  () => [store.solveVersion, store.activeAlgorithm],
  () => {
    activeReason.value = 'ALL'
  }
)
</script>

<template>
  <div class="flex flex-col h-full min-h-0">
    <!-- 100% Loaded Status Card -->
    <div v-if="unplaced.length === 0" class="p-3">
      <div
        class="bg-emerald-950/30 border border-emerald-500/40 rounded-xl p-5 text-center space-y-2"
      >
        <CheckCircle2 class="w-9 h-9 text-emerald-400 mx-auto" />
        <div class="text-sm font-bold text-emerald-200">
          100% 满载交付
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">
          全部 <strong class="font-mono text-emerald-300">{{ store.currentResult.metrics.totalItems }}</strong> 件货物已合规装入货厢，无超尺寸、超限重、悬空支撑或易碎承压异常。
        </p>
      </div>
    </div>

    <template v-else>
      <!-- 5-Category Reason Filter Summary Pills -->
      <div class="p-2.5 border-b border-slate-800/80 bg-[#0d1422] space-y-2 shrink-0">
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-rose-300 font-semibold">
            共 {{ unplaced.length }} 件未装入 · 按根因筛选
          </span>
          <button
            v-if="store.highlightedSkuId"
            type="button"
            @click="store.highlightSkuIn3D(null)"
            class="text-[10px] text-amber-300 hover:text-amber-200 underline cursor-pointer"
          >
            取消 3D 高亮
          </button>
        </div>

        <div class="flex flex-wrap gap-1">
          <button
            type="button"
            @click="activeReason = 'ALL'"
            :class="[
              'text-[10px] font-mono px-2 py-0.5 rounded-full border cursor-pointer transition-colors',
              activeReason === 'ALL'
                ? 'bg-slate-700 text-white border-slate-500'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200',
            ]"
          >
            全部 {{ unplaced.length }}
          </button>
          <button
            v-for="r in ALL_REASONS"
            :key="r.code"
            type="button"
            @click="activeReason = r.code"
            :class="[
              'text-[10px] px-2 py-0.5 rounded-full border cursor-pointer transition-all',
              r.chip,
              countByReason[r.code] === 0
                ? 'opacity-35'
                : activeReason !== 'ALL' && activeReason !== r.code
                  ? 'opacity-50'
                  : 'opacity-100',
            ]"
          >
            {{ r.label }} <span class="font-mono">{{ countByReason[r.code] }}</span>
          </button>
        </div>
      </div>

      <!-- Diagnostic Item Cards -->
      <div class="flex-1 overflow-y-auto p-2.5 space-y-2">
        <div
          v-for="item in filteredItems"
          :key="item.itemId"
          :class="[
            'bg-[#111827] border rounded-lg p-2.5 space-y-2 text-[11px]',
            reasonMetaByCode[item.reason].border,
          ]"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="font-semibold text-slate-100 truncate">
                {{ item.name }}
                <span class="font-mono text-[10px] text-slate-400">
                  ({{ item.itemId }})
                </span>
              </div>
              <div class="font-mono text-[10px] text-slate-400 mt-0.5">
                {{ item.lengthMm }}×{{ item.widthMm }}×{{ item.heightMm }}mm ·
                {{ item.weightKg }}kg
              </div>
            </div>
            <span
              :class="[
                'text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0',
                reasonMetaByCode[item.reason].chip,
              ]"
            >
              {{ reasonMetaByCode[item.reason].label }}
            </span>
          </div>

          <p class="text-[11px] text-slate-300 leading-relaxed bg-[#0a101d] border border-slate-800/80 rounded px-2 py-1.5">
            {{ item.detail }}
          </p>

          <!-- Two Quick Actions: Locate Same SKU in 3D & Edit SKU Params -->
          <div class="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              @click="store.highlightSkuIn3D(item.skuId)"
              :class="[
                'flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer',
                store.highlightedSkuId === item.skuId
                  ? 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                  : 'bg-slate-800/90 hover:bg-slate-700 text-amber-300 border-slate-700/80',
              ]"
            >
              <Crosshair class="w-3 h-3" />
              <span>定位同 SKU</span>
            </button>
            <button
              type="button"
              @click="store.openEditSkuModal(item.skuId)"
              class="flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/40 transition-colors cursor-pointer"
            >
              <Sliders class="w-3 h-3" />
              <span>调整 SKU 参数</span>
            </button>
          </div>
        </div>

        <div
          v-if="filteredItems.length === 0"
          class="py-8 text-center text-xs text-slate-500"
        >
          该异常分类下暂无未装件
        </div>
      </div>
    </template>
  </div>
</template>
