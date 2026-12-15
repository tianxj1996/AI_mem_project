import { computeThroughput, OIP_DEMO_TAKT } from '../domain/throughput'
import { DEFAULT_QUOTE_PARAMS, DEMO_QUOTE_ITEMS, evaluateDemoQuote, pricedItems, type CalcLike } from './demoQuote'
import { partById } from './devices'

const calcOf = (id: string, robotCycleS: number): CalcLike => {
  const input = { ...OIP_DEMO_TAKT, robotCycleS }
  return { id, input, result: computeThroughput(input) }
}
const calc600 = calcOf('c600', 20)
const calc720 = calcOf('c720', 15)
const subtotal = (section: string) => DEMO_QUOTE_ITEMS.filter((i) => i.section === section).reduce((s, i) => s + Math.round(i.qty * i.unitPrice), 0)

test('demo items: subtotals and shape', () => {
  expect(subtotal('equipment')).toBe(1502950)
  expect(subtotal('civil')).toBe(66980)
  expect(subtotal('service')).toBe(100000)
  expect(DEMO_QUOTE_ITEMS.filter((i) => i.section === 'equipment')).toHaveLength(28)
  expect(DEMO_QUOTE_ITEMS.filter((i) => i.section === 'civil')).toHaveLength(4)
  expect(DEMO_QUOTE_ITEMS.filter((i) => i.section === 'service')).toHaveLength(2)
  const codes = DEMO_QUOTE_ITEMS.map((i) => i.code)
  expect(codes.every((c) => /^\d{12}$/.test(c))).toBe(true)
  expect(new Set(codes).size).toBe(codes.length)
  expect(DEMO_QUOTE_ITEMS.filter((i) => i.section === 'equipment').every((i) => i.category)).toBe(true)
  expect(DEMO_QUOTE_ITEMS.filter((i) => i.robotBody)).toHaveLength(1)
})

test('demo items: every partId exists in the OIP scene snapshot', () => {
  const ids = DEMO_QUOTE_ITEMS.flatMap((i) => i.partIds)
  expect(ids.length).toBeGreaterThan(40)
  expect(ids.filter((id) => !partById(id))).toEqual([])
})

test('defaults with 600 cases/h match spec 6.1', () => {
  const { staffing, result: r } = evaluateDemoQuote(DEFAULT_QUOTE_PARAMS, calc600)
  expect(r.engineering).toBeCloseTo(1669930, 6)
  expect(Math.round(r.engineeringWithTax)).toBe(1887021)
  expect(Math.round(r.other)).toBe(126497)
  expect(Math.round(r.prep)).toBe(143714)
  expect(Math.round(r.interest)).toBe(10913)
  expect(Math.round(r.workingCapital!)).toBe(43527)
  expect(Math.round(r.totalInvestment!)).toBe(1994580)
  expect(staffing.replaced).toBe(10)
  expect(Math.round(r.netBenefit!)).toBe(854912)
  expect(r.roi!).toBeCloseTo(0.429, 3)
  expect(r.staticPayback!).toBeCloseTo(2.33, 2)
  expect(r.dynamicPayback!).toBeCloseTo(2.69, 2)
  expect(Math.round(r.npv!)).toBe(3796914)
  expect(r.irr!).toBeCloseTo(0.416, 3)
  expect(Math.round(r.annualDepreciation)).toBe(142780)
  expect(Math.round(r.cumulative!)).toBe(6673209)
  expect(Math.round(r.cumulativeNanjing!)).toBe(6554535)
})

test('720 cases/h → 12 people, payback 1.89 / 2.14, investment unchanged', () => {
  const { staffing, result: r } = evaluateDemoQuote(DEFAULT_QUOTE_PARAMS, calc720)
  expect(staffing.replaced).toBe(12)
  expect(Math.round(r.netBenefit!)).toBe(1054912)
  expect(r.staticPayback!).toBeCloseTo(1.89, 2)
  expect(r.dynamicPayback!).toBeCloseTo(2.14, 2)
  expect(Math.round(r.totalInvestment!)).toBe(1994580)
})

test('labor cost 10,000 → net −45,089, paybacks null, npv −2,242,159, irr −0.412', () => {
  const { result: r } = evaluateDemoQuote({ ...DEFAULT_QUOTE_PARAMS, laborCostPerYear: 10000 }, calc600)
  expect(r.netBenefit!).toBeCloseTo(-45088.5, 6) // 页面按 toLocaleString 四舍五入显示 −45,089
  expect(r.staticPayback).toBeNull()
  expect(r.dynamicPayback).toBeNull()
  expect(Math.round(r.npv!)).toBe(-2242159)
  expect(r.irr!).toBeCloseTo(-0.412, 3)
})

test('incomplete last calc → no auto staffing, no fallback', () => {
  const input = { ...OIP_DEMO_TAKT, robotCycleS: undefined }
  const incomplete: CalcLike = { id: 'bad', input, result: computeThroughput(input) }
  expect(incomplete.result.complete).toBe(false)
  const a = evaluateDemoQuote(DEFAULT_QUOTE_PARAMS, incomplete)
  expect(a.staffing.replaced).toBeNull()
  expect(a.result.netBenefit).toBeNull()
  expect(Math.round(a.result.totalInvestment!)).toBe(1994580)
  expect(a.calcId).toBeUndefined()
  const b = evaluateDemoQuote({ ...DEFAULT_QUOTE_PARAMS, replacedOverride: 8 }, incomplete)
  expect(b.staffing.replaced).toBe(8)
  expect(b.result.netBenefit).not.toBeNull()
})

