import {
  aggregate, buildSchedule, computeDscr, deriveMetrics, drawPlan, evaluateRule, fundingNeed, matchFinancing, summarize, yearly,
  type ComboDef, type EnterpriseProfile, type Investment, type LoanProduct, type ProjectFinance, type Rule,
} from './financing'

const sum = (xs: number[]) => xs.reduce((s, v) => s + v, 0)

describe('buildSchedule 还款计划', () => {
  test('等额本息：10 万、年利率 12%、12 期，月供 8,884.88，期末余额为 0', () => {
    const rows = buildSchedule({ principal: 100_000, annualRate: 0.12, months: 12, method: 'equal-installment' })
    expect(rows).toHaveLength(12)
    for (const r of rows) expect(r.payment).toBeCloseTo(8884.88, 2)
    expect(sum(rows.map((r) => r.principal))).toBeCloseTo(100_000, 6)
    expect(rows.at(-1)!.balance).toBe(0)
  })

  test('等额本金：12 万、12%、12 期，每期还本 1 万，利息逐期递减，合计 7,800', () => {
    const rows = buildSchedule({ principal: 120_000, annualRate: 0.12, months: 12, method: 'equal-principal' })
    expect(rows[0]).toMatchObject({ principal: 10_000, interest: 1200, payment: 11_200 })
    expect(rows[11]!.interest).toBeCloseTo(100, 6)
    expect(sum(rows.map((r) => r.interest))).toBeCloseTo(7800, 6)
  })

  test('宽限期内只付息，之后按剩余期数还本', () => {
    const rows = buildSchedule({ principal: 120_000, annualRate: 0.12, months: 15, graceMonths: 3, method: 'equal-principal' })
    expect(rows.slice(0, 3).map((r) => [r.principal, r.interest])).toEqual([[0, 1200], [0, 1200], [0, 1200]])
    expect(rows[3]).toMatchObject({ principal: 10_000, interest: 1200 })
    expect(rows.at(-1)!.balance).toBe(0)
  })

  test('按月付息、到期还本：末期集中还本', () => {
    const rows = buildSchedule({ principal: 100_000, annualRate: 0.12, months: 12, method: 'interest-only' })
    expect(rows[0]!.payment).toBeCloseTo(1000, 6)
    expect(rows[11]!.payment).toBeCloseTo(101_000, 6)
  })

  test('零利率等额本息按本金平均分摊', () => {
    const rows = buildSchedule({ principal: 120_000, annualRate: 0, months: 12, method: 'equal-installment' })
    for (const r of rows) expect(r.payment).toBeCloseTo(10_000, 6)
  })

  test('一次性手续费在第 1 期收取；年费按每年期初余额收取', () => {
    const lease = buildSchedule({ principal: 100_000, annualRate: 0.12, months: 12, method: 'equal-installment', upfrontFeeRate: 0.01 })
    expect(lease[0]!.fee).toBeCloseTo(1000, 6)
    expect(sum(lease.map((r) => r.fee))).toBeCloseTo(1000, 6)
    const guaranteed = buildSchedule({ principal: 120_000, annualRate: 0.12, months: 24, method: 'equal-principal', annualFeeRate: 0.008 })
    expect(guaranteed[0]!.fee).toBeCloseTo(960, 6)
    expect(guaranteed[12]!.fee).toBeCloseTo(480, 6)
  })

  test('按季还款：期数为月数 ÷ 3，每期利息为一个季度，期末月份为 3、6、9…', () => {
    const rows = buildSchedule({ principal: 120_000, annualRate: 0.12, months: 24, graceMonths: 6, method: 'equal-principal', frequency: 'quarterly' })
    expect(rows).toHaveLength(8)
    expect(rows.map((r) => r.month)).toEqual([3, 6, 9, 12, 15, 18, 21, 24])
    expect(rows[0]).toMatchObject({ principal: 0 })
    expect(rows[0]!.interest).toBeCloseTo(3600, 6)
    expect(rows[2]!.principal).toBeCloseTo(20_000, 6)
    expect(rows.at(-1)!.balance).toBe(0)
  })

  test('分批提款：宽限期利息只按已提款余额计息', () => {
    const rows = buildSchedule({
      principal: 100_000, annualRate: 0.12, months: 12, graceMonths: 6, method: 'equal-principal', frequency: 'quarterly',
      draws: [{ month: 1, ratio: 0.3 }, { month: 3, ratio: 0.4 }, { month: 6, ratio: 0.3 }],
    })
    // 第 1 季：1、2 月余额 3 万，3 月 7 万 → 利息 (3+3+7) 万 × 1%
    expect(rows[0]!.draw).toBeCloseTo(70_000, 6)
    expect(rows[0]!.interest).toBeCloseTo(1300, 6)
    // 第 2 季：4、5 月 7 万，6 月 10 万
    expect(rows[1]!.interest).toBeCloseTo(2400, 6)
    expect(sum(rows.map((r) => r.principal))).toBeCloseTo(100_000, 6)
  })
})

