import type {
  CargoCategory,
  CargoSku,
  ContainerSpec,
  PackingConstraints,
  PackingResult,
  UnplacedReason,
} from '../types/packing'
import type { ImportedOrderData, SolverAlgoKey } from '../stores/packingStore'
import { CATEGORY_LABELS, INDUSTRIAL_PALETTE } from '../presets/scenarios'

export const ZHITU_PACK_SCHEMA_VERSION = 'zhitu-pack-v1' as const

export interface ZhituPackSnapshot {
  schemaVersion: typeof ZHITU_PACK_SCHEMA_VERSION
  exportedAt: string
  container: ContainerSpec
  constraints: PackingConstraints
  skus: CargoSku[]
  activeAlgorithm: SolverAlgoKey
  result: PackingResult
}

export type ImportValidationResult =
  | { ok: true; data: ImportedOrderData }
  | { ok: false; error: string }

const VALID_CATEGORIES = new Set<CargoCategory>([
  'heavy',
  'pallet',
  'standard',
  'fragile',
  'long',
])

const REASON_LABELS: Record<UnplacedReason, string> = {
  OVER_DIMENSION: '超尺寸',
  OVER_WEIGHT: '超限重',
  NO_SUPPORT: '无合格支撑面',
  FRAGILITY_OR_LOAD: '易碎/承压受限',
  NO_SPACE: '空间碎片不足',
}

/**
 * RFC 4180 CSV field escaping (handles commas, quotes, CR/LF safely).
 */
export function escapeCsvField(value: string | number | boolean): string {
  const str = String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function csvRow(values: Array<string | number | boolean>): string {
  return values.map(escapeCsvField).join(',')
}

/**
 * Builds Excel-friendly UTF-8 BOM CSV packing list with summary metrics & unplaced diagnostics.
 */
export function buildBomCsv(result: PackingResult): string {
  const lines: string[] = []

  // Section 1: Placed sequence table
  lines.push(
    csvRow([
      '装车序号',
      '件号',
      'SKU名称',
      '类别',
      '落位长(mm)',
      '落位宽(mm)',
      '落位高(mm)',
      '坐标X(mm)',
      '坐标Y(mm)',
      '坐标Z(mm)',
      '旋转姿态代码',
      '重量(kg)',
      '底面支撑比(%)',
      '易碎',
      '禁倒置',
    ])
  )

  for (const p of result.placements) {
    lines.push(
      csvRow([
        p.stepOrder,
        p.itemId,
        p.name,
        CATEGORY_LABELS[p.category] ?? p.category,
        p.dx,
        p.dz,
        p.dy,
        p.x,
        p.y,
        p.z,
        p.orientation,
        p.weightKg,
        Math.round(p.supportRatio * 1000) / 10,
        p.fragile ? '是' : '否',
        p.keepUp ? '是' : '否',
      ])
    )
  }

  // Section 2: Summary metrics block
  const m = result.metrics
  lines.push('')
  lines.push(csvRow(['[汇总指标]', '数值']))
  lines.push(
    csvRow([
      '求解算法',
      result.algorithm === 'ep-annealing'
        ? '退火寻优 (ep-annealing)'
        : result.algorithm === 'extreme-point'
          ? '极点法 (extreme-point)'
          : '层砌基线 (layer-baseline)',
    ])
  )
  lines.push(
    csvRow([
      '货厢规格',
      `${result.container.name} (${result.container.lengthMm}×${result.container.widthMm}×${result.container.heightMm}mm, 限载${result.container.maxWeightKg}kg)`,
    ])
  )
  lines.push(
    csvRow([
      '装车率',
      `${(m.loadRate * 100).toFixed(1)}% (${m.loadedItems}/${m.totalItems}件)`,
    ])
  )
  lines.push(
    csvRow(['空间利用率', `${(m.volumeUtilization * 100).toFixed(1)}%`])
  )
  lines.push(
    csvRow([
      '总重 / 载重比',
      `${m.totalWeightKg}kg (${(m.weightUtilization * 100).toFixed(1)}%)`,
    ])
  )
  lines.push(
    csvRow([
      '三维重心(mm)',
      `(${m.cog.x}, ${m.cog.y}, ${m.cog.z}) | ΔX ${(m.cog.offsetXRatio * 100).toFixed(1)}% | ΔZ ${(m.cog.offsetZRatio * 100).toFixed(1)}% | ${m.cog.isBalanced ? '安全合规' : '偏载告警'}`,
    ])
  )
  lines.push(csvRow(['求解耗时', `${m.computeTimeMs}ms`]))

  // Section 3: Unplaced items diagnostics block
  lines.push('')
  lines.push(
    csvRow([
      '[未装件清单]',
      'SKU编号',
      'SKU名称',
      '长(mm)',
      '宽(mm)',
      '高(mm)',
      '重量(kg)',
      '拒装原因',
      '诊断详情',
    ])
  )

  if (result.unplaced.length === 0) {
    lines.push(csvRow(['无未装件（100% 满载交付）']))
  } else {
    for (const u of result.unplaced) {
      lines.push(
        csvRow([
          u.itemId,
          u.skuId,
          u.name,
          u.lengthMm,
          u.widthMm,
          u.heightMm,
          u.weightKg,
          REASON_LABELS[u.reason] ?? u.reason,
          u.detail,
        ])
      )
    }
  }

  return '\uFEFF' + lines.join('\r\n')
}

/**
 * Builds clean versioned `zhitu-pack-v1` JSON snapshot for archiving & VRP interoperability.
 */
export function buildSnapshotJson(input: {
  container: ContainerSpec
  constraints: PackingConstraints
  skus: CargoSku[]
  activeAlgorithm: SolverAlgoKey
  result: PackingResult
}): string {
  const snapshot: ZhituPackSnapshot = {
    schemaVersion: ZHITU_PACK_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    container: { ...input.container },
    constraints: { ...input.constraints },
    skus: input.skus.map((s) => ({
      skuId: s.skuId,
      name: s.name,
      category: s.category,
      lengthMm: Math.round(s.lengthMm),
      widthMm: Math.round(s.widthMm),
      heightMm: Math.round(s.heightMm),
      weightKg: Math.round(s.weightKg * 10) / 10,
      quantity: Math.round(s.quantity),
      keepUp: Boolean(s.keepUp),
      fragile: Boolean(s.fragile),
      maxTopLoadKg: s.fragile ? 0 : Math.round(s.maxTopLoadKg * 10) / 10,
      color: s.color,
    })),
    activeAlgorithm: input.activeAlgorithm,
    result: input.result,
  }
  return JSON.stringify(snapshot, null, 2)
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isPositiveFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
}

function isNonNegativeFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0
}

