<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ArrowUp,
  Dices,
  Minus,
  Package,
  PanelLeftClose,
  Pencil,
  Plus,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Truck,
  Wine,
} from 'lucide-vue-next'
import { CATEGORY_LABELS, CONTAINER_CATALOG } from '../presets/scenarios'
import { usePackingStore } from '../stores/packingStore'

const store = usePackingStore()
const seedInput = ref<number>(store.seed)
const showCustomContainer = ref<boolean>(false)

watch(
  () => store.seed,
  (val) => {
    seedInput.value = val
  }
)

const totalSkuItems = computed(() =>
  store.skus.reduce((sum, s) => sum + s.quantity, 0)
)

const containerVolM3 = computed(
  () =>
    (store.container.lengthMm *
      store.container.widthMm *
      store.container.heightMm) /
    1e9
)

const totalDemandVolM3 = computed(() =>
  store.skus.reduce(
    (sum, s) =>
      sum + ((s.lengthMm * s.widthMm * s.heightMm) / 1e9) * s.quantity,
    0
  )
)

const totalDemandWeightKg = computed(() =>
  store.skus.reduce((sum, s) => sum + s.weightKg * s.quantity, 0)
)

function applySeedOrder() {
  store.randomizeBySeed(seedInput.value)
}

function generateNextSeed() {
  store.randomizeBySeed()
}

const COG_PRESETS = [
  { label: '严格 (±10%/±8%)', x: 0.1, z: 0.08 },
  { label: '标准 (±15%/±10%)', x: 0.15, z: 0.1 },
  { label: '宽松 (±20%/±14%)', x: 0.2, z: 0.14 },
]

const CONTAINER_SHORT_LABELS: Record<string, string> = {
  '20gp': '20GP',
  '40gp': '40GP',
  '42m-van': '4.2m 厢货',
  '96m-van': '9.6m 厢货',
}
</script>

