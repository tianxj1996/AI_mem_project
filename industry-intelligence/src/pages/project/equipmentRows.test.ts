import { DEFAULT_QUOTE_PARAMS, DEMO_QUOTE_ITEMS } from '../../data/demoQuote'
import { KEY_DEVICES } from '../../data/devices'
import { buildEquipmentRows, groupItems } from './equipmentRows'

const rows = buildEquipmentRows(DEFAULT_QUOTE_PARAMS)
const row = (code: string) => rows.find((r) => r.item.code === code)!

test('34 行与报价清单一一对应，覆盖除来料供箱外的全部关键设备', () => {
  expect(rows).toHaveLength(34)
  expect(rows.map((r) => r.item.code)).toEqual(DEMO_QUOTE_ITEMS.map((i) => i.code))
  expect(rows.some((r) => r.item.partIds.includes('pt_3'))).toBe(false)
  const keyIds = new Set(rows.map((r) => r.keyDeviceId))
  expect(KEY_DEVICES.filter((d) => d.id !== 'pt_3' && !keyIds.has(d.id)).map((d) => d.id)).toEqual([])
})

test('多部件、单部件非关键设备、未建模项的显示', () => {
  const sensor = row('010105030001')
  expect(sensor.deviceIds).toMatch(/ 等 13 个$/)
  expect(sensor.position).toBeNull()
  expect(sensor.rotation).toBeNull()

  const staging = row('010102020006')
  expect(staging.deviceIds).toBe('pt_210')
  expect(staging.keyDeviceId).toBeNull()
  expect(staging.process).toBe('—')
  expect(staging.position).not.toBeNull()
  expect(staging.modelHint).toBe('模型：oip.roller-conveyor')

  expect(row('010105010001').modelHint).toBe('场景中未建模（配套项）')
  expect(row('010301010001').modelHint).toBe('服务项，无模型')
  expect(row('010202010001').modelHint).toBe('场景中未建模')
  expect(row('010202010001').deviceIds).toBe('—')
})

test('关键设备行带所属工序与位置', () => {
  const robot = row('010101010001')
  expect(robot.keyDeviceId).toBe('pt_160')
  expect(robot.process).toBe('抓取与码垛')
  expect(robot.position).toMatch(/^-?\d+\.\d{2}, -?\d+\.\d{2}$/)
  expect(robot.rotation).toMatch(/°$/)
})

test('调整价：item 带参考价与调整后单价', () => {
  const r = buildEquipmentRows({ ...DEFAULT_QUOTE_PARAMS, unitPrices: { '010101010001': 400000 } }).find((x) => x.item.code === '010101010001')!
  expect(r.item).toMatchObject({ refPrice: 320000, unitPrice: 400000, adjusted: true })
})

test('groupItems：8 组，小计合计等于工程费用；可按参考价计小计', () => {
  const groups = groupItems(DEMO_QUOTE_ITEMS)
  expect(groups.map((g) => g.title)[0]).toBe('设备购置费 · 机器人系统')
  expect(groups).toHaveLength(8)
  expect(groups.reduce((s, g) => s + g.subtotal, 0)).toBeCloseTo(1669930, 6)
  const adjusted = buildEquipmentRows({ unitPrices: { '010101010001': 400000 } }).map((r) => r.item)
  expect(groupItems(adjusted, (i) => i.refPrice).reduce((s, g) => s + g.subtotal, 0)).toBeCloseTo(1669930, 6)
})
