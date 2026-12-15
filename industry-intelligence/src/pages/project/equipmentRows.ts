/**
 * 设备清单的行数据：「方案设计」与「投资与报价」两处清单都以报价清单为准，一一对应。
 * 方案设计另外补上场景部件信息（设备 ID、所属工序、位置、朝向、模型）。
 */
import { EQUIPMENT_CATEGORIES, type QuoteItem, type QuoteParams } from '../../domain/quote'
import { pricedItems, type PricedItem } from '../../data/demoQuote'
import { keyDeviceById, partById } from '../../data/devices'

export interface ItemGroup<T extends QuoteItem> {
  key: string
  title: string
  /** 分组编码前缀，如 010101 */
  code: string
  list: T[]
  subtotal: number
}

/** 按「设备购置费 · 6 个类别 / 土建及辅助物料 / 安装调试服务」分组；priceOf 决定小计用哪个单价 */
export function groupItems<T extends QuoteItem>(items: T[], priceOf: (i: T) => number = (i) => i.unitPrice): ItemGroup<T>[] {
  return [
    ...EQUIPMENT_CATEGORIES.map((c, i) => ({ key: c, title: `设备购置费 · ${c}`, code: `0101${String(i + 1).padStart(2, '0')}`, list: items.filter((x) => x.category === c) })),
    { key: 'civil', title: '土建及辅助物料', code: '0102', list: items.filter((x) => x.section === 'civil') },
    { key: 'service', title: '安装调试服务', code: '0103', list: items.filter((x) => x.section === 'service') },
  ]
    .filter((g) => g.list.length)
    .map((g) => ({ ...g, subtotal: g.list.reduce((s, x) => s + x.qty * priceOf(x), 0) }))
}

export interface EquipmentRow {
  /** refPrice 为参考价；adjusted / unitPrice 为本方案在「投资与报价」里的调整情况 */
  item: PricedItem
  /** 一个部件显示 ID，多个显示「pt_xx 等 N 个」，没有部件显示「—」 */
  deviceIds: string
  /** 对应的关键设备（可在 2D / 3D 中定位）；没有时为 null */
  keyDeviceId: string | null
  process: string
  /** 只有一个部件时给出场景坐标 x, z（m） */
  position: string | null
  rotation: string | null
  /** 鼠标悬停名称时显示 */
  modelHint: string
}

const deg = (r: number) => Math.round((r * 180) / Math.PI)

export function buildEquipmentRows(params: QuoteParams): EquipmentRow[] {
  return pricedItems(params).map((item) => {
    const ids = item.partIds
    const key = ids.map(keyDeviceById).find((d) => d !== undefined)
    const single = ids.length === 1 ? partById(ids[0]!) : undefined
    const models = [...new Set(ids.map((id) => partById(id)?.packageId).filter((m): m is string => !!m))]
    const modelHint = models.length
      ? `模型：${models.join('、')}`
      : item.bundled
        ? '场景中未建模（配套项）'
        : item.section === 'service'
          ? '服务项，无模型'
          : '场景中未建模'
    return {
      item,
      deviceIds: ids.length === 0 ? '—' : ids.length === 1 ? ids[0]! : `${ids[0]} 等 ${ids.length} 个`,
      keyDeviceId: key?.id ?? null,
      process: key?.process ?? '—',
      position: single ? `${single.position[0].toFixed(2)}, ${single.position[2].toFixed(2)}` : null,
      rotation: single ? `${deg(single.rotationY)}°` : null,
      modelHint,
    }
  })
}
