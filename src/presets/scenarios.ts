import type {
  CargoCategory,
  CargoSku,
  ContainerSpec,
  PackingConstraints,
  PresetScenario,
} from '../types/packing'
import { createMulberry32, randInt, randStep } from '../engine/rng'

export const DEFAULT_CONSTRAINTS: PackingConstraints = {
  minSupportRatio: 0.75,
  enforceKeepUp: true,
  enforceFragility: true,
  enforceLoadBearing: true,
  enforceWeightLimit: true,
  cogSafeXRatio: 0.15,
  cogSafeZRatio: 0.1,
}

export const CONTAINER_CATALOG: ContainerSpec[] = [
  {
    id: '20gp',
    name: '20GP 标准海运集装箱',
    lengthMm: 5898,
    widthMm: 2352,
    heightMm: 2393,
    maxWeightKg: 28000,
    description: 'ISO 20 尺标准干货箱，内部容积 33.2 m³，额定载重 28 吨',
  },
  {
    id: '42m-van',
    name: '4.2 米城配厢式货车',
    lengthMm: 4200,
    widthMm: 2100,
    heightMm: 2100,
    maxWeightKg: 4500,
    description: '城配主力 4.2m 厢式货车，内部容积 18.5 m³，限载 4.5 吨',
  },
  {
    id: '96m-van',
    name: '9.6 米干线厢式货车',
    lengthMm: 9600,
    widthMm: 2400,
    heightMm: 2500,
    maxWeightKg: 18000,
    description: '城际干线 9.6m 高厢车，内部容积 57.6 m³，限载 18 吨',
  },
  {
    id: '40hq',
    name: '40HQ 超高海运集装箱',
    lengthMm: 12032,
    widthMm: 2352,
    heightMm: 2698,
    maxWeightKg: 26500,
    description: 'ISO 40 尺高柜，内部容积 76.3 m³，适合大宗轻抛货出海',
  },
]

export const INDUSTRIAL_PALETTE: Record<CargoCategory, string[]> = {
  heavy: ['#d97706', '#ea580c', '#b45309'],
  pallet: ['#0284c7', '#2563eb', '#0369a1'],
  standard: ['#059669', '#0d9488', '#16a34a'],
  fragile: ['#e11d48', '#db2777', '#be123c'],
  long: ['#7c3aed', '#6366f1', '#8b5cf6'],
}

export const CATEGORY_LABELS: Record<CargoCategory, string> = {
  heavy: '重型机电',
  pallet: '标准托盘',
  standard: '常规箱件',
  fragile: '易碎品',
  long: '长条异形',
}

/**
 * Three high-contrast built-in presets per SPEC.md Section 4:
 * 1. 20GP Standard Sea Container (~38 items)
 * 2. 4.2m Urban Box Truck (~28 items)
 * 3. E-commerce High-Frequency Multi-SKU Stress Test (68 items)
 */
