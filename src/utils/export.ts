import type { PackingResult } from '../types/packing'

export function exportBomJson(result: PackingResult): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    product: '智途 3D 智能装箱沙盘 (pack-sandbox)',
    algorithm: result.algorithm,
    container: result.container,
    metrics: result.metrics,
    placements: result.placements,
    unplaced: result.unplaced,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `pack-sandbox-${result.algorithm}-${result.container.id}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export function exportBomCsv(result: PackingResult): void {
  const headers = [
    '装车序号',
    '单件ID',
    'SKU编号',
    '货物名称',
    '品类',
    '坐标X(mm)',
    '坐标Y(mm)',
    '坐标Z(mm)',
    '摆放长dx(mm)',
    '摆放高dy(mm)',
    '摆放宽dz(mm)',
    '重量(kg)',
    '旋转姿态',
    '底面支撑比(%)',
    '易碎',
    '禁倒置',
  ]
  const rows = result.placements.map((p) => [
    p.stepOrder,
    p.itemId,
    p.skuId,
    `"${p.name}"`,
    p.category,
    p.x,
    p.y,
    p.z,
    p.dx,
    p.dy,
    p.dz,
    p.weightKg,
    p.orientation,
    Math.round(p.supportRatio * 100),
    p.fragile ? '是' : '否',
    p.keepUp ? '是' : '否',
  ])

  const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `pack-sandbox-bom-${result.algorithm}-${result.container.id}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
