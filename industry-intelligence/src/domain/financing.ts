/**
 * 融资与贷款，口径依据 docs/制造业贷款方案v1.4：
 * ① 资金缺口 = 项目总投资 − 企业自筹 − 旧设备残值回收 − 已明确的政策补贴；拟融资金额 ≤ 总投资 70%（资本金比例要求）。
 * ② 主体准入红线（由 13 项核心财务数据算出）+ 产品条件，三值判断，未提供不默认通过。
 * ③ 组合方案：固贷为主体覆盖资本性支出，流贷仅覆盖铺底流动资金，政策贴息叠加降成本；宽限期覆盖建设期，按 30%/40%/30% 分批提款。
 * ④ DSCR = 年净现金流 ÷ 年还本付息，≥ 1.2 为方案成立底线。主口径取最高年度（不以平均值掩盖还本压力），平均口径并列。
 * 计息：按月计提（当月余额 × 年利率 ÷ 12），按月或按季结付。金额单位为元，企业财务数据单位为万元。
 */

export type RepaymentMethod = 'equal-principal' | 'equal-installment' | 'interest-only'
export type Frequency = 'monthly' | 'quarterly'

export interface Draw { month: number; ratio: number; label?: string }

export interface LoanTerms {
  principal: number
  /** 名义年利率 */
  annualRate: number
  /** 总期限（月，含宽限期） */
  months: number
  /** 宽限期（月）：只付息不还本 */
  graceMonths?: number
  method: RepaymentMethod
  /** 结付频率，默认按月 */
  frequency?: Frequency
  /** 分批提款（月份从 1 起，比例合计 1）；缺省为第 1 月一次提款 */
  draws?: Draw[]
  /** 一次性费用率（按融资额，第 1 期收取），如融资租赁手续费 */
  upfrontFeeRate?: number
  /** 年费率（按每年第 1 期的计息余额收取），如担保费 */
  annualFeeRate?: number
}

export interface ScheduleRow {
  period: number
  /** 本期结付所在月份（项目时间轴，从 1 起） */
  month: number
  /** 本期提款 */
  draw: number
  /** 本期计息余额（含本期提款，还本前） */
  openingBalance: number
  principal: number
  interest: number
  fee: number
  /** 本期合计 = 本金 + 利息 + 费用 */
  payment: number
  balance: number
  /** 本期各月余额之和（用于综合年化成本） */
  balanceMonths: number
}

const stepOf = (f?: Frequency) => (f === 'quarterly' ? 3 : 1)

export function buildSchedule(t: LoanTerms): ScheduleRow[] {
  const step = stepOf(t.frequency)
  const periods = Math.max(1, Math.round(t.months / step))
  const grace = Math.min(Math.round((t.graceMonths ?? 0) / step), periods - 1)
  const amortPeriods = periods - grace
  const rp = (t.annualRate * step) / 12
  const draws = new Map<number, number>()
  for (const d of t.draws ?? [{ month: 1, ratio: 1 }]) draws.set(d.month, (draws.get(d.month) ?? 0) + t.principal * d.ratio)
  const rows: ScheduleRow[] = []
  let balance = 0
  let annuity: number | null = null
  for (let period = 1; period <= periods; period++) {
    let drawn = 0
    let interest = 0
    let balanceMonths = 0
    for (let m = (period - 1) * step + 1; m <= period * step; m++) {
      const d = draws.get(m) ?? 0
      balance += d
      drawn += d
      interest += (balance * t.annualRate) / 12
      balanceMonths += balance
    }
    const last = period === periods
    let principal = 0
    if (period > grace) {
      if (last) principal = balance
      else if (t.method === 'equal-principal') principal = t.principal / amortPeriods
      else if (t.method === 'equal-installment') {
        annuity ??= rp === 0 ? balance / amortPeriods : (balance * rp * (1 + rp) ** amortPeriods) / ((1 + rp) ** amortPeriods - 1)
        principal = annuity - interest
      }
    }
    let fee = 0
    if (period === 1 && t.upfrontFeeRate) fee += t.principal * t.upfrontFeeRate
    if ((period - 1) % (12 / step) === 0 && t.annualFeeRate) fee += balance * t.annualFeeRate
    const openingBalance = balance
    balance = last ? 0 : balance - principal
    rows.push({ period, month: period * step, draw: drawn, openingBalance, principal, interest, fee, payment: principal + interest + fee, balance, balanceMonths })
  }
  return rows
}