function validateContainer(raw: unknown): { ok: true; value: ContainerSpec } | { ok: false; error: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: '货厢配置 container 必须为 JSON 对象' }
  }
  if (!isPositiveFiniteNumber(raw.lengthMm) || raw.lengthMm > 30000) {
    return { ok: false, error: '货厢长度 container.lengthMm 必须为有效正数 (≤30000mm)' }
  }
  if (!isPositiveFiniteNumber(raw.widthMm) || raw.widthMm > 10000) {
    return { ok: false, error: '货厢宽度 container.widthMm 必须为有效正数 (≤10000mm)' }
  }
  if (!isPositiveFiniteNumber(raw.heightMm) || raw.heightMm > 10000) {
    return { ok: false, error: '货厢高度 container.heightMm 必须为有效正数 (≤10000mm)' }
  }
  if (!isPositiveFiniteNumber(raw.maxWeightKg) || raw.maxWeightKg > 200000) {
    return { ok: false, error: '货厢限重 container.maxWeightKg 必须为有效正数' }
  }

  const id =
    typeof raw.id === 'string' && raw.id.trim().length > 0
      ? raw.id.trim()
      : 'imported-container'
  const name =
    typeof raw.name === 'string' && raw.name.trim().length > 0
      ? raw.name.trim()
      : '导入自定义货厢'
  const description =
    typeof raw.description === 'string' ? raw.description : 'JSON 导入货厢规格'

  return {
    ok: true,
    value: {
      id,
      name,
      lengthMm: Math.round(raw.lengthMm),
      widthMm: Math.round(raw.widthMm),
      heightMm: Math.round(raw.heightMm),
      maxWeightKg: Math.round(raw.maxWeightKg * 10) / 10,
      description,
    },
  }
}

