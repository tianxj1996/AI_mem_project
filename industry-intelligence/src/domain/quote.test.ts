import { computeQuote, irr, resolveStaffing, type QuoteItem, type QuoteRates, type EconomicInput } from './quote'

const eq = (code: string, name: string, category: QuoteItem['category'], qty: number, unitPrice: number, extra: Partial<QuoteItem> = {}): QuoteItem => ({
  code, name, section: 'equipment', category, qty, unit: '台', unitPrice, basis: '南京报价', partIds: [], ...extra,
})
const line = (section: 'civil' | 'service', code: string, name: string, qty: number, unitPrice: number): QuoteItem => ({
  code, name, section, qty, unit: '项', unitPrice, basis: '南京报价', partIds: [],
})

/** 南京资料《投资估算框架-公式版》参数表的 19 项 */
const NANJING_ITEMS: QuoteItem[] = [
  eq('010101010001', '码垛机器人本体', '机器人系统', 1, 280000, { robotBody: true }),
  eq('010101020001', '夹板式末端执行器', '机器人系统', 1, 45000),
  eq('010102010001', '来料输送线', '输送系统', 1, 38000),
  eq('010102020001', '托盘输送线', '输送系统', 1, 95000),
  eq('010103010001', '空托盘库', '托盘与包装', 1, 65000),
  eq('010103020001', '自动缠膜机', '托盘与包装', 1, 55000),
  eq('010104010001', '3D视觉系统', '检测与电控', 1, 80000),
  eq('010104020001', '机器人控制柜', '检测与电控', 1, 40000),
  eq('010104030001', '主控柜', '检测与电控', 1, 60000),
  eq('010104040001', 'HMI', '检测与电控', 1, 25000),
  eq('010105010001', '安全围栏及安全门', '安全防护', 1, 28000),
  eq('010105020001', '安全光栅', '安全防护', 2, 6000),
  eq('010105030001', '急停按钮盒', '安全防护', 4, 500),
  eq('010105040001', '三色警示灯', '安全防护', 1, 450),
  line('civil', '010201010001', '机器人设备基础', 1, 8000),
  line('civil', '010202010001', '木托盘', 11, 180),
  line('civil', '010203010001', '电气线缆/桥架/气路辅材', 1, 30000),
  line('service', '010301010001', '安装调试与联机试运行', 1, 45000),
  line('service', '010302010001', '操作培训与随机备件包', 1, 15000),
]

const RATES: QuoteRates = {
  mgmt: 0.015, design: 0.02, supervision: 0.012, insurance: 0.003, bidding: 8000, eia: 15000, safetyEval: 12000, energyEval: 8000,
  prepBasic: 0.06, prepPrice: 0.02, loanRatio: 0.5, loanRate: 0.045, buildYears: 0.5,
  workingCapitalRatio: 0.3, deprecYears: 10, residualRate: 0.05, vat: 0.13, analysisYears: 10,
}

const NANJING_ECON: EconomicInput = { replaced: 12, laborCostPerYear: 100000, maintRate: 0.03, electricityPerYear: 35000, softwarePerYear: 12000, discountRate: 0.08 }

const hasNaN = (v: unknown): boolean =>
  typeof v === 'number' ? Number.isNaN(v) : Array.isArray(v) ? v.some(hasNaN) : v !== null && typeof v === 'object' ? Object.values(v).some(hasNaN) : false

test('reproduces Nanjing estimate', () => {
  const r = computeQuote(NANJING_ITEMS, RATES, NANJING_ECON)
  expect(r.equipment).toBe(825450)
  expect(r.civil).toBe(39980)
  expect(r.service).toBe(60000)
  expect(r.engineering).toBe(925430)
  expect(Math.round(r.other)).toBe(89272)
  expect(Math.round(r.prep)).toBe(81176)
  expect(Math.round(r.interest)).toBe(6164)
  expect(Math.round(r.workingCapital!)).toBe(21529)
  expect(Math.round(r.totalInvestment!)).toBe(1123571)
  expect(Math.round(r.netBenefit!)).toBe(1128237)
  expect(r.staticPayback!).toBeCloseTo(1.0, 2)
  expect(Math.round(r.annualDepreciation)).toBe(78418)
  expect(Math.round(r.engineeringWithTax)).toBe(1045736)
})

test('cash flow: year 0 is −T, last year adds residual + working capital', () => {
  const r = computeQuote(NANJING_ITEMS, RATES, NANJING_ECON)
  const cf = r.cashflows!
  expect(cf).toHaveLength(11)
  expect(cf[0]).toBeCloseTo(-r.totalInvestment!, 6)
  expect(cf[5]).toBeCloseTo(r.netBenefit!, 6)
  expect(cf[10]).toBeCloseTo(r.netBenefit! + 825450 * 0.05 + r.workingCapital!, 6)
  expect(r.cumulative!).toBeCloseTo(cf.reduce((s, v) => s + v, 0), 6)
  expect(r.cumulativeNanjing!).toBeCloseTo(r.netBenefit! * 10 - r.totalInvestment!, 6)
})

test('irr solves npv = 0', () => {
  expect(irr([-100, ...Array(10).fill(30)])!).toBeCloseTo(0.2732, 3)
})

test('irr returns null when no sign change', () => {
  expect(irr([100, 10, 10])).toBeNull()
})

test('discount rate 0 → dynamic payback equals static', () => {
  const r = computeQuote(NANJING_ITEMS, RATES, { ...NANJING_ECON, discountRate: 0 })
  expect(r.dynamicPayback!).toBeCloseTo(r.staticPayback!, 2)
})

