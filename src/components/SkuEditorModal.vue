<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { AlertTriangle, Lock, PackagePlus, Pencil, X } from 'lucide-vue-next'
import type { CargoCategory } from '../types/packing'
import { CATEGORY_LABELS, INDUSTRIAL_PALETTE } from '../presets/scenarios'
import { usePackingStore } from '../stores/packingStore'

const store = usePackingStore()

const form = reactive({
  skuId: '',
  name: '',
  category: 'standard' as CargoCategory,
  lengthMm: 700,
  widthMm: 500,
  heightMm: 500,
  weightKg: 45,
  quantity: 4,
  keepUp: true,
  fragile: false,
  maxTopLoadKg: 150,
  color: '#059669',
})

const validationError = reactive({ message: '' })

const isEditMode = computed(() => store.editingSku !== null)

watch(
  () => [store.isSkuModalOpen, store.editingSku] as const,
  ([open, sku]) => {
    if (!open) return
    validationError.message = ''
    if (sku) {
      form.skuId = sku.skuId
      form.name = sku.name
      form.category = sku.category
      form.lengthMm = sku.lengthMm
      form.widthMm = sku.widthMm
      form.heightMm = sku.heightMm
      form.weightKg = sku.weightKg
      form.quantity = sku.quantity
      form.keepUp = sku.keepUp
      form.fragile = sku.fragile
      form.maxTopLoadKg = sku.fragile ? 0 : sku.maxTopLoadKg
      form.color = sku.color
    } else {
      const nextNum = store.skus.length + 1
      form.skuId = `CUS-${String(nextNum).padStart(2, '0')}-${Math.floor(10 + Math.random() * 89)}`
      form.name = '自定义标准箱'
      form.category = 'standard'
      form.lengthMm = 700
      form.widthMm = 500
      form.heightMm = 500
      form.weightKg = 45
      form.quantity = 4
      form.keepUp = true
      form.fragile = false
      form.maxTopLoadKg = 150
      form.color = INDUSTRIAL_PALETTE.standard[0]
    }
  },
  { immediate: true }
)

function onCategoryChange(nextCat: CargoCategory) {
  form.category = nextCat
  form.color = INDUSTRIAL_PALETTE[nextCat][0]
  if (nextCat === 'fragile') {
    form.fragile = true
    form.maxTopLoadKg = 0
  }
}

watch(
  () => form.fragile,
  (isFragile) => {
    if (isFragile) {
      form.maxTopLoadKg = 0
    } else if (form.maxTopLoadKg === 0) {
      form.maxTopLoadKg = Math.max(80, Math.round(form.weightKg * 2.5))
    }
  }
)

const unitVolumeM3 = computed(() => {
  const l = Math.max(0, Number(form.lengthMm) || 0)
  const w = Math.max(0, Number(form.widthMm) || 0)
  const h = Math.max(0, Number(form.heightMm) || 0)
  return (l * w * h) / 1e9
})

const batchVolumeM3 = computed(
  () => unitVolumeM3.value * Math.max(0, Number(form.quantity) || 0)
)

const batchWeightKg = computed(
  () =>
    Math.round(
      Math.max(0, Number(form.weightKg) || 0) *
        Math.max(0, Number(form.quantity) || 0) *
        10
    ) / 10
)

// Dimension overflow warning against current container inner clearance
const dimensionWarning = computed<string | null>(() => {
  const c = store.container
  const L = Math.round(Number(form.lengthMm) || 0)
  const W = Math.round(Number(form.widthMm) || 0)
  const H = Math.round(Number(form.heightMm) || 0)
  if (L <= 0 || W <= 0 || H <= 0) return null

  const fitsUpright =
    H <= c.heightMm &&
    ((L <= c.lengthMm && W <= c.widthMm) ||
      (W <= c.lengthMm && L <= c.widthMm))

  const boxSorted = [L, W, H].sort((a, b) => a - b)
  const contSorted = [c.lengthMm, c.widthMm, c.heightMm].sort((a, b) => a - b)
  const fitsAny6 =
    boxSorted[0] <= contSorted[0] &&
    boxSorted[1] <= contSorted[1] &&
    boxSorted[2] <= contSorted[2]

  if (!fitsAny6) {
    return `尺寸预警：${L}×${W}×${H}mm 超过当前货厢内廓（${c.lengthMm}×${c.widthMm}×${c.heightMm}mm），6 向旋转均无法装入！`
  }
  if (form.keepUp && !fitsUpright) {
    return `尺寸预警：开启「禁倒置」时高度或水平尺寸超出货厢净空（${c.lengthMm}×${c.widthMm}×${c.heightMm}mm），建议缩小尺寸或关闭禁倒置。`
  }
  return null
})

