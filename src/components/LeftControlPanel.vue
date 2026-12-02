<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  ArrowUp,
  Dices,
  Minus,
  Package,
  PanelLeftClose,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Truck,
  Wine,
} from 'lucide-vue-next'
import type {
  CargoCategory,
  CargoSku,
  ContainerSpec,
  PackingConstraints,
} from '../types/packing'
import {
  CATEGORY_LABELS,
  CONTAINER_CATALOG,
  INDUSTRIAL_PALETTE,
} from '../presets'

const props = defineProps<{
  container: ContainerSpec
  constraints: PackingConstraints
  skus: CargoSku[]
  seed: number
}>()

const emit = defineEmits<{
  (e: 'collapse'): void
  (e: 'update:container', spec: ContainerSpec): void
  (e: 'update:constraints', patch: Partial<PackingConstraints>): void
  (e: 'update-sku', skuId: string, patch: Partial<CargoSku>): void
  (e: 'delete-sku', skuId: string): void
  (e: 'add-sku', sku: CargoSku): void
  (e: 'generate-seeded', seed: number): void
}>()

const activeTab = ref<'skus' | 'constraints'>('skus')
const showAddForm = ref(false)
const localSeed = ref(props.seed)

const newSkuForm = reactive({
  name: '工业标准周转箱',
  category: 'standard' as CargoCategory,
  lengthMm: 800,
  widthMm: 600,
  heightMm: 550,
  weightKg: 65,
  quantity: 4,
  keepUp: true,
  fragile: false,
  maxTopLoadKg: 220,
})

const totalQty = computed(() =>
  props.skus.reduce((s, k) => s + k.quantity, 0)
)
const totalVolM3 = computed(() =>
  props.skus.reduce(
    (s, k) => s + ((k.lengthMm * k.widthMm * k.heightMm) / 1e9) * k.quantity,
    0
  )
)
const totalWeightKg = computed(() =>
  props.skus.reduce((s, k) => s + k.weightKg * k.quantity, 0)
)
const containerVolM3 = computed(
  () =>
    (props.container.lengthMm *
      props.container.widthMm *
      props.container.heightMm) /
    1e9
)

function selectCatalogContainer(spec: ContainerSpec) {
  emit('update:container', { ...spec })
}

function patchContainerDim(
  field: 'lengthMm' | 'widthMm' | 'heightMm' | 'maxWeightKg',
  val: number
) {
  const safeVal = Math.max(100, Math.round(val))
  emit('update:container', {
    ...props.container,
    id: 'custom',
    name: '自定义货厢规格',
    [field]: safeVal,
  })
}

function submitNewSku() {
  const palette = INDUSTRIAL_PALETTE[newSkuForm.category]
  const color = palette[props.skus.length % palette.length]
  emit('add-sku', {
    skuId: `SKU-${String(props.skus.length + 1).padStart(2, '0')}-${Math.floor(Math.random() * 90 + 10)}`,
    name: newSkuForm.name.trim() || '自定义货箱',
    category: newSkuForm.category,
    lengthMm: Math.max(100, Math.round(newSkuForm.lengthMm)),
    widthMm: Math.max(100, Math.round(newSkuForm.widthMm)),
    heightMm: Math.max(100, Math.round(newSkuForm.heightMm)),
    weightKg: Math.max(0.5, Math.round(newSkuForm.weightKg * 10) / 10),
    quantity: Math.max(1, Math.min(80, Math.round(newSkuForm.quantity))),
    keepUp: newSkuForm.keepUp,
    fragile: newSkuForm.fragile,
    maxTopLoadKg: newSkuForm.fragile
      ? 0
      : Math.max(0, Math.round(newSkuForm.maxTopLoadKg)),
    color,
  })
  showAddForm.value = false
}

function triggerNewRandomSeed() {
  const nextSeed = ((localSeed.value * 1664525 + 1013904223) >>> 0) % 999999
  localSeed.value = nextSeed === 0 ? 135791 : nextSeed
  emit('generate-seeded', localSeed.value)
}
</script>