test('no calc → calcId undefined; complete calc → calcId is its id', () => {
  expect(evaluateDemoQuote(DEFAULT_QUOTE_PARAMS, undefined).calcId).toBeUndefined()
  expect(evaluateDemoQuote(DEFAULT_QUOTE_PARAMS, calc600).calcId).toBe('c600')
  expect(evaluateDemoQuote({ ...DEFAULT_QUOTE_PARAMS, replacedOverride: 9 }, calc600).calcId).toBeUndefined()
})

test('shifts follow the calc input when filled', () => {
  const input = { ...OIP_DEMO_TAKT, shiftsPerDay: 3 }
  const { staffing } = evaluateDemoQuote(DEFAULT_QUOTE_PARAMS, { id: 'c3', input, result: computeThroughput(input) })
  expect(staffing.shifts).toBe(3)
  expect(staffing.replaced).toBe(15)
})

test('adjusted unit price flows into engineering, total investment and sensitivity', () => {
  const { result: r } = evaluateDemoQuote({ ...DEFAULT_QUOTE_PARAMS, unitPrices: { '010101010001': 400000 } }, calc600)
  expect(r.engineering).toBeCloseTo(1749930, 6)
  expect(Math.round(r.totalInvestment!)).toBe(2086531)
  const robotUp = r.sensitivity.find((s) => s.label === '机器人本体单价 +10%')!
  expect(Math.round(robotUp.totalInvestment! - r.totalInvestment!)).toBe(40000)
})

test('pricedItems: reference vs adjusted', () => {
  const base = pricedItems(DEFAULT_QUOTE_PARAMS)
  expect(base).toHaveLength(34)
  expect(base.every((i) => !i.adjusted && i.unitPrice === i.refPrice)).toBe(true)

  const sensor = (params: Parameters<typeof pricedItems>[0]) => pricedItems(params).find((i) => i.code === '010105030001')!
  expect(sensor({ unitPrices: { '010105030001': 0 } })).toMatchObject({ unitPrice: 0, refPrice: 800, adjusted: true })
  expect(sensor({ unitPrices: { '010105030001': NaN } })).toMatchObject({ unitPrice: 800, adjusted: false })
  expect(sensor({ unitPrices: { '010105030001': -1 } })).toMatchObject({ unitPrice: 800, adjusted: false })
  expect(sensor({ unitPrices: { '010105030001': 800 } })).toMatchObject({ unitPrice: 800, adjusted: false })
  expect(pricedItems({ unitPrices: { x: 5 } }).every((i) => !i.adjusted)).toBe(true)
})

const ROBOT = '010101010001'
const GRIPPER = '010101020001'
const rowOf = (code: string, params: Parameters<typeof pricedItems>[0]) => pricedItems(params).find((i) => i.code === code)!

test('equipment choice replaces robot price and flows into totals', () => {
  const params = { ...DEFAULT_QUOTE_PARAMS, equipment: { robot: 'r210' } }
  expect(evaluateDemoQuote(params, calc600).result.engineering).toBe(1744930)
  const row = rowOf(ROBOT, params)
  expect(row).toMatchObject({ unitPrice: 395000, refPrice: 395000, adjusted: false, basis: '估算价' })
  expect(row.swap).toEqual({ kind: 'robot', optionId: 'r210', original: false })
})

test('manual price is relative to the chosen model', () => {
  expect(rowOf(ROBOT, { equipment: { robot: 'r210' }, unitPrices: { [ROBOT]: 395000 } }).adjusted).toBe(false)
  expect(rowOf(ROBOT, { equipment: { robot: 'r210' }, unitPrices: { [ROBOT]: 400000 } })).toMatchObject({ adjusted: true, refPrice: 395000, unitPrice: 400000 })
})

test('gripper swap changes item name', () => {
  const params = { ...DEFAULT_QUOTE_PARAMS, equipment: { gripper: 'gc' } }
  expect(rowOf(GRIPPER, params)).toMatchObject({ name: '整层夹板式抓手', unitPrice: 48000 })
  expect(evaluateDemoQuote(params, calc600).result.engineering).toBe(1657930)
})

test("no equipment keeps today's list", () => {
  const items = pricedItems(DEFAULT_QUOTE_PARAMS)
  expect(items.find((i) => i.code === ROBOT)!.swap).toEqual({ kind: 'robot', optionId: 'r180', original: true })
  expect(items.find((i) => i.code === GRIPPER)!.swap).toEqual({ kind: 'gripper', optionId: 'gv', original: true })
  expect(items.filter((i) => i.swap === undefined)).toHaveLength(32)
  expect(evaluateDemoQuote(DEFAULT_QUOTE_PARAMS, calc600).result.engineering).toBe(1669930)
})