export const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'preset-20gp',
    name: '20GP 标准海运集装箱',
    shortLabel: '20GP 海运混装',
    badge: '38件 · 均衡配载',
    description:
      '5898×2352×2393mm 国际海运 20 尺标准箱，多品类工业木箱、标准托盘、长条管材与精密防震箱混装，主打高容积率与均衡重心。',
    seed: 202601,
    container: CONTAINER_CATALOG[0],
    skus: [
      {
        skuId: 'GP-PLT-01',
        name: '欧标机电托盘箱',
        category: 'pallet',
        lengthMm: 1200,
        widthMm: 1000,
        heightMm: 1100,
        weightKg: 820,
        quantity: 6,
        keepUp: true,
        fragile: false,
        maxTopLoadKg: 1400,
        color: '#0284c7',
      },
      {
        skuId: 'GP-HVY-02',
        name: '工业变频器重箱',
        category: 'heavy',
        lengthMm: 1150,
        widthMm: 900,
        heightMm: 950,
        weightKg: 960,
        quantity: 5,
        keepUp: true,
        fragile: false,
        maxTopLoadKg: 1800,
        color: '#d97706',
      },
      {
        skuId: 'GP-STD-03',
        name: '五金标准出口箱',
        category: 'standard',
        lengthMm: 900,
        widthMm: 720,
        heightMm: 740,
        weightKg: 260,
        quantity: 12,
        keepUp: false,
        fragile: false,
        maxTopLoadKg: 650,
        color: '#059669',
      },
      {
        skuId: 'GP-LNG-04',
        name: '导轨型材长箱',
        category: 'long',
        lengthMm: 1800,
        widthMm: 520,
        heightMm: 480,
        weightKg: 310,
        quantity: 6,
        keepUp: true,
        fragile: false,
        maxTopLoadKg: 500,
        color: '#7c3aed',
      },
      {
        skuId: 'GP-FRG-05',
        name: '光学检测仪防震箱',
        category: 'fragile',
        lengthMm: 860,
        widthMm: 620,
        heightMm: 520,
        weightKg: 68,
        quantity: 9,
        keepUp: true,
        fragile: true,
        maxTopLoadKg: 0,
        color: '#e11d48',
      },
    ],
  },
  {
    id: 'preset-42m-city',
    name: '4.2 米城配厢式货车',
    shortLabel: '4.2m 城配载重',
    badge: '28件 · 耐压防碎',
    description:
      '4200×2100×2100mm 城配主力厢车，包含重型机电底座、中载常规纸箱与易碎轻货，重点校验耐压极限、禁倒置与重心安全区。',
    seed: 202602,
    container: CONTAINER_CATALOG[1],
    skus: [
      {
        skuId: 'CT-HVY-01',
        name: '重型机电底座',
        category: 'heavy',
        lengthMm: 1050,
        widthMm: 850,
        heightMm: 780,
        weightKg: 420,
        quantity: 4,
        keepUp: true,
        fragile: false,
        maxTopLoadKg: 750,
        color: '#ea580c',
      },
      {
        skuId: 'CT-PLT-02',
        name: '商用冷链机柜',
        category: 'pallet',
        lengthMm: 950,
        widthMm: 780,
        heightMm: 1020,
        weightKg: 215,
        quantity: 4,
        keepUp: true,
        fragile: false,
        maxTopLoadKg: 260,
        color: '#2563eb',
      },
      {
        skuId: 'CT-STD-03',
        name: '标准配货纸箱 A',
        category: 'standard',
        lengthMm: 750,
        widthMm: 600,
        heightMm: 580,
        weightKg: 76,
        quantity: 9,
        keepUp: false,
        fragile: false,
        maxTopLoadKg: 220,
        color: '#0d9488',
      },
      {
        skuId: 'CT-LNG-04',
        name: '铝合金支架长箱',
        category: 'long',
        lengthMm: 1450,
        widthMm: 450,
        heightMm: 420,
        weightKg: 88,
        quantity: 4,
        keepUp: true,
        fragile: false,
        maxTopLoadKg: 180,
        color: '#6366f1',
      },
      {
        skuId: 'CT-FRG-05',
        name: '医疗玻璃耗材箱',
        category: 'fragile',
        lengthMm: 720,
        widthMm: 520,
        heightMm: 460,
        weightKg: 28,
        quantity: 7,
        keepUp: true,
        fragile: true,
        maxTopLoadKg: 0,
        color: '#e11d48',
      },
    ],
  },
  {
    id: 'preset-ecommerce-stress',
    name: '电商高频多 SKU 压测',
    shortLabel: '电商 68件压测',
    badge: '68件 · 拉开算法差距',
    description:
      '4200×2100×2100mm 货厢装入 68 件高度异构的电商多规格碎单（总体积约 15.1m³，覆盖长条、家电大箱、中小周转箱与易碎品），充分拉开极点法与层砌基线的利用率差距。',
    seed: 202603,
    container: CONTAINER_CATALOG[1],
    skus: [
      {
        skuId: 'EC-BIG-01',
        name: '滚筒洗衣机大箱',
        category: 'pallet',
        lengthMm: 820,
        widthMm: 720,
        heightMm: 940,
        weightKg: 82,
        quantity: 6,
        keepUp: true,
        fragile: false,
        maxTopLoadKg: 220,
        color: '#0284c7',
      },
      {
        skuId: 'EC-HVY-02',
        name: '储能逆变器电源箱',
        category: 'heavy',
        lengthMm: 780,
        widthMm: 580,
        heightMm: 580,
        weightKg: 98,
        quantity: 8,
        keepUp: true,
        fragile: false,
        maxTopLoadKg: 360,
        color: '#d97706',
      },
      {
        skuId: 'EC-LNG-03',
        name: '智能晾衣架长条箱',
        category: 'long',
        lengthMm: 1480,
        widthMm: 420,
        heightMm: 400,
        weightKg: 42,
        quantity: 7,
        keepUp: false,
        fragile: false,
        maxTopLoadKg: 180,
        color: '#7c3aed',
      },
      {
        skuId: 'EC-MD-04',
        name: '小家电中号纸箱',
        category: 'standard',
        lengthMm: 720,
        widthMm: 540,
        heightMm: 540,
        weightKg: 38,
        quantity: 14,
        keepUp: false,
        fragile: false,
        maxTopLoadKg: 170,
        color: '#059669',
      },
      {
        skuId: 'EC-SM-05',
        name: '日化美妆快消箱',
        category: 'standard',
        lengthMm: 600,
        widthMm: 460,
        heightMm: 440,
        weightKg: 28,
        quantity: 15,
        keepUp: false,
        fragile: false,
        maxTopLoadKg: 130,
        color: '#14b8a6',
      },
      {
        skuId: 'EC-MINI-06',
        name: '3C 配件紧凑周转箱',
        category: 'standard',
        lengthMm: 500,
        widthMm: 420,
        heightMm: 380,
        weightKg: 21,
        quantity: 10,
        keepUp: false,
        fragile: false,
        maxTopLoadKg: 110,
        color: '#0ea5e9',
      },
      {
        skuId: 'EC-FRG-07',
        name: '4K 显示器易碎箱',
        category: 'fragile',
        lengthMm: 820,
        widthMm: 360,
        heightMm: 560,
        weightKg: 18,
        quantity: 8,
        keepUp: true,
        fragile: true,
        maxTopLoadKg: 0,
        color: '#e11d48',
      },
    ],
  },
]

