import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONSTRAINTS,
  PRESET_SCENARIOS,
} from '../../presets/scenarios'
import { solvePacking } from '../../engine/solver'
import {
  ZHITU_PACK_SCHEMA_VERSION,
  buildBomCsv,
  buildSnapshotJson,
  escapeCsvField,
  parseAndValidateImportJson,
} from '../bomIO'

describe('bomIO — CSV BOM export, JSON round-trip & strict validation', () => {
  it('prepends UTF-8 BOM, escapes special CSV chars, and appends summary & unplaced blocks', () => {
    const preset = PRESET_SCENARIOS[0]
    const skusWithSpecialName = preset.skus.map((s, i) =>
      i === 0 ? { ...s, name: '工业"高精度", 托盘箱\n批次A' } : s
    )
    const result = solvePacking(
      'extreme-point',
      skusWithSpecialName,
      preset.container,
      DEFAULT_CONSTRAINTS
    )

    const csv = buildBomCsv(result)

    // 1. Starts with UTF-8 BOM so Windows Excel renders Chinese cleanly
    expect(csv.startsWith('\uFEFF')).toBe(true)

    // 2. Properly escapes quotes, commas, and embedded newlines
    expect(escapeCsvField('a,b')).toBe('"a,b"')
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""')
    expect(csv).toContain('"工业""高精度"", 托盘箱\n批次A"')

    // 3. Contains required headers, summary metrics, and unplaced section
    expect(csv).toContain('装车序号,件号,SKU名称,类别,落位长(mm),落位宽(mm),落位高(mm)')
    expect(csv).toContain('[汇总指标]')
    expect(csv).toContain('[未装件清单]')
  })

  it('round-trips full zhitu-pack-v1 JSON snapshot identically', () => {
    const preset = PRESET_SCENARIOS[1]
    const result = solvePacking(
      'extreme-point',
      preset.skus,
      preset.container,
      DEFAULT_CONSTRAINTS
    )

    const jsonStr = buildSnapshotJson({
      container: preset.container,
      constraints: DEFAULT_CONSTRAINTS,
      skus: preset.skus,
      activeAlgorithm: 'extreme-point',
      result,
    })

    const rawObj = JSON.parse(jsonStr)
    expect(rawObj.schemaVersion).toBe(ZHITU_PACK_SCHEMA_VERSION)
    expect(rawObj.exportedAt).toBeTypeOf('string')

    const imported = parseAndValidateImportJson(jsonStr)
    expect(imported.ok).toBe(true)
    if (!imported.ok) return

    expect(imported.data.container).toEqual(preset.container)
    expect(imported.data.constraints).toEqual(DEFAULT_CONSTRAINTS)
    expect(imported.data.activeAlgorithm).toBe('extreme-point')
    expect(imported.data.skus).toEqual(preset.skus)
  })

  it('accepts minimal { container?, skus } order manifests and clamps fragile maxTopLoadKg to 0', () => {
    const minimalJson = JSON.stringify({
      skus: [
        {
          skuId: 'MIN-01',
          name: '精酿玻璃箱',
          category: 'fragile',
          lengthMm: 500,
          widthMm: 400,
          heightMm: 350,
          weightKg: 15,
          quantity: 4,
          keepUp: true,
          fragile: true,
          maxTopLoadKg: 999, // Must be locked to 0 when fragile=true
        },
      ],
    })

    const parsed = parseAndValidateImportJson(minimalJson)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    expect(parsed.data.container).toBeUndefined()
    expect(parsed.data.skus).toHaveLength(1)
    expect(parsed.data.skus[0].maxTopLoadKg).toBe(0)
    expect(parsed.data.skus[0].color).toMatch(/^#/)
  })

  it('strictly blocks malformed, invalid, negative, or unsupported JSON payloads', () => {
    const badCases = [
      '',
      '{not-valid-json',
      '[]',
      JSON.stringify({ schemaVersion: 'unknown-v9', skus: [] }),
      JSON.stringify({ skus: [] }),
      JSON.stringify({
        skus: [
          {
            skuId: 'BAD-1',
            name: '负尺寸箱',
            category: 'standard',
            lengthMm: -500,
            widthMm: 400,
            heightMm: 400,
            weightKg: 20,
            quantity: 2,
          },
        ],
      }),
      JSON.stringify({
        skus: [
          {
            skuId: 'BAD-2',
            name: '非数字宽度',
            category: 'standard',
            lengthMm: 500,
            widthMm: '400',
            heightMm: 400,
            weightKg: 20,
            quantity: 2,
          },
        ],
      }),
      JSON.stringify({
        skus: [
          {
            skuId: 'BAD-3',
            name: '非法品类',
            category: 'nuclear',
            lengthMm: 500,
            widthMm: 400,
            heightMm: 400,
            weightKg: 20,
            quantity: 2,
          },
        ],
      }),
      JSON.stringify({
        container: { id: 'x', name: 'bad', lengthMm: 0, widthMm: 2000, heightMm: 2000, maxWeightKg: 1000 },
        skus: [
          {
            skuId: 'OK-1',
            name: '合法箱',
            category: 'standard',
            lengthMm: 500,
            widthMm: 400,
            heightMm: 400,
            weightKg: 20,
            quantity: 2,
          },
        ],
      }),
      JSON.stringify({
        skus: [
          { skuId: 'DUP', name: '箱1', lengthMm: 500, widthMm: 400, heightMm: 400, weightKg: 10, quantity: 1 },
          { skuId: 'DUP', name: '箱2', lengthMm: 500, widthMm: 400, heightMm: 400, weightKg: 10, quantity: 1 },
        ],
      }),
    ]

    for (const raw of badCases) {
      const res = parseAndValidateImportJson(raw)
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.error.length).toBeGreaterThan(4)
      }
    }
  })
})