test('net benefit ≤ 0 → paybacks null, npv/irr still computed', () => {
  const r = computeQuote(NANJING_ITEMS, RATES, { ...NANJING_ECON, laborCostPerYear: 1000 })
  expect(r.netBenefit!).toBeLessThan(0)
  expect(r.staticPayback).toBeNull()
  expect(r.dynamicPayback).toBeNull()
  expect(Number.isFinite(r.npv)).toBe(true)
  expect(r.npv!).toBeLessThan(0)
  expect(r.irr === null || Number.isFinite(r.irr)).toBe(true)
  expect(hasNaN(r)).toBe(false)
})

test('blank electricity → dependent values null, others intact', () => {
  const r = computeQuote(NANJING_ITEMS, RATES, { ...NANJING_ECON, electricityPerYear: undefined })
  expect(r.electricity).toBeNull()
  expect(r.running).toBeNull()
  expect(r.workingCapital).toBeNull()
  expect(r.totalInvestment).toBeNull()
  expect(r.netBenefit).toBeNull()
  expect(r.npv).toBeNull()
  expect(r.staticPayback).toBeNull()
  expect(r.engineering).toBe(925430)
  expect(r.maintenance).toBeCloseTo(825450 * 0.03, 6)
  expect(hasNaN(r)).toBe(false)
})

test('missing replaced headcount → labor saving null, investment intact', () => {
  const r = computeQuote(NANJING_ITEMS, RATES, { ...NANJING_ECON, replaced: null })
  expect(r.laborSaving).toBeNull()
  expect(r.netBenefit).toBeNull()
  expect(Math.round(r.totalInvestment!)).toBe(1123571)
})

test('depreciation rows: 6 categories + 合计, total annual = equipment × .95 / 10', () => {
  const r = computeQuote(NANJING_ITEMS, RATES, NANJING_ECON)
  expect(r.depreciation.map((d) => d.category)).toEqual(['机器人系统', '输送系统', '托盘与包装', '厂内物流', '检测与电控', '安全防护', '合计'])
  const total = r.depreciation.at(-1)!
  expect(total.original).toBe(825450)
  expect(total.annual).toBeCloseTo(825450 * 0.95 / 10, 6)
  expect(total.accumulated).toBeCloseTo(total.annual * 10, 6)
  expect(total.residual).toBeCloseTo(825450 * 0.05, 6)
  expect(r.depreciation[0]!.original).toBe(325000)
  expect(r.depreciation[3]!.original).toBe(0)
})

test('sensitivity: base + 6 rows in spec order', () => {
  const r = computeQuote(NANJING_ITEMS, RATES, NANJING_ECON)
  expect(r.sensitivity.map((s) => s.label)).toEqual([
    '基准', '机器人本体单价 +10%', '机器人本体单价 −10%', '替代人数 +20%', '替代人数 −20%', '人均人工成本 +10%', '人均人工成本 −10%',
  ])
  const [base, robotUp, , staffUp] = r.sensitivity
  expect(base!.deltaPayback).toBe(0)
  expect(robotUp!.totalInvestment!).toBeCloseTo(r.totalInvestment! + 28000, 6)
  expect(robotUp!.netBenefit!).toBeCloseTo(r.netBenefit!, 6)
  expect(staffUp!.netBenefit!).toBeCloseTo(1200000 * 1.2 - 71763.5, 6)
  expect(staffUp!.deltaPayback!).toBeLessThan(0)
})

describe('resolveStaffing', () => {
  const base = { casesPerHour: 600, manualCasesPerHour: 170, extraRolesPerShift: 1 }

  test('default shifts: (⌈600/170⌉ + 1) × 2 = 10', () => {
    const s = resolveStaffing(base)
    expect(s.palletizersPerShift).toBe(4)
    expect(s.auto).toBe(10)
    expect(s.shifts).toBe(2)
    expect(s.shiftsSource).toBe('default')
    expect(s.replaced).toBe(10)
    expect(s.manual).toBe(false)
  })
  test('720 cases/h → 12', () => {
    expect(resolveStaffing({ ...base, casesPerHour: 720 }).auto).toBe(12)
  })
  test('follows shifts from the calc', () => {
    const s = resolveStaffing({ ...base, calcShifts: 3 })
    expect(s.auto).toBe(15)
    expect(s.shiftsSource).toBe('calc')
  })
  test('manual shifts override', () => {
    const s = resolveStaffing({ ...base, calcShifts: 3, shiftsOverride: 1 })
    expect(s.auto).toBe(5)
    expect(s.shiftsSource).toBe('manual')
  })
  test('override zero: replaced 0 is a valid manual value', () => {
    const s = resolveStaffing({ ...base, replacedOverride: 0 })
    expect(s.replaced).toBe(0)
    expect(s.manual).toBe(true)
    expect(s.auto).toBe(10)
  })
  test('shiftsOverride 0 is invalid (must be > 0) → falls back', () => {
    const s = resolveStaffing({ ...base, shiftsOverride: 0 })
    expect(s.shifts).toBe(2)
    expect(s.shiftsSource).toBe('default')
  })
  test('no output → no auto headcount', () => {
    const s = resolveStaffing({ ...base, casesPerHour: null })
    expect(s.auto).toBeNull()
    expect(s.replaced).toBeNull()
  })
  test('no output + manual override → uses override', () => {
    expect(resolveStaffing({ ...base, casesPerHour: null, replacedOverride: 7 }).replaced).toBe(7)
  })
  test('manual productivity 0 → no palletizer count', () => {
    const s = resolveStaffing({ ...base, manualCasesPerHour: 0 })
    expect(s.palletizersPerShift).toBeNull()
    expect(s.auto).toBeNull()
  })
})