describe('summarize / yearly / DSCR', () => {
  test('无费用时综合年化成本等于名义年利率（含分批提款、按季）', () => {
    const rows = buildSchedule({ principal: 120_000, annualRate: 0.036, months: 60, graceMonths: 6, method: 'equal-principal', frequency: 'quarterly', draws: drawPlan(6) })
    expect(summarize(rows).effectiveAnnualCost).toBeCloseTo(0.036, 10)
  })

  test('有费用时综合年化成本高于名义利率', () => {
    const rows = buildSchedule({ principal: 120_000, annualRate: 0.06, months: 24, method: 'equal-installment', annualFeeRate: 0.008 })
    expect(summarize(rows).effectiveAnnualCost).toBeGreaterThan(0.06)
  })

  test('按年汇总按期末月份归年', () => {
    const rows = buildSchedule({ principal: 120_000, annualRate: 0.12, months: 24, method: 'equal-principal', frequency: 'quarterly' })
    const ys = yearly(rows)
    expect(ys).toHaveLength(2)
    expect(ys[0]!.principal).toBeCloseTo(60_000, 6)
    expect(ys[1]!.endBalance).toBe(0)
  })

  test('年末余额按截至当年的累计提款计算（跨年分批提款）', () => {
    const rows = buildSchedule({ principal: 100_000, annualRate: 0.12, months: 36, graceMonths: 24, method: 'equal-principal', frequency: 'quarterly', draws: [{ month: 1, ratio: 0.5 }, { month: 13, ratio: 0.5 }] })
    expect(yearly(rows).map((y) => Math.round(y.endBalance))).toEqual([50_000, 100_000, 0])
  })

  test('月供（还本期首期）只含本息，不含一次性手续费；首期付款含手续费', () => {
    const s = summarize(buildSchedule({ principal: 100_000, annualRate: 0.12, months: 12, method: 'equal-installment', upfrontFeeRate: 0.01 }))
    expect(s.firstAmortizingPayment).toBeCloseTo(8884.88, 2)
    expect(s.firstPayment).toBeCloseTo(9884.88, 2)
  })

  test('DSCR：主口径取最高年度还本付息，平均口径并列（复核方案文档示例：平均 1.48、最高年度 1.09）', () => {
    const rows = buildSchedule({ principal: 53_000_000, annualRate: 0.034, months: 96, graceMonths: 24, method: 'equal-principal', frequency: 'quarterly' })
    const d = computeDscr(11_500_000, rows)
    expect(d.worstYear).toBe(3)
    expect(d.worst!).toBeCloseTo(1.09, 2)
    expect(d.avg!).toBeCloseTo(1.48, 2)
    expect(computeDscr(null, rows).worst).toBeNull()
  })

  test('提款计划 30% / 40% / 30%：预付第 1 月、到货在建设期中点、验收在建设期末', () => {
    expect(drawPlan(6).map((d) => [d.month, d.ratio])).toEqual([[1, 0.3], [3, 0.4], [6, 0.3]])
    expect(drawPlan(1).map((d) => [d.month, d.ratio])).toEqual([[1, 1]])
  })
})

const inv: Investment = { total: 2_000_000, equipment: 1_500_000, civil: 100_000, service: 100_000, other: 100_000, prep: 100_000, constructionInterest: 50_000, workingCapital: 50_000 }

describe('① 融资需求测算', () => {
  test('资金缺口 = 总投资 − 自筹 − 残值 − 已明确补贴；铺底流动资金由流贷覆盖，其余为资本性支出', () => {
    const n = fundingNeed(inv, { selfFunds: 500_000, residual: 100_000, subsidy: 200_000 })
    expect(n.gap).toBeCloseTo(1_200_000, 6)
    expect(n.amount).toBeCloseTo(1_200_000, 6)
    expect(n.workingCapitalPart).toBeCloseTo(50_000, 6)
    expect(n.capexPart).toBeCloseTo(1_150_000, 6)
    expect(n.shortfall).toBe(0)
  })

  test('拟融资金额不超过总投资 70%，超出部分需追加自筹', () => {
    const n = fundingNeed(inv, { selfFunds: 200_000, residual: 0, subsidy: 0 })
    expect(n.gap).toBeCloseTo(1_800_000, 6)
    expect(n.amount).toBeCloseTo(1_400_000, 6)
    expect(n.shortfall).toBeCloseTo(400_000, 6)
  })
})

