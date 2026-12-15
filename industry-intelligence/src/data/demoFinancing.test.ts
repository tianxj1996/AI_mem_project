import { seedProjects } from './seed'
import { DEFAULT_QUOTE_PARAMS, evaluateDemoQuote } from './demoQuote'
import { DEFAULT_PROFILE, evaluateDemoFinancing } from './demoFinancing'

const seedQuote = () => {
  const p = seedProjects()[0]!
  return evaluateDemoQuote({ ...DEFAULT_QUOTE_PARAMS, ...p.quoteParams }, p.calcs.at(-1)).result
}
const wan = (v: number) => (v / 10000).toFixed(2)

test('示例项目：总投资 199.46 − 自筹 60 − 补贴 10 = 拟融资 129.46 万，其中铺底流资 4.35 万走流贷', () => {
  const f = evaluateDemoFinancing(seedQuote(), DEFAULT_PROFILE)!
  expect(wan(f.need.amount)).toBe('129.46')
  expect(wan(f.need.workingCapitalPart)).toBe('4.35')
  expect(wan(f.need.capexPart)).toBe('125.11')
})

test('日日送物流：主体红线全部满足；应收账款质押用途不适用；贴息符合', () => {
  const f = evaluateDemoFinancing(seedQuote(), DEFAULT_PROFILE)!
  expect(f.redLines.every((r) => r.status === 'pass')).toBe(true)
  expect(f.products.find((p) => p.product.id === 'receivables-financing')!.applicable).toBe(false)
  expect(f.products.find((p) => p.product.id === 'policy-subsidy')!.status).toBe('pass')
})

test('推荐「固贷 + 流贷 + 贴息」：固贷 3.1%（贴息后），DSCR 最高年度口径满足 ≥ 1.2', () => {
  const f = evaluateDemoFinancing(seedQuote(), DEFAULT_PROFILE)!
  const [best, alt] = f.combos
  expect(best!.def.id).toBe('fixed-wc')
  expect(best!.recommended).toBe(true)
  expect(best!.tranches[0]!.rate).toBeCloseTo(0.031, 10)
  expect(best!.dscr.worst!).toBeGreaterThanOrEqual(1.2)
  expect(alt!.def.id).toBe('lease-fixed-wc')
  expect(alt!.status).toBe('pass')
})

test('资产负债率超过 70%：贷款产品不符合，组合不成立，没有推荐', () => {
  const f = evaluateDemoFinancing(seedQuote(), { ...DEFAULT_PROFILE, fin: { ...DEFAULT_PROFILE.fin, totalLiabilities: 6000 } })!
  expect(f.combos.every((c) => c.status === 'fail')).toBe(true)
  expect(f.combos.some((c) => c.recommended)).toBe(false)
})

test('总投资未算出时不匹配', () => {
  expect(evaluateDemoFinancing({ ...seedQuote(), totalInvestment: null }, DEFAULT_PROFILE)).toBeNull()
})