<template>
  <aside
    class="w-[264px] min-[1440px]:w-[300px] shrink-0 bg-[#0b101b] border-r border-slate-800/90 flex flex-col h-full overflow-hidden select-none"
  >
    <!-- Panel Header -->
    <div
      class="flex items-center justify-between px-3 py-2 bg-[#080c15] border-b border-slate-800/80 shrink-0"
    >
      <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
        <SlidersHorizontal class="w-3.5 h-3.5 text-cyan-400" />
        <span>货厢参数与约束控制</span>
      </div>
      <button
        type="button"
        @click="store.leftCollapsed = true"
        title="折叠左侧控制栏"
        class="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
      >
        <PanelLeftClose class="w-3.5 h-3.5" />
      </button>
    </div>

    <!-- Scrollable Control Stack -->
    <div class="flex-1 overflow-y-auto p-2.5 space-y-2.5">
      <!-- 1. Current Container Specs + Custom Dimensions/Weight Editor -->
      <section class="bg-[#111827] border border-slate-800/90 rounded-lg p-2.5 space-y-2">
        <div class="flex items-center justify-between gap-1">
          <span class="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300 truncate">
            <Truck class="w-3.5 h-3.5 shrink-0" />
            <span class="truncate">{{ store.container.name }}</span>
          </span>
          <button
            type="button"
            @click="showCustomContainer = !showCustomContainer"
            :class="[
              'flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border cursor-pointer shrink-0 transition-colors',
              showCustomContainer
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/45'
                : 'bg-slate-900 text-slate-400 border-slate-700/80 hover:text-slate-200',
            ]"
          >
            <Settings2 class="w-2.5 h-2.5" />
            <span class="min-[1440px]:hidden">自定义</span>
            <span class="hidden min-[1440px]:inline">自定义尺寸/限重</span>
          </button>
        </div>

        <div class="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
          <div class="bg-[#0a101d] border border-slate-800/80 rounded px-2 py-1">
            <div class="text-slate-400">内廓 mm ({{ containerVolM3.toFixed(1) }}m³)</div>
            <div class="text-slate-100 font-semibold mt-0.5">
              {{ store.container.lengthMm }}×{{ store.container.widthMm }}×{{ store.container.heightMm }}
            </div>
          </div>
          <div class="bg-[#0a101d] border border-slate-800/80 rounded px-2 py-1">
            <div class="text-slate-400">限重 / 货单总重</div>
            <div class="text-slate-100 font-semibold mt-0.5">
              {{ store.container.maxWeightKg }} /
              <span
                :class="
                  totalDemandWeightKg > store.container.maxWeightKg
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                "
              >
                {{ Math.round(totalDemandWeightKg) }}kg
              </span>
            </div>
          </div>
        </div>

        <!-- Inline Custom Container Editor -->
        <div
          v-if="showCustomContainer"
          class="pt-2 border-t border-slate-800/90 space-y-2 text-[10px]"
        >
          <div class="grid grid-cols-4 gap-1">
            <button
              v-for="c in CONTAINER_CATALOG"
              :key="c.id"
              type="button"
              @click="store.updateContainerSpec(c)"
              :title="`${c.name} (${c.lengthMm}×${c.widthMm}×${c.heightMm}mm)`"
              :class="[
                'py-1 px-1 rounded border text-[9.5px] font-medium cursor-pointer truncate',
                store.container.id === c.id
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:text-white',
              ]"
            >
              {{ CONTAINER_SHORT_LABELS[c.id] ?? c.id.toUpperCase() }}
            </button>
          </div>
          <div class="grid grid-cols-3 gap-1.5 font-mono">
            <div>
              <label class="block text-slate-500 mb-0.5">长 L(mm)</label>
              <input
                :value="store.container.lengthMm"
                @change="
                  store.updateContainerSpec({
                    lengthMm: Number(($event.target as HTMLInputElement).value),
                  })
                "
                type="number"
                min="1000"
                max="15000"
                step="50"
                class="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
              />
            </div>
            <div>
              <label class="block text-slate-500 mb-0.5">宽 W(mm)</label>
              <input
                :value="store.container.widthMm"
                @change="
                  store.updateContainerSpec({
                    widthMm: Number(($event.target as HTMLInputElement).value),
                  })
                "
                type="number"
                min="1000"
                max="3500"
                step="20"
                class="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
              />
            </div>
            <div>
              <label class="block text-slate-500 mb-0.5">高 H(mm)</label>
              <input
                :value="store.container.heightMm"
                @change="
                  store.updateContainerSpec({
                    heightMm: Number(($event.target as HTMLInputElement).value),
                  })
                "
                type="number"
                min="1000"
                max="3500"
                step="20"
                class="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
              />
            </div>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-slate-400">最大额定限重 (kg)</span>
            <input
              :value="store.container.maxWeightKg"
              @change="
                store.updateContainerSpec({
                  maxWeightKg: Number(($event.target as HTMLInputElement).value),
                })
              "
              type="number"
              min="500"
              max="40000"
              step="100"
              class="w-24 bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono text-right text-slate-100"
            />
          </div>
        </div>
      </section>

      <!-- 2. 6 Real-Time Physics Constraints (Compact 2×2 Toggle Grid) -->
      <section class="bg-[#111827] border border-slate-800/90 rounded-lg p-2.5 space-y-2 text-[11px]">
        <div class="flex items-center justify-between">
          <span class="font-semibold text-amber-300">6 项物理约束实时开关</span>
          <span class="font-mono text-[10px] text-slate-400">即时重算</span>
        </div>

        <div class="pt-0.5">
          <div class="flex justify-between mb-1">
            <span class="text-slate-200">最小底面支撑比</span>
            <span class="font-mono font-semibold text-cyan-300">
              {{ store.constraints.minSupportRatio.toFixed(2) }} ({{
                Math.round(store.constraints.minSupportRatio * 100)
              }}%)
            </span>
          </div>
          <input
            type="range"
            min="0.5"
            max="1.0"
            step="0.05"
            :value="store.constraints.minSupportRatio"
            @input="
              store.updateConstraints({
                minSupportRatio: Number(
                  ($event.target as HTMLInputElement).value
                ),
              })
            "
            class="w-full h-1.5 bg-slate-800 rounded-lg cursor-pointer"
          />
        </div>

        <div class="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800/80 text-[10.5px]">
          <label
            title="开启后，标记「禁倒置」的货箱仅允许水平 2 向旋转"
            class="flex items-center justify-between gap-1 px-2 py-1 rounded bg-[#0a101d] border border-slate-800/90 hover:border-slate-700 cursor-pointer"
          >
            <span class="text-slate-200 truncate">禁倒置</span>
            <input
              type="checkbox"
              :checked="store.constraints.enforceKeepUp"
              @change="
                store.updateConstraints({
                  enforceKeepUp: ($event.target as HTMLInputElement).checked,
                })
              "
              class="w-3.5 h-3.5 accent-cyan-400 cursor-pointer shrink-0"
            />
          </label>

          <label
            title="开启后，易碎品顶面禁止堆放任何货物"
            class="flex items-center justify-between gap-1 px-2 py-1 rounded bg-[#0a101d] border border-slate-800/90 hover:border-slate-700 cursor-pointer"
          >
            <span class="text-slate-200 truncate">易碎防压</span>
            <input
              type="checkbox"
              :checked="store.constraints.enforceFragility"
              @change="
                store.updateConstraints({
                  enforceFragility: ($event.target as HTMLInputElement).checked,
                })
              "
              class="w-3.5 h-3.5 accent-rose-400 cursor-pointer shrink-0"
            />
          </label>

          <label
            title="开启后，按接触面积分摊校验每件货箱直接顶面承重"
            class="flex items-center justify-between gap-1 px-2 py-1 rounded bg-[#0a101d] border border-slate-800/90 hover:border-slate-700 cursor-pointer"
          >
            <span class="text-slate-200 truncate">顶面承压</span>
            <input
              type="checkbox"
              :checked="store.constraints.enforceLoadBearing"
              @change="
                store.updateConstraints({
                  enforceLoadBearing: ($event.target as HTMLInputElement).checked,
                })
              "
              class="w-3.5 h-3.5 accent-amber-400 cursor-pointer shrink-0"
            />
          </label>

          <label
            title="开启后，整车已装总重严禁超过货厢额定限重"
            class="flex items-center justify-between gap-1 px-2 py-1 rounded bg-[#0a101d] border border-slate-800/90 hover:border-slate-700 cursor-pointer"
          >
            <span class="text-slate-200 truncate">整车限载</span>
            <input
              type="checkbox"
              :checked="store.constraints.enforceWeightLimit"
              @change="
                store.updateConstraints({
                  enforceWeightLimit: ($event.target as HTMLInputElement).checked,
                })
              "
              class="w-3.5 h-3.5 accent-emerald-400 cursor-pointer shrink-0"
            />
          </label>
        </div>

        <div class="pt-1 border-t border-slate-800/80 space-y-1">
          <div class="flex justify-between">
            <span class="text-slate-200">重心安全区 (X/Z)</span>
            <span class="font-mono text-[10px] text-emerald-300">
              ±{{ Math.round(store.constraints.cogSafeXRatio * 100) }}% / ±{{
                Math.round(store.constraints.cogSafeZRatio * 100)
              }}%
            </span>
          </div>
          <div class="grid grid-cols-3 gap-1">
            <button
              v-for="p in COG_PRESETS"
              :key="p.label"
              type="button"
              :title="p.label"
              @click="
                store.updateConstraints({
                  cogSafeXRatio: p.x,
                  cogSafeZRatio: p.z,
                })
              "
              :class="[
                'py-0.5 px-1 rounded text-[10px] font-medium border cursor-pointer transition-colors',
                Math.abs(store.constraints.cogSafeXRatio - p.x) < 0.005
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white',
              ]"
            >
              {{ p.label.split(' ')[0] }}
            </button>
          </div>
        </div>
      </section>

      <!-- 3. Seeded Random Order Generator (Mulberry32) -->
      <section class="bg-[#111827] border border-slate-800/90 rounded-lg p-2 space-y-1.5">
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-slate-200 font-medium">确定性种子随机货单</span>
          <span class="font-mono text-[10px] text-slate-400">Mulberry32</span>
        </div>
        <div class="flex items-center gap-1.5">
          <div
            class="flex items-center flex-1 bg-slate-950/90 border border-slate-800 rounded px-2 py-1"
          >
            <span class="font-mono text-[10px] text-slate-400 mr-1.5">SEED</span>
            <input
              v-model.number="seedInput"
              @keydown.enter="applySeedOrder"
              type="number"
              class="w-full bg-transparent font-mono text-[11px] text-cyan-300 focus:outline-none"
            />
          </div>
          <button
            type="button"
            @click="applySeedOrder"
            class="px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-cyan-200 border border-slate-700 cursor-pointer whitespace-nowrap"
          >
            应用
          </button>
          <button
            type="button"
            @click="generateNextSeed"
            class="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 cursor-pointer whitespace-nowrap"
          >
            <Dices class="w-3.5 h-3.5" />
            <span>重排</span>
          </button>
        </div>
      </section>

      <!-- 4. SKU Manifest with + Add SKU, Click-to-Highlight in 3D, Edit & Delete -->
      <section class="space-y-1.5">
        <div class="flex items-center justify-between px-0.5 text-[11px]">
          <span class="flex items-center gap-1.5 font-semibold text-slate-200">
            <Package class="w-3.5 h-3.5 text-cyan-400" />
            <span>货物 SKU ({{ totalSkuItems }}件 · {{ totalDemandVolM3.toFixed(1) }}m³)</span>
          </span>
          <button
            type="button"
            @click="store.openAddSkuModal()"
            class="flex items-center gap-0.5 px-2 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/40 cursor-pointer whitespace-nowrap"
          >
            <Plus class="w-3 h-3" />
            <span>新增 SKU</span>
          </button>
        </div>

        <div class="space-y-1.5">
          <div
            v-for="sku in store.skus"
            :key="sku.skuId"
            @click="store.highlightSkuIn3D(sku.skuId, true)"
            title="点击在 3D 视口高亮 / 取消高亮此 SKU 的所有已装货箱"
            :class="[
              'group relative bg-[#111827] hover:bg-[#152033] border rounded-lg p-2 transition-colors cursor-pointer',
              store.highlightedSkuId === sku.skuId
                ? 'border-amber-400/75 bg-amber-950/25 ring-1 ring-amber-400/30'
                : 'border-slate-800/90 hover:border-slate-700',
            ]"
          >
            <div
              class="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full"
              :style="{ backgroundColor: sku.color }"
            />

            <div class="pl-2">
              <div class="flex items-center justify-between gap-1">
                <div class="flex items-center gap-1 min-w-0">
                  <span class="text-[11px] font-semibold text-slate-100 truncate">
                    {{ sku.name }}
                  </span>
                  <span class="text-[9.5px] px-1 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                    {{ CATEGORY_LABELS[sku.category] }}
                  </span>
                </div>
                <div class="flex items-center gap-0.5 shrink-0" @click.stop>
                  <button
                    type="button"
                    @click="store.openEditSkuModal(sku.skuId)"
                    title="编辑 SKU 参数"
                    class="p-1 rounded text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Pencil class="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    @click="store.deleteSku(sku.skuId)"
                    title="删除此 SKU"
                    class="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Trash2 class="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div class="font-mono text-[10px] text-slate-300 mt-0.5">
                {{ sku.lengthMm }}×{{ sku.widthMm }}×{{ sku.heightMm }}mm ·
                {{ sku.weightKg }}kg
                <span v-if="!sku.fragile" class="text-slate-400">
                  · 承压{{ sku.maxTopLoadKg }}kg
                </span>
              </div>

              <div
                class="flex items-center justify-between gap-1.5 mt-1.5 pt-1 border-t border-slate-800/75"
                @click.stop
              >
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    @click="store.toggleSkuFlag(sku.skuId, 'keepUp')"
                    :class="[
                      'flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] border cursor-pointer transition-colors',
                      sku.keepUp
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-700/80 hover:text-slate-200',
                    ]"
                  >
                    <ArrowUp class="w-2.5 h-2.5" />
                    <span>{{ sku.keepUp ? '禁倒置' : '6向' }}</span>
                  </button>
                  <button
                    type="button"
                    @click="store.toggleSkuFlag(sku.skuId, 'fragile')"
                    :class="[
                      'flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] border cursor-pointer transition-colors',
                      sku.fragile
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-700/80 hover:text-slate-200',
                    ]"
                  >
                    <Wine class="w-2.5 h-2.5" />
                    <span>易碎</span>
                  </button>
                </div>

                <div
                  class="flex items-center bg-slate-950 border border-slate-700/80 rounded overflow-hidden shrink-0"
                >
                  <button
                    type="button"
                    @click="store.updateSkuQuantity(sku.skuId, -1)"
                    class="px-1.5 py-0.5 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Minus class="w-3 h-3" />
                  </button>
                  <span class="font-mono text-[11px] font-semibold text-slate-100 w-6 text-center">
                    {{ sku.quantity }}
                  </span>
                  <button
                    type="button"
                    @click="store.updateSkuQuantity(sku.skuId, 1)"
                    class="px-1.5 py-0.5 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus class="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </aside>
</template>
