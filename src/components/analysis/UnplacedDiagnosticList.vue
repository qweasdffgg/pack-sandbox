<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  CheckCircle2,
  Crosshair,
  Loader2,
  Sliders,
  Sparkles,
} from 'lucide-vue-next'
import type { UnplacedItem, UnplacedReason } from '../../types/packing'
import { usePackingStore } from '../../stores/packingStore'

const store = usePackingStore()
const activeReason = ref<UnplacedReason | 'ALL'>('ALL')

const ALL_REASONS: Array<{
  code: UnplacedReason
  label: string
  chip: string
  border: string
  advice: string
}> = [
  {
    code: 'OVER_DIMENSION',
    label: '超尺寸',
    chip: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    border: 'border-rose-500/35',
    advice: '建议：切换更大规格货厢、缩小该 SKU 尺寸，或关闭「禁倒置」允许 6 向旋转。',
  },
  {
    code: 'OVER_WEIGHT',
    label: '超限重',
    chip: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    border: 'border-orange-500/35',
    advice: '建议：减少高重货件数、提升货厢额定限重，或改用更高载重车型。',
  },
  {
    code: 'NO_SUPPORT',
    label: '无合格支撑面',
    chip: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    border: 'border-amber-500/35',
    advice: '建议：尝试「退火寻优」重排堆叠顺序，或在左侧适度微调最小底面支撑比。',
  },
  {
    code: 'FRAGILITY_OR_LOAD',
    label: '易碎/承压受限',
    chip: 'bg-pink-500/20 text-pink-300 border-pink-500/40',
    border: 'border-pink-500/35',
    advice: '建议：尝试「退火寻优」将易碎件后置至顶层，或提升承重基座件的顶面耐压。',
  },
  {
    code: 'NO_SPACE',
    label: '空间碎片不足',
    chip: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    border: 'border-sky-500/35',
    advice: '建议：运行「退火寻优」减少边角空间碎片，或适度减少待装数量。',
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

interface GroupedUnplaced {
  key: string
  skuId: string
  name: string
  reason: UnplacedReason
  lengthMm: number
  widthMm: number
  heightMm: number
  weightKg: number
  detail: string
  items: UnplacedItem[]
  color: string
}

const groupedItems = computed<GroupedUnplaced[]>(() => {
  const list =
    activeReason.value === 'ALL'
      ? unplaced.value
      : unplaced.value.filter((u) => u.reason === activeReason.value)

  const skuColorMap = new Map(store.skus.map((s) => [s.skuId, s.color]))
  const map = new Map<string, GroupedUnplaced>()

  for (const item of list) {
    const key = `${item.skuId}::${item.reason}`
    const existing = map.get(key)
    if (existing) {
      existing.items.push(item)
    } else {
      map.set(key, {
        key,
        skuId: item.skuId,
        name: item.name,
        reason: item.reason,
        lengthMm: item.lengthMm,
        widthMm: item.widthMm,
        heightMm: item.heightMm,
        weightKg: item.weightKg,
        detail: item.detail,
        items: [item],
        color: skuColorMap.get(item.skuId) ?? '#f43f5e',
      })
    }
  }

  return Array.from(map.values())
})

const canTryAnnealing = computed(
  () =>
    store.activeAlgorithm !== 'ep-annealing' &&
    unplaced.value.some(
      (u) =>
        u.reason === 'NO_SPACE' ||
        u.reason === 'NO_SUPPORT' ||
        u.reason === 'FRAGILITY_OR_LOAD'
    )
)

function formatItemRange(items: UnplacedItem[]): string {
  const suffixes = items.map((it) => {
    const idx = it.itemId.lastIndexOf('#')
    return idx >= 0 ? it.itemId.slice(idx) : it.itemId
  })
  if (suffixes.length <= 3) return suffixes.join('、')
  return `${suffixes[0]} ~ ${suffixes[suffixes.length - 1]}`
}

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
      <!-- 5-Category Reason Filter Summary Pills + One-Click SA Rescue -->
      <div class="p-2.5 border-b border-slate-800/80 bg-[#0d1422] space-y-2 shrink-0">
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-rose-300 font-semibold">
            共 {{ unplaced.length }} 件未装入（{{ groupedItems.length }} 组）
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
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white',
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

        <!-- One-Click SA Breakthrough CTA -->
        <button
          v-if="canTryAnnealing"
          type="button"
          :disabled="store.isAnnealing"
          @click="store.setAlgorithm('ep-annealing')"
          class="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-[11px] font-semibold bg-violet-500/20 hover:bg-violet-500/30 text-violet-100 border border-violet-400/50 transition-colors cursor-pointer disabled:opacity-60"
        >
          <Loader2 v-if="store.isAnnealing" class="w-3.5 h-3.5 animate-spin text-violet-300" />
          <Sparkles v-else class="w-3.5 h-3.5 text-violet-300" />
          <span>{{ store.isAnnealing ? '退火寻优重排中...' : '一键运行「退火寻优」尝试重排装入' }}</span>
        </button>
      </div>

      <!-- Grouped Diagnostic Cards (No Duplicate Noise) -->
      <div class="flex-1 overflow-y-auto p-2.5 space-y-2">
        <div
          v-for="group in groupedItems"
          :key="group.key"
          :class="[
            'bg-[#111827] border rounded-lg p-2.5 space-y-2 text-[11px]',
            reasonMetaByCode[group.reason].border,
          ]"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span
                  class="w-2.5 h-2.5 rounded-sm shrink-0"
                  :style="{ backgroundColor: group.color }"
                />
                <span class="font-semibold text-slate-100 truncate">
                  {{ group.name }}
                </span>
                <span
                  class="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/40 shrink-0"
                >
                  ×{{ group.items.length }} 件
                </span>
              </div>
              <div class="font-mono text-[10px] text-slate-300 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span>{{ group.skuId }}</span>
                <span class="text-slate-600">·</span>
                <span>{{ group.lengthMm }}×{{ group.widthMm }}×{{ group.heightMm }}mm</span>
                <span class="text-slate-600">·</span>
                <span>{{ group.weightKg }}kg</span>
              </div>
              <div class="font-mono text-[10px] text-slate-400 mt-0.5">
                未装件号：{{ formatItemRange(group.items) }}
              </div>
            </div>
            <span
              :class="[
                'text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0',
                reasonMetaByCode[group.reason].chip,
              ]"
            >
              {{ reasonMetaByCode[group.reason].label }}
            </span>
          </div>

          <div class="bg-[#0a101d] border border-slate-800/80 rounded px-2 py-1.5 space-y-1">
            <p class="text-[11px] text-slate-200 leading-relaxed">
              {{ group.detail }}
            </p>
            <p class="text-[10px] text-cyan-300/90 leading-snug">
              {{ reasonMetaByCode[group.reason].advice }}
            </p>
          </div>

          <!-- Two Quick Actions: Locate Same SKU in 3D & Edit SKU -->
          <div class="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              @click="store.highlightSkuIn3D(group.skuId, true)"
              :class="[
                'flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer',
                store.highlightedSkuId === group.skuId
                  ? 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                  : 'bg-slate-800/90 hover:bg-slate-700 text-amber-300 border-slate-700/80',
              ]"
            >
              <Crosshair class="w-3 h-3" />
              <span>{{ store.highlightedSkuId === group.skuId ? '取消 3D 高亮' : '定位同 SKU' }}</span>
            </button>
            <button
              type="button"
              @click="store.openEditSkuModal(group.skuId)"
              class="flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/40 transition-colors cursor-pointer"
            >
              <Sliders class="w-3 h-3" />
              <span>编辑 SKU</span>
            </button>
          </div>
        </div>

        <div
          v-if="groupedItems.length === 0"
          class="py-8 text-center text-xs text-slate-400"
        >
          该异常分类下暂无未装件
        </div>
      </div>
    </template>
  </div>
</template>