const fin = {
  totalAssets: 8000, currentAssets: 3200, cash: 650, totalLiabilities: 4160, currentLiabilities: 2400, shortTermLoans: 800, longTermLoans: 600,
  revenue: 4800, netProfit: 360, operatingCashFlow: 520, operatingCashFlowPrev: 430,
}
const profile: EnterpriseProfile = { selfFundsWan: 60, residualWan: 0, subsidyWan: 10, policyListed: true, collateral: '设备抵押', fin }

describe('主体指标与准入判断', () => {
  test('由核心财务数据算出资产负债率、流动比率、所有者权益与新增融资后有息负债', () => {
    const m = deriveMetrics(profile, 1_000_000)
    expect(m.debtRatio).toBeCloseTo(0.52, 6)
    expect(m.currentRatio).toBeCloseTo(1.333, 3)
    expect(m.equity).toBe(3840)
    expect(m.ocfPositiveYears).toBe(2)
    expect(m.interestBearingAfter).toBeCloseTo(1500, 6)
    expect(m.policyListed).toBe('是')
  })

  test('财务数据未提供时指标为 null', () => {
    const m = deriveMetrics({ ...profile, fin: { ...fin, totalAssets: null, operatingCashFlowPrev: null } }, 0)
    expect(m.debtRatio).toBeNull()
    expect(m.ocfPositiveYears).toBeNull()
  })

  const rule = (r: Partial<Rule>): Rule => ({ id: 'x', label: 'x', metric: 'debtRatio', op: 'le', expected: 0.7, text: '≤ 70%', ...r }) as Rule

  test('满足为 pass，不满足为 fail，未提供为 unknown；可豁免的条件不满足时为 unknown 并说明', () => {
    const m = deriveMetrics(profile, 0)
    expect(evaluateRule(rule({}), m).status).toBe('pass')
    expect(evaluateRule(rule({ metric: 'currentRatio', op: 'ge', expected: 1.5 }), m).status).toBe('fail')
    expect(evaluateRule(rule({ metric: 'collateral', op: 'in', expected: ['厂房抵押'] }), m).status).toBe('fail')
    const loss = deriveMetrics({ ...profile, fin: { ...fin, netProfit: -20 } }, 0)
    const waived = evaluateRule(rule({ metric: 'netProfit', op: 'gt', expected: 0, waiver: '技改期可豁免' }), loss)
    expect(waived.status).toBe('unknown')
    expect(waived.note).toBe('技改期可豁免')
    expect(evaluateRule(rule({}), deriveMetrics({ ...profile, fin: { ...fin, totalAssets: null } }, 0)).status).toBe('unknown')
  })

  test('汇总：有 fail 即不符合；无 fail 有 unknown 为待补；全部 pass 才符合', () => {
    expect(aggregate(['pass', 'unknown', 'fail'])).toBe('fail')
    expect(aggregate(['pass', 'unknown'])).toBe('unknown')
    expect(aggregate(['pass', 'pass'])).toBe('pass')
  })
})

