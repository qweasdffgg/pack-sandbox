<script setup lang="ts">
import { computed, nextTick, watch } from 'vue'
import { LocateFixed } from 'lucide-vue-next'
import { usePackingStore } from '../../stores/packingStore'
import type { Placement } from '../../types/packing'

const props = defineProps<{
  isVisible: boolean
}>()

const store = usePackingStore()
const rowRefs = new Map<string, HTMLElement>()

const placements = computed(() => store.currentResult.placements)

function setRowRef(itemId: string, el: unknown) {
  if (el instanceof HTMLElement) {
    rowRefs.set(itemId, el)
  } else {
    rowRefs.delete(itemId)
  }
}

function scrollSelectedIntoView(itemId: string | null) {
  if (!itemId || !props.isVisible) return
  nextTick(() => {
    const row = rowRefs.get(itemId)
    if (row) {
      row.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  })
}

watch(
  () => store.selectedItemId,
  (id) => {
    scrollSelectedIntoView(id)
  },
  { immediate: true }
)

watch(
  () => props.isVisible,
  (visible) => {
    if (visible && store.selectedItemId) {
      scrollSelectedIntoView(store.selectedItemId)
    }
  }
)

function onRowClick(p: Placement) {
  store.inspectPlacement(p)
}

function onJumpStep(p: Placement) {
  store.focusPlacement(p)
}
</script>

<template>
  <div class="flex flex-col h-full min-h-0">
    <!-- Sequence Summary Header -->
    <div
      class="px-2.5 py-1.5 border-b border-slate-800/80 bg-[#0d1422] flex items-center justify-between text-[10px] text-slate-300 shrink-0"
    >
      <span class="truncate">点击行聚焦 3D · 点击右侧图标回放至此步</span>
      <span class="font-mono text-cyan-300 shrink-0 ml-1">
        共 {{ placements.length }} 件
      </span>
    </div>

    <!-- Scrollable Sequence List -->
    <div class="flex-1 overflow-y-auto p-2 space-y-1">
      <div
        v-for="p in placements"
        :key="p.itemId"
        :ref="(el) => setRowRef(p.itemId, el)"
        @click="onRowClick(p)"
        role="button"
        tabindex="0"
        @keydown.enter.prevent="onRowClick(p)"
        :class="[
          'w-full text-left rounded-md px-2.5 py-2 border transition-all cursor-pointer',
          store.selectedItemId === p.itemId
            ? 'bg-cyan-500/20 border-cyan-400/70 shadow-sm'
            : store.highlightedSkuId === p.skuId
              ? 'bg-amber-500/14 border-amber-400/50'
              : p.stepOrder > store.currentStep
                ? 'bg-[#0e1524]/50 border-slate-800/50 opacity-50 hover:opacity-85'
                : 'bg-[#111827] border-slate-800/85 hover:border-slate-600',
        ]"
      >
        <div class="flex items-center justify-between gap-1.5">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="font-mono text-[10px] font-bold text-cyan-400 w-6 shrink-0">
              #{{ p.stepOrder }}
            </span>
            <span
              class="w-2.5 h-2.5 rounded-sm shrink-0"
              :style="{ backgroundColor: p.color }"
            />
            <span class="text-[11px] font-semibold text-slate-100 truncate">
              {{ p.name }}
            </span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="font-mono text-[10px] text-slate-300">
              {{ p.weightKg }}kg
            </span>
            <button
              type="button"
              @click.stop="onJumpStep(p)"
              :title="`将逐件回放进度定位到第 #${p.stepOrder} 步`"
              class="p-0.5 rounded text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LocateFixed class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div class="mt-1 pl-7 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
          <span class="truncate">
            {{ p.dx }}×{{ p.dz }}×{{ p.dy }}mm · ({{ p.x }},{{ p.y }},{{ p.z }})
          </span>
          <span
            :class="[
              'shrink-0',
              p.supportRatio >= 0.9 ? 'text-emerald-400' : 'text-amber-300',
            ]"
          >
            支撑 {{ Math.round(p.supportRatio * 100) }}%
          </span>
        </div>
      </div>

      <div
        v-if="placements.length === 0"
        class="py-10 text-center text-xs text-slate-400"
      >
        当前算法暂无已装入货箱
      </div>
    </div>
  </div>
</template>