/** 按建设期生成 30% / 40% / 30% 提款节点：设备预付（第 1 月）、到货（建设期中点）、验收（建设期末） */
export function drawPlan(buildMonths: number): Draw[] {
  if (buildMonths < 3) return [{ month: 1, ratio: 1, label: '一次提款' }]
  return [
    { month: 1, ratio: 0.3, label: '设备预付' },
    { month: Math.ceil(buildMonths / 2), ratio: 0.4, label: '设备到货' },
    { month: buildMonths, ratio: 0.3, label: '安装验收' },
  ]
}

export interface YearRow { year: number; principal: number; interest: number; fee: number; payment: number; endBalance: number }

/** 按结付月份归年（第 1–12 月为第 1 年）；多笔贷款的计划可直接拼接后汇总 */
export function yearly(rows: ScheduleRow[]): YearRow[] {
  const map = new Map<number, YearRow & { draw: number }>()
  for (const row of rows) {
    const year = Math.ceil(row.month / 12)
    let y = map.get(year)
    if (!y) {
      y = { year, principal: 0, interest: 0, fee: 0, payment: 0, endBalance: 0, draw: 0 }
      map.set(year, y)
    }
    y.draw += row.draw
    y.principal += row.principal
    y.interest += row.interest
    y.fee += row.fee
    y.payment += row.payment
  }
  const out = [...map.values()].sort((a, b) => a.year - b.year)
  // 年末余额 = 截至当年末的累计提款 − 累计还本
  let drawn = 0
  let repaid = 0
  return out.map(({ draw, ...y }) => {
    drawn += draw
    repaid += y.principal
    return { ...y, endBalance: Math.max(0, drawn - repaid) }
  })
}

export interface ScheduleSummary {
  totalInterest: number
  totalFees: number
  totalPayment: number
  /** 第 1 期付款（含一次性费用） */
  firstPayment: number
  /** 第一次还本那一期的本金 + 利息（不含费用），即宽限期后的「月供 / 季供」 */
  firstAmortizingPayment: number
  maxYearPayment: number
  /** 年均还本付息 = 还款总额 ÷ 年数 */
  avgYearPayment: number
  /** 综合年化成本 = (利息 + 费用) ÷ (Σ 月末余额 ÷ 12)，跨期限、跨费用结构可比 */
  effectiveAnnualCost: number
}

export function summarize(rows: ScheduleRow[]): ScheduleSummary {
  if (!rows.length) return { totalInterest: 0, totalFees: 0, totalPayment: 0, firstPayment: 0, firstAmortizingPayment: 0, maxYearPayment: 0, avgYearPayment: 0, effectiveAnnualCost: 0 }
  const s = (f: (r: ScheduleRow) => number) => rows.reduce((acc, r) => acc + f(r), 0)
  const totalInterest = s((r) => r.interest)
  const totalFees = s((r) => r.fee)
  const totalPayment = s((r) => r.payment)
  const balanceYears = s((r) => r.balanceMonths) / 12
  const sorted = [...rows].sort((a, b) => a.month - b.month)
  const firstAmortizing = sorted.find((r) => r.principal > 0) ?? sorted[0]!
  const ys = yearly(rows)
  return {
    totalInterest,
    totalFees,
    totalPayment,
    firstPayment: sorted[0]!.payment,
    firstAmortizingPayment: firstAmortizing.principal + firstAmortizing.interest,
    maxYearPayment: Math.max(...ys.map((y) => y.payment)),
    avgYearPayment: totalPayment / ys.length,
    effectiveAnnualCost: balanceYears > 0 ? (totalInterest + totalFees) / balanceYears : 0,
  }
}

export interface DscrResult {
  /** 主口径：年净现金流 ÷ 最高年度还本付息 */
  worst: number | null
  worstYear: number | null
  /** 平均口径：年净现金流 ÷ 年均还本付息 */
  avg: number | null
  maxYearPayment: number
  avgYearPayment: number
}

export const DSCR_FLOOR = 1.2

export function computeDscr(netCashFlow: number | null, rows: ScheduleRow[]): DscrResult {
  const ys = yearly(rows)
  const s = summarize(rows)
  const worstRow = ys.reduce<YearRow | null>((a, b) => (!a || b.payment > a.payment ? b : a), null)
  const ok = netCashFlow !== null && s.maxYearPayment > 0
  return {
    worst: ok ? netCashFlow / s.maxYearPayment : null,
    worstYear: worstRow?.year ?? null,
    avg: ok && s.avgYearPayment > 0 ? netCashFlow / s.avgYearPayment : null,
    maxYearPayment: s.maxYearPayment,
    avgYearPayment: s.avgYearPayment,
  }
}