describe('② ③ ④ 产品匹配与组合方案', () => {
  const redLines: Rule[] = [{ id: 'debt', label: '资产负债率', metric: 'debtRatio', op: 'le', expected: 0.7, text: '≤ 70%' }]
  const loan = (o: Partial<NonNullable<LoanProduct['loan']>> = {}): LoanProduct['loan'] => ({ months: 60, method: 'equal-principal', frequency: 'quarterly', annualRate: 0.036, rateRange: [0.031, 0.036], ...o })
  const products: LoanProduct[] = [
    { id: 'fixed', name: '固贷', kind: '固定资产贷款', use: 'capex', scene: '', termRef: '', guarantee: '', inputs: '', terms: [], loan: loan({ graceCoversBuild: true }), rules: [{ id: 'c', label: '担保', metric: 'collateral', op: 'in', expected: ['厂房抵押', '设备抵押'], text: '抵押' }] },
    { id: 'lease', name: '租赁', kind: '融资租赁', use: 'equipment', scene: '', termRef: '', guarantee: '', inputs: '', terms: [], loan: loan({ months: 36, method: 'equal-installment', frequency: 'monthly', annualRate: 0.058, baseRatio: 0.8, upfrontFeeRate: 0.01 }), rules: [] },
    { id: 'wc', name: '流贷', kind: '流动资金贷款', use: 'working-capital', scene: '', termRef: '', guarantee: '', inputs: '', terms: [], loan: loan({ months: 36, method: 'interest-only', annualRate: 0.035 }), rules: [] },
    { id: 'ar', name: '应收', kind: '供应链融资', use: 'receivables', scene: '', termRef: '', guarantee: '', inputs: '', terms: [], loan: loan({ months: 12 }), rules: [] },
    { id: 'sub', name: '贴息', kind: '政策贴息', use: 'overlay', scene: '', termRef: '', guarantee: '', inputs: '', terms: [], rateCut: 0.005, appliesTo: ['fixed'], rules: [{ id: 'p', label: '支持范围', metric: 'policyListed', op: 'in', expected: ['是'], text: '纳入' }] },
  ]
  const combos: ComboDef[] = [
    { id: 'lease-mix', name: '租赁 + 固贷 + 流贷', desc: '', parts: [{ productId: 'lease', covers: 'equipment' }, { productId: 'fixed', covers: 'capex-rest' }, { productId: 'wc', covers: 'working-capital' }], overlayId: 'sub' },
    { id: 'fixed-mix', name: '固贷 + 流贷 + 贴息', desc: '', parts: [{ productId: 'fixed', covers: 'capex' }, { productId: 'wc', covers: 'working-capital' }], overlayId: 'sub' },
  ]
  const project: ProjectFinance = { inv, netCashFlow: 800_000, staticPayback: 2.3, buildMonths: 6, purposes: ['capex', 'equipment', 'working-capital'] }
  const run = (p: EnterpriseProfile = profile, pr: ProjectFinance = project) => matchFinancing(products, combos, redLines, p, pr)

  test('用途不匹配的产品为不适用；贴息只看支持范围', () => {
    const r = run()
    const ar = r.products.find((p) => p.product.id === 'ar')!
    expect(ar.applicable).toBe(false)
    expect(r.products.find((p) => p.product.id === 'sub')!.status).toBe('pass')
    expect(r.products.find((p) => p.product.id === 'fixed')!.rules.map((x) => x.rule.id)).toEqual(['debt', 'c'])
  })

  test('组合按资金用途拆分：固贷覆盖资本性支出（分批提款、宽限期覆盖建设期），流贷覆盖铺底流动资金并在投产时提用', () => {
    const r = run()
    const c = r.combos.find((x) => x.def.id === 'fixed-mix')!
    const [fixed, wc] = c.tranches
    expect(fixed!.amount).toBeCloseTo(r.need.capexPart, 6)
    expect(wc!.amount).toBeCloseTo(50_000, 6)
    expect(fixed!.graceMonths).toBe(6)
    expect(fixed!.schedule[0]!.draw).toBeCloseTo(fixed!.amount * 0.7, 6)
    expect(wc!.startMonth).toBe(6)
    expect(wc!.schedule[0]!.month).toBe(9)
  })

  test('纳入支持范围时固贷叠加贴息，利率下降；未纳入时不贴息', () => {
    const fixedRate = (p: EnterpriseProfile) => run(p).combos.find((x) => x.def.id === 'fixed-mix')!.tranches[0]!.rate
    expect(fixedRate(profile)).toBeCloseTo(0.031, 10)
    expect(fixedRate({ ...profile, policyListed: false })).toBeCloseTo(0.036, 10)
  })

  test('租赁组合：设备费 × 80% 走租赁，其余资本性支出走固贷', () => {
    const c = run().combos.find((x) => x.def.id === 'lease-mix')!
    expect(c.tranches.map((t) => t.product.id)).toEqual(['lease', 'fixed', 'wc'])
    // 资金缺口 200 − 60 − 10 = 130 万，铺底流资 5 万 → 资本性支出 125 万；租赁 min(125, 150 × 80%) = 120 万，固贷 5 万
    expect(c.tranches[0]!.amount).toBeCloseTo(1_200_000, 6)
    expect(c.tranches[1]!.amount).toBeCloseTo(50_000, 6)
  })

  test('排序：成立的组合在前，按综合融资成本从低到高；首个成立组合为推荐', () => {
    const r = run()
    expect(r.combos.map((c) => c.def.id)).toEqual(['fixed-mix', 'lease-mix'])
    expect(r.combos.map((c) => c.recommended)).toEqual([true, false])
  })

  test('DSCR 低于 1.2 的组合不成立并说明原因', () => {
    const r = run(profile, { ...project, netCashFlow: 100_000 })
    expect(r.combos.every((c) => c.status === 'fail')).toBe(true)
    expect(r.combos[0]!.reasons.join()).toContain('DSCR')
    expect(r.combos.some((c) => c.recommended)).toBe(false)
  })

  test('主体红线不满足时所有贷款产品不符合，组合不成立', () => {
    const r = run({ ...profile, fin: { ...fin, totalLiabilities: 6000 } })
    expect(r.products.filter((p) => p.product.use !== 'overlay' && p.applicable).every((p) => p.status === 'fail')).toBe(true)
    expect(r.combos.every((c) => c.status === 'fail')).toBe(true)
  })

  test('年净现金流未知时 DSCR 无法判断，组合为待确认', () => {
    const r = run(profile, { ...project, netCashFlow: null })
    expect(r.combos[0]!.status).toBe('unknown')
  })
})