const ALL_SWATCHES = Object.values(INDUSTRIAL_PALETTE).flat()

function handleSubmit() {
  const name = form.name.trim()
  if (!name) {
    validationError.message = '请填写货物名称'
    return
  }
  if (
    !Number.isInteger(form.lengthMm) ||
    !Number.isInteger(form.widthMm) ||
    !Number.isInteger(form.heightMm) ||
    form.lengthMm < 10 ||
    form.widthMm < 10 ||
    form.heightMm < 10
  ) {
    validationError.message = '长、宽、高必须为 ≥ 10 的毫米整数'
    return
  }
  if (!Number.isFinite(form.weightKg) || form.weightKg <= 0) {
    validationError.message = '单件重量必须大于 0 kg'
    return
  }
  if (!Number.isInteger(form.quantity) || form.quantity < 0 || form.quantity > 200) {
    validationError.message = '数量必须为 0 ~ 200 之间的整数'
    return
  }
  if (!form.fragile && (!Number.isFinite(form.maxTopLoadKg) || form.maxTopLoadKg < 0)) {
    validationError.message = '最大顶面承重必须为非负数'
    return
  }

  store.upsertSku({
    skuId: form.skuId.trim() || `SKU-${Date.now()}`,
    name,
    category: form.category,
    lengthMm: Math.round(form.lengthMm),
    widthMm: Math.round(form.widthMm),
    heightMm: Math.round(form.heightMm),
    weightKg: Math.round(form.weightKg * 10) / 10,
    quantity: Math.round(form.quantity),
    keepUp: form.keepUp,
    fragile: form.fragile,
    maxTopLoadKg: form.fragile ? 0 : Math.round(form.maxTopLoadKg * 10) / 10,
    color: form.color,
  })
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="store.isSkuModalOpen"
      @click.self="store.closeSkuModal()"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
    >
      <div
        class="w-full max-w-lg bg-[#0d1526]/96 backdrop-blur-xl border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden text-xs"
      >
        <!-- Header -->
        <div
          class="flex items-center justify-between px-4 py-3 bg-[#090f1d] border-b border-slate-800"
        >
          <div class="flex items-center gap-2">
            <Pencil v-if="isEditMode" class="w-4 h-4 text-cyan-400" />
            <PackagePlus v-else class="w-4 h-4 text-cyan-400" />
            <h3 class="text-sm font-semibold text-slate-100">
              {{ isEditMode ? `编辑 SKU 参数 (${form.skuId})` : '新增货物 SKU 规格' }}
            </h3>
          </div>
          <button
            type="button"
            @click="store.closeSkuModal()"
            class="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <form @submit.prevent="handleSubmit" class="p-4 space-y-3.5">
          <!-- Name + Category -->
          <div class="grid grid-cols-5 gap-2.5">
            <div class="col-span-3">
              <label class="block text-slate-400 mb-1">货物名称</label>
              <input
                v-model="form.name"
                type="text"
                required
                placeholder="例如：工业伺服机柜木箱"
                class="w-full bg-slate-950/90 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div class="col-span-2">
              <label class="block text-slate-400 mb-1">货物类别</label>
              <select
                :value="form.category"
                @change="
                  onCategoryChange(
                    ($event.target as HTMLSelectElement).value as CargoCategory
                  )
                "
                class="w-full bg-slate-950/90 border border-slate-700 rounded-md px-2 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                <option
                  v-for="(label, key) in CATEGORY_LABELS"
                  :key="key"
                  :value="key"
                  class="bg-slate-900"
                >
                  {{ label }}
                </option>
              </select>
            </div>
          </div>

          <!-- Integer mm Dimensions -->
          <div class="grid grid-cols-3 gap-2.5 font-mono">
            <div>
              <label class="block font-sans text-slate-400 mb-1">长度 L (mm 整数)</label>
              <input
                v-model.number="form.lengthMm"
                type="number"
                min="10"
                max="15000"
                step="10"
                required
                class="w-full bg-slate-950/90 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label class="block font-sans text-slate-400 mb-1">宽度 W (mm 整数)</label>
              <input
                v-model.number="form.widthMm"
                type="number"
                min="10"
                max="5000"
                step="10"
                required
                class="w-full bg-slate-950/90 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label class="block font-sans text-slate-400 mb-1">高度 H (mm 整数)</label>
              <input
                v-model.number="form.heightMm"
                type="number"
                min="10"
                max="5000"
                step="10"
                required
                class="w-full bg-slate-950/90 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <!-- Instant Dimension Overflow Warning -->
          <div
            v-if="dimensionWarning"
            class="flex items-start gap-2 px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/45 text-rose-200 text-[11px] leading-snug"
          >
            <AlertTriangle class="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{{ dimensionWarning }}</span>
          </div>

          <!-- Weight, Quantity, MaxTopLoad -->
          <div class="grid grid-cols-3 gap-2.5 font-mono">
            <div>
              <label class="block font-sans text-slate-400 mb-1">单件重量 (kg)</label>
              <input
                v-model.number="form.weightKg"
                type="number"
                min="0.1"
                max="20000"
                step="0.5"
                required
                class="w-full bg-slate-950/90 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label class="block font-sans text-slate-400 mb-1">装载数量 (件)</label>
              <input
                v-model.number="form.quantity"
                type="number"
                min="0"
                max="200"
                step="1"
                required
                class="w-full bg-slate-950/90 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label class="block font-sans text-slate-400 mb-1 flex items-center gap-1">
                <span>顶面耐压 (kg)</span>
                <Lock v-if="form.fragile" class="w-3 h-3 text-rose-400" />
              </label>
              <input
                v-model.number="form.maxTopLoadKg"
                type="number"
                min="0"
                max="30000"
                step="10"
                :disabled="form.fragile"
                class="w-full bg-slate-950/90 border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100 disabled:opacity-45 disabled:cursor-not-allowed focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <!-- KeepUp & Fragile Switches -->
          <div class="flex flex-wrap items-center gap-5 pt-0.5">
            <label class="flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                v-model="form.keepUp"
                type="checkbox"
                class="w-4 h-4 accent-cyan-400 rounded cursor-pointer"
              />
              <span>禁倒置 (keepUp · 仅水平 2 向旋转)</span>
            </label>
            <label class="flex items-center gap-2 cursor-pointer text-rose-300">
              <input
                v-model="form.fragile"
                type="checkbox"
                class="w-4 h-4 accent-rose-400 rounded cursor-pointer"
              />
              <span>易碎品 (fragile · 锁定顶面耐压为 0)</span>
            </label>
          </div>

          <div
            v-if="form.fragile"
            class="text-[10px] text-rose-300/90 bg-rose-500/10 border border-rose-500/25 rounded px-2.5 py-1.5"
          >
            已开启易碎保护：顶面最大承重已自动锁定为 0 kg，算法将严禁任何货箱直接压在其顶面。
          </div>

          <!-- Industrial Color Swatches + Custom Color Picker -->
          <div>
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-slate-400">工业色板 / 自定义识别色</span>
              <label class="flex items-center gap-1.5 text-[10px] text-slate-400 cursor-pointer">
                <span class="font-mono">{{ form.color }}</span>
                <input
                  v-model="form.color"
                  type="color"
                  class="w-5 h-5 rounded border border-slate-700 bg-transparent cursor-pointer"
                />
              </label>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="swatch in ALL_SWATCHES"
                :key="swatch"
                type="button"
                @click="form.color = swatch"
                :class="[
                  'w-5 h-5 rounded transition-transform cursor-pointer',
                  form.color.toLowerCase() === swatch.toLowerCase()
                    ? 'ring-2 ring-white scale-110'
                    : 'opacity-75 hover:opacity-100',
                ]"
                :style="{ backgroundColor: swatch }"
              />
            </div>
          </div>

          <!-- Real-Time Preview Metrics -->
          <div
            class="grid grid-cols-3 gap-2 bg-[#090e19] border border-slate-800 rounded-lg px-3 py-2 font-mono text-[11px]"
          >
            <div>
              <div class="font-sans text-[10px] text-slate-500">单件体积</div>
              <div class="text-cyan-300 font-semibold">
                {{ unitVolumeM3.toFixed(3) }} m³
              </div>
            </div>
            <div>
              <div class="font-sans text-[10px] text-slate-500">批次总体积</div>
              <div class="text-slate-200 font-semibold">
                {{ batchVolumeM3.toFixed(2) }} m³
              </div>
            </div>
            <div>
              <div class="font-sans text-[10px] text-slate-500">批次总重</div>
              <div class="text-emerald-300 font-semibold">
                {{ batchWeightKg }} kg
              </div>
            </div>
          </div>

          <!-- Form Error -->
          <div
            v-if="validationError.message"
            class="text-[11px] text-rose-300 bg-rose-500/15 border border-rose-500/35 rounded px-2.5 py-1.5"
          >
            {{ validationError.message }}
          </div>

          <!-- Footer Actions -->
          <div class="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              @click="store.closeSkuModal()"
              class="px-3 py-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              class="px-4 py-1.5 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold cursor-pointer"
            >
              {{ isEditMode ? '保存修改并重算' : '新增 SKU 并重算' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