/* ---------- ① 融资需求测算 ---------- */

/** 项目总投资构成（元），口径同「投资与报价」 */
export interface Investment {
  total: number
  equipment: number
  civil: number
  service: number
  other: number
  prep: number
  constructionInterest: number
  workingCapital: number
}

export interface FundingSources { selfFunds: number; residual: number; subsidy: number }

export interface FundingNeed {
  total: number
  sources: FundingSources
  /** 资金缺口 = 总投资 − 自筹 − 残值 − 补贴 */
  gap: number
  /** 融资上限 = 总投资 × 70% */
  cap: number
  /** 拟融资金额 = min(资金缺口, 上限) */
  amount: number
  /** 资金缺口超过上限的部分，需追加自筹 */
  shortfall: number
  /** 由流动资金贷款覆盖的铺底流动资金 */
  workingCapitalPart: number
  /** 由固贷 / 租赁覆盖的资本性支出 */
  capexPart: number
}

export const MAX_FINANCING_RATIO = 0.7

export function fundingNeed(inv: Investment, sources: FundingSources, maxRatio = MAX_FINANCING_RATIO): FundingNeed {
  const gap = Math.max(0, inv.total - sources.selfFunds - sources.residual - sources.subsidy)
  const cap = inv.total * maxRatio
  const amount = Math.min(gap, cap)
  const workingCapitalPart = Math.min(inv.workingCapital, amount)
  return { total: inv.total, sources, gap, cap, amount, shortfall: gap - amount, workingCapitalPart, capexPart: amount - workingCapitalPart }
}

/* ---------- 企业数据与主体指标 ---------- */

export type Collateral = '厂房抵押' | '设备抵押' | '仅保证' | '无'

/** 核心财务数据（万元）；资产负债率、所有者权益由系统计算；null 为未提供 */
export interface FinancialData {
  totalAssets: number | null
  currentAssets: number | null
  cash: number | null
  totalLiabilities: number | null
  currentLiabilities: number | null
  shortTermLoans: number | null
  longTermLoans: number | null
  revenue: number | null
  netProfit: number | null
  operatingCashFlow: number | null
  /** 上一年经营性现金流量净额（判断「连续两年 > 0」） */
  operatingCashFlowPrev: number | null
}

export interface EnterpriseProfile {
  /** 企业自筹资金（万元） */
  selfFundsWan: number
  /** 旧设备残值回收（万元） */
  residualWan: number
  /** 已明确的政策补贴（万元） */
  subsidyWan: number
  /** 是否纳入设备更新 / 技改支持范围；null 为未确认 */
  policyListed: boolean | null
  collateral: Collateral | null
  fin: FinancialData
}

export interface Metrics {
  debtRatio: number | null
  currentRatio: number | null
  /** 所有者权益（万元） */
  equity: number | null
  /** 近两年经营性现金流为正的年数；任一年未提供为 null */
  ocfPositiveYears: number | null
  netProfit: number | null
  /** 新增融资后有息负债（万元）= 短期借款 + 长期借款 + 拟融资金额 */
  interestBearingAfter: number | null
  /** 新增融资后有息负债 ÷ 总资产 */
  interestBearingRatio: number | null
  collateral: Collateral | null
  policyListed: '是' | '否' | null
}

const div = (a: number | null, b: number | null) => (a === null || b === null || b === 0 ? null : a / b)

export function deriveMetrics(p: EnterpriseProfile, financingAmount: number): Metrics {
  const f = p.fin
  const ocf = [f.operatingCashFlow, f.operatingCashFlowPrev]
  const interestBearingAfter = f.shortTermLoans === null || f.longTermLoans === null ? null : f.shortTermLoans + f.longTermLoans + financingAmount / 10000
  return {
    debtRatio: div(f.totalLiabilities, f.totalAssets),
    currentRatio: div(f.currentAssets, f.currentLiabilities),
    equity: f.totalAssets === null || f.totalLiabilities === null ? null : f.totalAssets - f.totalLiabilities,
    ocfPositiveYears: ocf.some((v) => v === null) ? null : ocf.filter((v) => (v as number) > 0).length,
    netProfit: f.netProfit,
    interestBearingAfter,
    interestBearingRatio: div(interestBearingAfter, f.totalAssets),
    collateral: p.collateral,
    policyListed: p.policyListed === null ? null : p.policyListed ? '是' : '否',
  }
}

export type Tri = 'pass' | 'fail' | 'unknown'
export type RuleOp = 'ge' | 'le' | 'gt' | 'in'