function validateSku(raw: unknown, idx: number): { ok: true; value: CargoSku } | { ok: false; error: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: `第 ${idx + 1} 条 SKU 不是合法对象` }
  }
  if (typeof raw.skuId !== 'string' || raw.skuId.trim().length === 0) {
    return { ok: false, error: `第 ${idx + 1} 条 SKU 缺少有效的字符串 skuId` }
  }
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) {
    return { ok: false, error: `SKU「${raw.skuId}」缺少有效的货物名称 name` }
  }

  const category: CargoCategory = VALID_CATEGORIES.has(raw.category as CargoCategory)
    ? (raw.category as CargoCategory)
    : raw.category === undefined
      ? 'standard'
      : (() => {
          return 'invalid' as unknown as CargoCategory
        })()

  if (!VALID_CATEGORIES.has(category)) {
    return {
      ok: false,
      error: `SKU「${raw.name}」的 category 非法（允许值：heavy / pallet / standard / fragile / long）`,
    }
  }

  if (
    !isPositiveFiniteNumber(raw.lengthMm) ||
    !isPositiveFiniteNumber(raw.widthMm) ||
    !isPositiveFiniteNumber(raw.heightMm)
  ) {
    return {
      ok: false,
      error: `SKU「${raw.name}」的长宽高 (lengthMm/widthMm/heightMm) 必须为正数`,
    }
  }

  if (!isPositiveFiniteNumber(raw.weightKg)) {
    return { ok: false, error: `SKU「${raw.name}」的单重 weightKg 必须为正数` }
  }

  if (
    !isNonNegativeFiniteNumber(raw.quantity) ||
    !Number.isInteger(raw.quantity) ||
    raw.quantity > 500
  ) {
    return {
      ok: false,
      error: `SKU「${raw.name}」的数量 quantity 必须为 0~500 的整数`,
    }
  }

  const keepUp = raw.keepUp === undefined ? true : Boolean(raw.keepUp)
  const fragile = raw.fragile === undefined ? false : Boolean(raw.fragile)

  let maxTopLoadKg = 0
  if (!fragile) {
    if (raw.maxTopLoadKg === undefined) {
      maxTopLoadKg = Math.round(raw.weightKg * 2.5)
    } else if (!isNonNegativeFiniteNumber(raw.maxTopLoadKg)) {
      return {
        ok: false,
        error: `SKU「${raw.name}」的顶面耐压 maxTopLoadKg 必须为非负数字`,
      }
    } else {
      maxTopLoadKg = Math.round(raw.maxTopLoadKg * 10) / 10
    }
  }

  const fallbackPalette = INDUSTRIAL_PALETTE[category]
  const color =
    typeof raw.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.color.trim())
      ? raw.color.trim()
      : fallbackPalette[idx % fallbackPalette.length]

  return {
    ok: true,
    value: {
      skuId: raw.skuId.trim(),
      name: raw.name.trim(),
      category,
      lengthMm: Math.round(raw.lengthMm),
      widthMm: Math.round(raw.widthMm),
      heightMm: Math.round(raw.heightMm),
      weightKg: Math.round(raw.weightKg * 10) / 10,
      quantity: raw.quantity,
      keepUp,
      fragile,
      maxTopLoadKg,
      color,
    },
  }
}