<template>
  <aside
    class="w-[264px] min-[1440px]:w-[300px] shrink-0 bg-[#0b111e] border-r border-slate-800/90 flex flex-col h-full overflow-hidden select-none"
  >
    <!-- Header Tabs + Collapse Button -->
    <div
      class="flex items-center justify-between gap-1 p-1.5 bg-[#080d17] border-b border-slate-800/80 shrink-0"
    >
      <div class="grid grid-cols-2 gap-1 flex-1">
        <button
          type="button"
          @click="activeTab = 'skus'"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium transition-all cursor-pointer',
            activeTab === 'skus'
              ? 'bg-slate-800 text-cyan-300 border border-cyan-500/35'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          <Package class="w-3.5 h-3.5" />
          <span>货单 SKU</span>
          <span class="font-mono text-[10px] px-1 rounded bg-slate-900 text-slate-300">
            {{ totalQty }}
          </span>
        </button>
        <button
          type="button"
          @click="activeTab = 'constraints'"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium transition-all cursor-pointer',
            activeTab === 'constraints'
              ? 'bg-slate-800 text-cyan-300 border border-cyan-500/35'
              : 'text-slate-400 hover:text-slate-200 border border-transparent',
          ]"
        >
          <SlidersHorizontal class="w-3.5 h-3.5" />
          <span>货厢与约束</span>
        </button>
      </div>
      <button
        type="button"
        @click="emit('collapse')"
        title="折叠左侧控制栏"
        class="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
      >
        <PanelLeftClose class="w-3.5 h-3.5" />
      </button>
    </div>

    <!-- TAB 1: SKU MANIFEST & SEEDED GENERATOR -->
    <div v-if="activeTab === 'skus'" class="flex flex-col flex-1 min-h-0">
      <!-- Compact Container Info + Demand Summary -->
      <div class="p-2.5 border-b border-slate-800/80 bg-slate-900/40 shrink-0 space-y-2">
        <div class="flex items-center justify-between text-[10px] text-slate-400 font-mono">
          <span class="truncate text-slate-300 font-sans font-medium">
            {{ container.name }}
          </span>
          <span>
            {{ container.lengthMm }}×{{ container.widthMm }}×{{ container.heightMm }}mm
          </span>
        </div>

        <div class="grid grid-cols-2 gap-1.5 text-[11px]">
          <div class="bg-[#0e1626] border border-slate-800 rounded px-2 py-1">
            <div class="text-[10px] text-slate-400">待装体积 / 容积</div>
            <div class="font-mono font-semibold text-slate-100 flex justify-between mt-0.5">
              <span>{{ totalVolM3.toFixed(1) }}m³</span>
              <span
                :class="
                  totalVolM3 > containerVolM3
                    ? 'text-rose-400'
                    : 'text-cyan-400'
                "
              >
                {{ Math.round((totalVolM3 / containerVolM3) * 100) }}%
              </span>
            </div>
          </div>
          <div class="bg-[#0e1626] border border-slate-800 rounded px-2 py-1">
            <div class="text-[10px] text-slate-400">待装重量 / 限载</div>
            <div class="font-mono font-semibold text-slate-100 flex justify-between mt-0.5">
              <span>{{ Math.round(totalWeightKg) }}kg</span>
              <span
                :class="
                  totalWeightKg > container.maxWeightKg
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                "
              >
                {{ Math.round((totalWeightKg / container.maxWeightKg) * 100) }}%
              </span>
            </div>
          </div>
        </div>

        <!-- Deterministic Mulberry32 Seed Generator Bar -->
        <div class="flex items-center gap-1">
          <div class="flex items-center flex-1 bg-slate-950/80 border border-slate-800 rounded px-1.5 py-0.5">
            <span class="text-[10px] font-mono text-slate-500 mr-1">SEED</span>
            <input
              v-model.number="localSeed"
              type="number"
              class="w-full bg-transparent text-[11px] font-mono text-cyan-300 focus:outline-none"
            />
          </div>
          <button
            type="button"
            @click="emit('generate-seeded', localSeed)"
            title="按当前 Seed 确定性生成订单（同种子 100% 复现）"
            class="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700/80 cursor-pointer"
          >
            <RefreshCw class="w-3 h-3" />
          </button>
          <button
            type="button"
            @click="triggerNewRandomSeed"
            title="切换新种子并生成随机订单"
            class="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700/80 cursor-pointer whitespace-nowrap"
          >
            <Dices class="w-3 h-3" />
            <span>随机</span>
          </button>
          <button
            type="button"
            @click="showAddForm = !showAddForm"
            class="flex items-center gap-0.5 px-2 py-1 rounded text-[11px] font-medium bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/40 cursor-pointer whitespace-nowrap"
          >
            <Plus class="w-3 h-3" />
            <span>新增</span>
          </button>
        </div>

        <!-- Inline Quick Add SKU Drawer -->
        <form
          v-if="showAddForm"
          @submit.prevent="submitNewSku"
          class="bg-[#0e1729] border border-cyan-500/35 rounded-lg p-2 space-y-2 text-[11px]"
        >
          <div class="grid grid-cols-2 gap-1.5">
            <input
              v-model="newSkuForm.name"
              placeholder="货物名称"
              class="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100 focus:outline-none focus:border-cyan-400"
            />
            <select
              v-model="newSkuForm.category"
              class="bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-200 focus:outline-none focus:border-cyan-400"
            >
              <option value="heavy">重型机电</option>
              <option value="pallet">标准托盘</option>
              <option value="standard">常规箱件</option>
              <option value="long">长条异形</option>
              <option value="fragile">易碎品</option>
            </select>
          </div>
          <div class="grid grid-cols-3 gap-1.5 font-mono">
            <input
              v-model.number="newSkuForm.lengthMm"
              type="number"
              min="100"
              step="10"
              placeholder="长mm"
              title="长度 (mm)"
              class="bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            />
            <input
              v-model.number="newSkuForm.widthMm"
              type="number"
              min="100"
              step="10"
              placeholder="宽mm"
              title="宽度 (mm)"
              class="bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            />
            <input
              v-model.number="newSkuForm.heightMm"
              type="number"
              min="100"
              step="10"
              placeholder="高mm"
              title="高度 (mm)"
              class="bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            />
          </div>
          <div class="grid grid-cols-3 gap-1.5 font-mono">
            <input
              v-model.number="newSkuForm.weightKg"
              type="number"
              min="1"
              step="0.5"
              title="单重 (kg)"
              placeholder="重kg"
              class="bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            />
            <input
              v-model.number="newSkuForm.quantity"
              type="number"
              min="1"
              max="80"
              title="数量"
              placeholder="件数"
              class="bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            />
            <input
              v-model.number="newSkuForm.maxTopLoadKg"
              type="number"
              min="0"
              :disabled="newSkuForm.fragile"
              title="顶面最大承重 (kg)"
              placeholder="承压kg"
              class="bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100 disabled:opacity-40"
            />
          </div>
          <div class="flex items-center justify-between pt-1">
            <div class="flex items-center gap-2.5 text-[10px]">
              <label class="flex items-center gap-1 cursor-pointer">
                <input v-model="newSkuForm.keepUp" type="checkbox" class="accent-cyan-400" />
                <span>禁倒置</span>
              </label>
              <label class="flex items-center gap-1 cursor-pointer text-rose-300">
                <input v-model="newSkuForm.fragile" type="checkbox" class="accent-rose-400" />
                <span>易碎</span>
              </label>
            </div>
            <button
              type="submit"
              class="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px] cursor-pointer"
            >
              加入货单
            </button>
          </div>
        </form>
      </div>

      <!-- Scrollable SKU Cards -->
      <div class="flex-1 overflow-y-auto p-2 space-y-1.5">
        <div
          v-for="sku in skus"
          :key="sku.skuId"
          class="group relative bg-[#11192b] hover:bg-[#152036] border border-slate-800/90 hover:border-slate-700 rounded-lg p-2 transition-all"
        >
          <div
            class="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full"
            :style="{ backgroundColor: sku.color }"
          />

          <div class="pl-2">
            <div class="flex items-start justify-between gap-1">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs font-semibold text-slate-100 truncate">
                    {{ sku.name }}
                  </span>
                  <span
                    class="text-[9px] px-1 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0"
                  >
                    {{ CATEGORY_LABELS[sku.category] }}
                  </span>
                </div>
                <div class="font-mono text-[10px] text-slate-400 mt-0.5">
                  {{ sku.lengthMm }}×{{ sku.widthMm }}×{{ sku.heightMm }}mm ·
                  {{ sku.weightKg }}kg
                  <span v-if="!sku.fragile" class="text-slate-500">
                    · 承压{{ sku.maxTopLoadKg }}kg
                  </span>
                </div>
              </div>
              <button
                type="button"
                @click="emit('delete-sku', sku.skuId)"
                title="删除此 SKU"
                class="p-1 text-slate-600 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <Trash2 class="w-3 h-3" />
              </button>
            </div>

            <div
              class="flex items-center justify-between gap-1 mt-1.5 pt-1.5 border-t border-slate-800/80"
            >
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  @click="emit('update-sku', sku.skuId, { keepUp: !sku.keepUp })"
                  title="切换是否允许 6 向翻转"
                  :class="[
                    'flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] border cursor-pointer transition-colors',
                    sku.keepUp
                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                      : 'bg-slate-900 text-slate-500 border-slate-800 hover:text-slate-300',
                  ]"
                >
                  <ArrowUp class="w-2.5 h-2.5" />
                  <span>{{ sku.keepUp ? '禁倒置' : '6向' }}</span>
                </button>
                <button
                  type="button"
                  @click="
                    emit('update-sku', sku.skuId, {
                      fragile: !sku.fragile,
                      maxTopLoadKg: !sku.fragile
                        ? 0
                        : Math.max(120, Math.round(sku.weightKg * 2.5)),
                    })
                  "
                  title="切换易碎属性（禁止上压）"
                  :class="[
                    'flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] border cursor-pointer transition-colors',
                    sku.fragile
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                      : 'bg-slate-900 text-slate-500 border-slate-800 hover:text-slate-300',
                  ]"
                >
                  <Wine class="w-2.5 h-2.5" />
                  <span>易碎</span>
                </button>
              </div>

              <!-- Qty Stepper -->
              <div
                class="flex items-center bg-slate-950/90 border border-slate-700/80 rounded overflow-hidden shrink-0"
              >
                <button
                  type="button"
                  @click="
                    emit('update-sku', sku.skuId, {
                      quantity: Math.max(0, sku.quantity - 1),
                    })
                  "
                  class="px-1.5 py-0.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Minus class="w-3 h-3" />
                </button>
                <span class="font-mono text-[11px] font-semibold text-slate-100 w-6 text-center">
                  {{ sku.quantity }}
                </span>
                <button
                  type="button"
                  @click="
                    emit('update-sku', sku.skuId, {
                      quantity: Math.min(80, sku.quantity + 1),
                    })
                  "
                  class="px-1.5 py-0.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus class="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB 2: CONTAINER SPEC & REAL-TIME CONSTRAINTS -->
    <div v-else class="flex-1 overflow-y-auto p-2.5 space-y-3 text-xs">
      <!-- Container Quick Specs -->
      <div class="bg-[#11192b] border border-slate-800 rounded-lg p-2.5 space-y-2.5">
        <div class="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-400">
          <Truck class="w-3.5 h-3.5" />
          <span>货厢规格（整数 mm）</span>
        </div>

        <div class="grid grid-cols-2 gap-1.5">
          <button
            v-for="spec in CONTAINER_CATALOG"
            :key="spec.id"
            type="button"
            @click="selectCatalogContainer(spec)"
            :class="[
              'px-2 py-1.5 rounded text-left border transition-all cursor-pointer',
              container.id === spec.id
                ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200',
            ]"
          >
            <div class="text-[11px] font-semibold truncate">{{ spec.name.split(' ')[0] }}</div>
            <div class="font-mono text-[9px] text-slate-500">
              {{ spec.lengthMm }}×{{ spec.widthMm }}×{{ spec.heightMm }}
            </div>
          </button>
        </div>

        <div class="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
          <div>
            <label class="block text-[10px] text-slate-500 mb-0.5">长 L(mm)</label>
            <input
              :value="container.lengthMm"
              @change="
                patchContainerDim(
                  'lengthMm',
                  Number(($event.target as HTMLInputElement).value)
                )
              "
              type="number"
              min="1500"
              max="15000"
              step="50"
              class="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            />
          </div>
          <div>
            <label class="block text-[10px] text-slate-500 mb-0.5">宽 W(mm)</label>
            <input
              :value="container.widthMm"
              @change="
                patchContainerDim(
                  'widthMm',
                  Number(($event.target as HTMLInputElement).value)
                )
              "
              type="number"
              min="1000"
              max="3200"
              step="20"
              class="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            />
          </div>
          <div>
            <label class="block text-[10px] text-slate-500 mb-0.5">高 H(mm)</label>
            <input
              :value="container.heightMm"
              @change="
                patchContainerDim(
                  'heightMm',
                  Number(($event.target as HTMLInputElement).value)
                )
              "
              type="number"
              min="1000"
              max="3200"
              step="20"
              class="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            />
          </div>
        </div>

        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] text-slate-400">额定载重上限 (kg)</span>
          <input
            :value="container.maxWeightKg"
            @change="
              patchContainerDim(
                'maxWeightKg',
                Number(($event.target as HTMLInputElement).value)
              )
            "
            type="number"
            min="500"
            max="40000"
            step="100"
            class="w-28 bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono text-right text-slate-100"
          />
        </div>
      </div>

      <!-- Real-Time Physics Constraint Toggles -->
      <div class="bg-[#11192b] border border-slate-800 rounded-lg p-2.5 space-y-3">
        <div class="text-[11px] font-semibold text-amber-400">
          实时物理约束开关（即时重算对比）
        </div>

        <div>
          <div class="flex justify-between text-[11px] mb-1">
            <span class="text-slate-300">最小底面支撑率</span>
            <span class="font-mono text-cyan-300 font-semibold">
              {{ Math.round(constraints.minSupportRatio * 100) }}%
            </span>
          </div>
          <input
            :value="Math.round(constraints.minSupportRatio * 100)"
            @input="
              emit('update:constraints', {
                minSupportRatio:
                  Number(($event.target as HTMLInputElement).value) / 100,
              })
            "
            type="range"
            min="50"
            max="100"
            step="5"
            class="w-full h-1.5 bg-slate-800 rounded-lg cursor-pointer"
          />
        </div>

        <div class="space-y-2 pt-1 border-t border-slate-800/90">
          <label class="flex items-center justify-between cursor-pointer">
            <div>
              <div class="text-slate-200 font-medium">启用禁倒置 (keepUp)</div>
              <div class="text-[10px] text-slate-500">仅允许绕 Y 轴水平 2 向旋转</div>
            </div>
            <input
              type="checkbox"
              :checked="constraints.enforceKeepUp"
              @change="
                emit('update:constraints', {
                  enforceKeepUp: ($event.target as HTMLInputElement).checked,
                })
              "
              class="w-4 h-4 accent-cyan-400 cursor-pointer"
            />
          </label>

          <label class="flex items-center justify-between cursor-pointer">
            <div>
              <div class="text-slate-200 font-medium">启用易碎防压 (fragile)</div>
              <div class="text-[10px] text-slate-500">禁止任何货物直接压在易碎件顶面</div>
            </div>
            <input
              type="checkbox"
              :checked="constraints.enforceFragility"
              @change="
                emit('update:constraints', {
                  enforceFragility: ($event.target as HTMLInputElement).checked,
                })
              "
              class="w-4 h-4 accent-rose-400 cursor-pointer"
            />
          </label>

          <label class="flex items-center justify-between cursor-pointer">
            <div>
              <div class="text-slate-200 font-medium">启用顶面耐压校验</div>
              <div class="text-[10px] text-slate-500">
                直接接触荷载按面积占比分摊不超 maxTopLoadKg
              </div>
            </div>
            <input
              type="checkbox"
              :checked="constraints.enforceLoadBearing"
              @change="
                emit('update:constraints', {
                  enforceLoadBearing: ($event.target as HTMLInputElement).checked,
                })
              "
              class="w-4 h-4 accent-amber-400 cursor-pointer"
            />
          </label>

          <label class="flex items-center justify-between cursor-pointer">
            <div>
              <div class="text-slate-200 font-medium">启用整车限重校验</div>
              <div class="text-[10px] text-slate-500">
                总装重量不得超出 {{ container.maxWeightKg }}kg
              </div>
            </div>
            <input
              type="checkbox"
              :checked="constraints.enforceWeightLimit"
              @change="
                emit('update:constraints', {
                  enforceWeightLimit: ($event.target as HTMLInputElement).checked,
                })
              "
              class="w-4 h-4 accent-emerald-400 cursor-pointer"
            />
          </label>
        </div>

        <div class="pt-2 border-t border-slate-800/90 space-y-1.5">
          <div class="flex justify-between text-[11px]">
            <span class="text-slate-400">重心 X 轴安全区阈值</span>
            <span class="font-mono text-emerald-300">
              ±{{ Math.round(constraints.cogSafeXRatio * 100) }}%
            </span>
          </div>
          <div class="flex justify-between text-[11px]">
            <span class="text-slate-400">重心 Z 轴安全区阈值</span>
            <span class="font-mono text-emerald-300">
              ±{{ Math.round(constraints.cogSafeZRatio * 100) }}%
            </span>
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>