export interface Rule {
  id: string
  label: string
  metric: keyof Metrics
  op: RuleOp
  expected: number | readonly string[]
  /** 要求文案，如「≤ 70%」 */
  text: string
  /** 不满足时可豁免（如「技改期可豁免」）：判为待确认，不直接否决 */
  waiver?: string
}

export interface RuleResult { rule: Rule; status: Tri; actual: unknown; note?: string }

export function evaluateRule(rule: Rule, metrics: Metrics): RuleResult {
  const actual = metrics[rule.metric]
  if (actual === null || actual === undefined) return { rule, status: 'unknown', actual, note: '未提供' }
  let ok: boolean
  if (rule.op === 'in') ok = (rule.expected as readonly string[]).includes(String(actual))
  else {
    const v = Number(actual)
    const e = rule.expected as number
    ok = rule.op === 'ge' ? v >= e : rule.op === 'le' ? v <= e : v > e
  }
  if (ok) return { rule, status: 'pass', actual }
  return rule.waiver ? { rule, status: 'unknown', actual, note: rule.waiver } : { rule, status: 'fail', actual }
}

export function aggregate(statuses: readonly Tri[]): Tri {
  if (statuses.includes('fail')) return 'fail'
  if (statuses.includes('unknown')) return 'unknown'
  return 'pass'
}

/* ---------- ② 产品 ---------- */

export type Use = 'capex' | 'equipment' | 'working-capital' | 'receivables' | 'overlay'

export interface LoanSpec {
  months: number
  graceMonths?: number
  /** 宽限期覆盖建设期（固贷） */
  graceCoversBuild?: boolean
  method: RepaymentMethod
  frequency: Frequency
  /** 基准年利率（贴息前） */
  annualRate: number
  rateRange: [number, number]
  upfrontFeeRate?: number
  /** 额度占用途基数的比例上限（如融资租赁 ≤ 设备费 80%） */
  baseRatio?: number
}

export interface LoanProduct {
  id: string
  name: string
  kind: string
  use: Use
  /** 适用场景、期限参考、担保方式、依赖的核心 Input（方案文档 Output ②） */
  scene: string
  termRef: string
  guarantee: string
  inputs: string
  terms: { label: string; value: string }[]
  /** 产品自身条件（主体准入红线另行统一判断） */
  rules: Rule[]
  loan?: LoanSpec
  /** 政策贴息：降低的年利率（百分点）与适用产品 */
  rateCut?: number
  appliesTo?: string[]
}

export interface ProductMatch {
  product: LoanProduct
  /** 资金用途是否与本项目匹配 */
  applicable: boolean
  reason?: string
  status: Tri
  rules: RuleResult[]
}

/* ---------- ③ 组合方案 ---------- */

export type Covers = 'capex' | 'equipment' | 'capex-rest' | 'working-capital'

export interface ComboDef {
  id: string
  name: string
  desc: string
  parts: { productId: string; covers: Covers }[]
  /** 叠加的政策贴息产品 */
  overlayId?: string
}

export interface Tranche {
  product: LoanProduct
  covers: Covers
  amount: number
  /** 实际年利率（含贴息） */
  rate: number
  subsidized: boolean
  graceMonths: number
  draws: Draw[]
  /** 在项目时间轴上的起始偏移（月）：流贷在投产时提用 */
  startMonth: number
  /** 已平移到项目时间轴的还款计划 */
  schedule: ScheduleRow[]
  summary: ScheduleSummary
}

export interface ComboResult {
  def: ComboDef
  tranches: Tranche[]
  status: Tri
  reasons: string[]
  rows: ScheduleRow[]
  years: YearRow[]
  summary: ScheduleSummary
  dscr: DscrResult
  /** 融资后回收期 ≈ 静态回收期 + 建设期 */
  postPayback: number | null
  recommended: boolean
}

export interface ProjectFinance {
  inv: Investment
  /** 年净现金流 = 年替代人工节省 − 新增运行成本 */
  netCashFlow: number | null
  staticPayback: number | null
  buildMonths: number
  /** 本项目的资金用途 */
  purposes: Use[]
}

export interface FinancingResult {
  project: ProjectFinance
  need: FundingNeed
  metrics: Metrics
  redLines: RuleResult[]
  products: ProductMatch[]
  combos: ComboResult[]
}

const STATUS_ORDER: Record<Tri, number> = { pass: 0, unknown: 1, fail: 2 }
const fmtWan = (v: number) => (v / 10000).toFixed(2)