/**
 * Deterministic Mulberry32 seeded random cargo manifest generator.
 * Same seed + same container specification guarantees 100% reproducible output.
 */
export function generateSeededSkus(
  seed: number,
  container: ContainerSpec
): CargoSku[] {
  const rng = createMulberry32(seed)
  const containerVolM3 =
    (container.lengthMm * container.widthMm * container.heightMm) / 1e9
  const targetVolM3 = containerVolM3 * 0.88

  const templates: Array<{
    category: CargoCategory
    name: string
    lRange: [number, number]
    wRange: [number, number]
    hRange: [number, number]
    wtRange: [number, number]
    keepUp: boolean
    fragile: boolean
    color: string
  }> = [
    {
      category: 'heavy',
      name: '工业动力重箱',
      lRange: [750, 1150],
      wRange: [600, 900],
      hRange: [550, 850],
      wtRange: [180, 480],
      keepUp: true,
      fragile: false,
      color: '#d97706',
    },
    {
      category: 'pallet',
      name: '标准联运托盘件',
      lRange: [850, 1200],
      wRange: [700, 1000],
      hRange: [700, 1050],
      wtRange: [120, 320],
      keepUp: true,
      fragile: false,
      color: '#0284c7',
    },
    {
      category: 'standard',
      name: '通用配货纸箱 A',
      lRange: [520, 780],
      wRange: [400, 620],
      hRange: [400, 600],
      wtRange: [28, 85],
      keepUp: false,
      fragile: false,
      color: '#059669',
    },
    {
      category: 'long',
      name: '型材管件长箱',
      lRange: [1200, Math.min(1850, container.lengthMm - 400)],
      wRange: [340, 520],
      hRange: [320, 480],
      wtRange: [45, 130],
      keepUp: false,
      fragile: false,
      color: '#7c3aed',
    },
    {
      category: 'standard',
      name: '快消补货紧凑箱',
      lRange: [420, 620],
      wRange: [340, 480],
      hRange: [320, 460],
      wtRange: [18, 48],
      keepUp: false,
      fragile: false,
      color: '#14b8a6',
    },
    {
      category: 'fragile',
      name: '精密仪器易碎箱',
      lRange: [540, 840],
      wRange: [340, 560],
      hRange: [380, 560],
      wtRange: [14, 38],
      keepUp: true,
      fragile: true,
      color: '#e11d48',
    },
  ]

  const skus: CargoSku[] = []
  let accVolM3 = 0
  let accWeightKg = 0
  const maxAllowedWeight = container.maxWeightKg * 0.92

  for (let i = 0; i < templates.length; i++) {
    const tpl = templates[i]
    const lengthMm = randStep(rng, tpl.lRange[0], tpl.lRange[1], 20)
    const widthMm = randStep(
      rng,
      tpl.wRange[0],
      Math.min(tpl.wRange[1], container.widthMm - 100),
      20
    )
    const heightMm = randStep(
      rng,
      tpl.hRange[0],
      Math.min(tpl.hRange[1], container.heightMm - 100),
      20
    )
    const weightKg = Math.round(randInt(rng, tpl.wtRange[0], tpl.wtRange[1]))
    const unitVol = (lengthMm * widthMm * heightMm) / 1e9

    const remainingVolShare = Math.max(
      0.08,
      (targetVolM3 - accVolM3) / Math.max(1, templates.length - i)
    )
    let quantity = Math.max(
      2,
      Math.min(18, Math.round(remainingVolShare / Math.max(0.03, unitVol)))
    )
    while (quantity > 1 && accWeightKg + quantity * weightKg > maxAllowedWeight) {
      quantity--
    }

    accVolM3 += quantity * unitVol
    accWeightKg += quantity * weightKg

    skus.push({
      skuId: `SD-${String(i + 1).padStart(2, '0')}`,
      name: tpl.name,
      category: tpl.category,
      lengthMm,
      widthMm,
      heightMm,
      weightKg,
      quantity,
      keepUp: tpl.keepUp,
      fragile: tpl.fragile,
      maxTopLoadKg: tpl.fragile ? 0 : Math.round(weightKg * 2.6),
      color: tpl.color,
    })
  }

  return skus
}