function validateConstraints(
  raw: unknown
): { ok: true; value: Partial<PackingConstraints> } | { ok: false; error: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: '约束配置 constraints 必须为 JSON 对象' }
  }
  const out: Partial<PackingConstraints> = {}
  if (raw.minSupportRatio !== undefined) {
    if (
      typeof raw.minSupportRatio !== 'number' ||
      !Number.isFinite(raw.minSupportRatio) ||
      raw.minSupportRatio < 0 ||
      raw.minSupportRatio > 1
    ) {
      return { ok: false, error: 'constraints.minSupportRatio 必须在 0~1 之间' }
    }
    out.minSupportRatio = raw.minSupportRatio
  }
  if (raw.cogSafeXRatio !== undefined) {
    if (
      typeof raw.cogSafeXRatio !== 'number' ||
      !Number.isFinite(raw.cogSafeXRatio) ||
      raw.cogSafeXRatio <= 0 ||
      raw.cogSafeXRatio > 1
    ) {
      return { ok: false, error: 'constraints.cogSafeXRatio 必须在 (0, 1] 之间' }
    }
    out.cogSafeXRatio = raw.cogSafeXRatio
  }
  if (raw.cogSafeZRatio !== undefined) {
    if (
      typeof raw.cogSafeZRatio !== 'number' ||
      !Number.isFinite(raw.cogSafeZRatio) ||
      raw.cogSafeZRatio <= 0 ||
      raw.cogSafeZRatio > 1
    ) {
      return { ok: false, error: 'constraints.cogSafeZRatio 必须在 (0, 1] 之间' }
    }
    out.cogSafeZRatio = raw.cogSafeZRatio
  }
  if (raw.enforceKeepUp !== undefined) out.enforceKeepUp = Boolean(raw.enforceKeepUp)
  if (raw.enforceFragility !== undefined)
    out.enforceFragility = Boolean(raw.enforceFragility)
  if (raw.enforceLoadBearing !== undefined)
    out.enforceLoadBearing = Boolean(raw.enforceLoadBearing)
  if (raw.enforceWeightLimit !== undefined)
    out.enforceWeightLimit = Boolean(raw.enforceWeightLimit)

  return { ok: true, value: out }
}

/**
 * Strictly parses and validates either a `zhitu-pack-v1` snapshot or a minimal `{ container?, skus }` order JSON.
 */
export function parseAndValidateImportJson(rawText: string): ImportValidationResult {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, error: '导入文件内容为空，请选择有效的 JSON 货单文件' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { ok: false, error: 'JSON 语法解析失败，请检查文件格式是否完整有效' }
  }

  if (!isPlainRecord(parsed)) {
    return { ok: false, error: 'JSON 根节点必须为对象（需包含 skus 数组）' }
  }

  if (
    parsed.schemaVersion !== undefined &&
    parsed.schemaVersion !== ZHITU_PACK_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      error: `不支持的方案版本「${String(parsed.schemaVersion)}」，仅支持 ${ZHITU_PACK_SCHEMA_VERSION} 或精简货单`,
    }
  }

  if (!Array.isArray(parsed.skus) || parsed.skus.length === 0) {
    return { ok: false, error: '导入文件缺少非空的 skus 货物列表' }
  }

  const seenIds = new Set<string>()
  const validatedSkus: CargoSku[] = []
  for (let i = 0; i < parsed.skus.length; i++) {
    const res = validateSku(parsed.skus[i], i)
    if (!res.ok) return res
    if (seenIds.has(res.value.skuId)) {
      return { ok: false, error: `检测到重复的 skuId「${res.value.skuId}」` }
    }
    seenIds.add(res.value.skuId)
    validatedSkus.push(res.value)
  }

  let validatedContainer: ContainerSpec | undefined
  if (parsed.container !== undefined) {
    const cRes = validateContainer(parsed.container)
    if (!cRes.ok) return cRes
    validatedContainer = cRes.value
  }

  let validatedConstraints: Partial<PackingConstraints> | undefined
  if (parsed.constraints !== undefined) {
    const kRes = validateConstraints(parsed.constraints)
    if (!kRes.ok) return kRes
    validatedConstraints = kRes.value
  }

  let activeAlgorithm: SolverAlgoKey | undefined
  if (
    parsed.activeAlgorithm === 'extreme-point' ||
    parsed.activeAlgorithm === 'layer-baseline' ||
    parsed.activeAlgorithm === 'ep-annealing'
  ) {
    activeAlgorithm = parsed.activeAlgorithm
  }

  return {
    ok: true,
    data: {
      container: validatedContainer,
      constraints: validatedConstraints,
      skus: validatedSkus,
      activeAlgorithm,
    },
  }
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function downloadBomCsv(result: PackingResult): void {
  const csv = buildBomCsv(result)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  triggerFileDownload(
    blob,
    `zhitu-pack-bom-${result.algorithm}-${result.container.id}.csv`
  )
}

export function downloadSnapshotJson(input: {
  container: ContainerSpec
  constraints: PackingConstraints
  skus: CargoSku[]
  activeAlgorithm: SolverAlgoKey
  result: PackingResult
}): void {
  const json = buildSnapshotJson(input)
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' })
  triggerFileDownload(
    blob,
    `zhitu-pack-snapshot-${input.activeAlgorithm}-${input.container.id}.json`
  )
}