export function matchFinancing(
  products: readonly LoanProduct[],
  combos: readonly ComboDef[],
  redLineRules: readonly Rule[],
  profile: EnterpriseProfile,
  project: ProjectFinance,
): FinancingResult {
  const need = fundingNeed(project.inv, { selfFunds: profile.selfFundsWan * 10000, residual: profile.residualWan * 10000, subsidy: profile.subsidyWan * 10000 })
  const metrics = deriveMetrics(profile, need.amount)
  const redLines = redLineRules.map((r) => evaluateRule(r, metrics))

  const matches: ProductMatch[] = products.map((product) => {
    if (product.use !== 'overlay' && !project.purposes.includes(product.use)) {
      return { product, applicable: false, reason: `用途不匹配：本项目为设备投资，无「${product.scene}」类资金需求`, status: 'fail', rules: [] }
    }
    const rules = [...(product.use === 'overlay' ? [] : redLines), ...product.rules.map((r) => evaluateRule(r, metrics))]
    return { product, applicable: true, status: aggregate(rules.map((r) => r.status)), rules }
  })
  const matchOf = (id: string) => matches.find((m) => m.product.id === id)!

  const results = combos.map((def): ComboResult => {
    const overlay = def.overlayId ? matchOf(def.overlayId) : undefined
    const tranches: Tranche[] = []
    let equipmentFinanced = 0
    for (const part of def.parts) {
      const product = matchOf(part.productId).product
      const spec = product.loan!
      let amount = 0
      if (part.covers === 'capex') amount = need.capexPart
      else if (part.covers === 'working-capital') amount = need.workingCapitalPart
      else if (part.covers === 'equipment') amount = equipmentFinanced = Math.min(need.capexPart, project.inv.equipment * (spec.baseRatio ?? 1))
      else amount = need.capexPart - equipmentFinanced
      if (amount <= 0.5) continue
      const subsidized = !!overlay && overlay.status === 'pass' && !!overlay.product.appliesTo?.includes(product.id)
      const rate = spec.annualRate - (subsidized ? overlay!.product.rateCut ?? 0 : 0)
      const graceMonths = spec.graceCoversBuild ? project.buildMonths : spec.graceMonths ?? 0
      const draws = spec.graceCoversBuild ? drawPlan(project.buildMonths) : [{ month: 1, ratio: 1, label: part.covers === 'working-capital' ? '投产时提用' : '一次提款' }]
      const startMonth = part.covers === 'working-capital' ? project.buildMonths : 0
      const schedule = buildSchedule({ principal: amount, annualRate: rate, months: spec.months, graceMonths, method: spec.method, frequency: spec.frequency, draws, upfrontFeeRate: spec.upfrontFeeRate })
        .map((r) => ({ ...r, month: r.month + startMonth }))
      tranches.push({ product, covers: part.covers, amount, rate, subsidized, graceMonths, draws, startMonth, schedule, summary: summarize(schedule) })
    }
    const rows = tranches.flatMap((t) => t.schedule)
    const dscr = computeDscr(project.netCashFlow, rows)
    const reasons: string[] = []
    const statuses: Tri[] = []
    for (const t of tranches) {
      const m = matchOf(t.product.id)
      statuses.push(m.status)
      const failed = m.rules.find((r) => r.status === 'fail')
      const unknown = m.rules.find((r) => r.status === 'unknown')
      if (failed) reasons.push(`${t.product.name}：${failed.rule.label}不满足（要求${failed.rule.text}）`)
      else if (unknown) reasons.push(`${t.product.name}：${unknown.rule.label}${unknown.note === '未提供' ? '未提供' : `待确认（${unknown.note}）`}`)
    }
    if (dscr.worst === null) {
      statuses.push('unknown')
      reasons.push('年净现金流未知，无法测算 DSCR')
    } else if (dscr.worst < DSCR_FLOOR) {
      statuses.push('fail')
      reasons.push(`DSCR ${dscr.worst.toFixed(2)} < ${DSCR_FLOOR}：第 ${dscr.worstYear} 年还本付息 ${fmtWan(dscr.maxYearPayment)} 万元，超出项目现金流承受能力`)
    }
    return {
      def,
      tranches,
      status: aggregate(statuses),
      reasons: [...new Set(reasons)],
      rows,
      years: yearly(rows),
      summary: summarize(rows),
      dscr,
      postPayback: project.staticPayback === null ? null : project.staticPayback + project.buildMonths / 12,
      recommended: false,
    }
  })
  results.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.summary.effectiveAnnualCost - b.summary.effectiveAnnualCost)
  if (results[0]?.status === 'pass') results[0].recommended = true
  return { project, need, metrics, redLines, products: matches, combos: results }
}
