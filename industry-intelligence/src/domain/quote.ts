/**
 * 投资估算与工程经济指标（口径同南京资料《投资估算框架-公式版》）：
 * 项目总投资 = 建设投资 + 建设期利息 + 铺底流动资金；建设投资 = 工程费用 + 工程建设其他费用 + 预备费。
 * 经济指标为税前、融资前的简化口径，投资按第 0 年一次投入计。
 */

export type CostSection = 'equipment' | 'civil' | 'service'
export type EquipmentCategory = '机器人系统' | '输送系统' | '托盘与包装' | '厂内物流' | '检测与电控' | '安全防护'
export const EQUIPMENT_CATEGORIES: EquipmentCategory[] = ['机器人系统', '输送系统', '托盘与包装', '厂内物流', '检测与电控', '安全防护']
export type PriceBasis = '南京报价' | '参照南京折算' | '估算价'

export interface QuoteItem {
  /** 12 位编码 AA BB CC DD EEEE */
  code: string
  name: string
  spec?: string
  section: CostSection
  /** section === 'equipment' 时必填 */
  category?: EquipmentCategory
  qty: number
  unit: string
  unitPrice: number
  basis: PriceBasis
  basisNote?: string
  /** 配套项：场景未建模但实际必需 */
  bundled?: boolean
  /** 敏感性「机器人本体单价 ±10%」取这一行 */
  robotBody?: boolean
  /** 对应的 OIP Demo 场景 ID */
  partIds: string[]
}

/** 固定口径（只读） */
export interface QuoteRates {
  /** 费率，乘工程费用 */
  mgmt: number
  design: number
  supervision: number
  insurance: number
  /** 定额（元） */
  bidding: number
  eia: number
  safetyEval: number
  energyEval: number
  prepBasic: number
  prepPrice: number
  loanRatio: number
  loanRate: number
  buildYears: number
  workingCapitalRatio: number
  deprecYears: number
  residualRate: number
  vat: number
  analysisYears: number
}

/** 可调经济参数（替代人数已解析） */
export interface EconomicInput {
  replaced: number | null
  laborCostPerYear?: number
  maintRate?: number
  electricityPerYear?: number
  softwarePerYear?: number
  discountRate?: number
}

export interface CostLine { key: string; label: string; amount: number }
export interface DepreciationRow { category: EquipmentCategory | '合计'; original: number; annual: number; accumulated: number; residual: number }
export interface SensitivityRow { label: string; totalInvestment: number | null; netBenefit: number | null; staticPayback: number | null; deltaPayback: number | null }

export interface QuoteResult {
  equipment: number
  civil: number
  service: number
  engineering: number
  engineeringWithTax: number
  otherLines: CostLine[]
  other: number
  prepBasic: number
  prepPrice: number
  prep: number
  construction: number
  interest: number
  maintenance: number | null
  electricity: number | null
  software: number | null
  running: number | null
  workingCapital: number | null
  totalInvestment: number | null
  laborSaving: number | null
  netBenefit: number | null
  roi: number | null
  /** 年净收益 ≤ 0 或缺参数时为 null */
  staticPayback: number | null
  /** 年净收益 ≤ 0、缺参数或分析期内未回收时为 null */
  dynamicPayback: number | null
  npv: number | null
  irr: number | null
  /** 下标 0..analysisYears：第 0 年为 −总投资，最后一年含期末回收 */
  cashflows: number[] | null
  /** cashflows 之和（含期末回收） */
  cumulative: number | null
  /** 南京资料口径：年净收益 × 分析年限 − 总投资 */
  cumulativeNanjing: number | null
  annualDepreciation: number
  /** 6 个设备类别 + 「合计」 */
  depreciation: DepreciationRow[]
  /** 「基准」+ 6 种情景 */
  sensitivity: SensitivityRow[]
}

/** 有效：有限且非负（0 有效） */
const ok = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

const amount = (i: QuoteItem) => i.qty * i.unitPrice
const sum = (list: QuoteItem[]) => list.reduce((s, i) => s + amount(i), 0)

function npvAt(cashflows: number[], rate: number): number {
  return cashflows.reduce((s, v, t) => s + v / (1 + rate) ** t, 0)
}

/** 内部收益率：[−99%, 1000%] 区间二分；两端 NPV 同号时无解 */
export function irr(cashflows: number[]): number | null {
  let lo = -0.99
  let hi = 10
  const fLo = npvAt(cashflows, lo)
  const fHi = npvAt(cashflows, hi)
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || Math.sign(fLo) === Math.sign(fHi)) return null
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2
    if (Math.sign(npvAt(cashflows, mid)) === Math.sign(fLo)) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** 累计折现净现金流转正的年份（年内线性插值）；分析期内未转正为 null */
function discountedPayback(cashflows: number[], rate: number): number | null {
  let cum = cashflows[0]!
  for (let t = 1; t < cashflows.length; t++) {
    const d = cashflows[t]! / (1 + rate) ** t
    if (cum + d >= 0 && d > 0) return t - 1 + -cum / d
    cum += d
  }
  return null
}

const staticPaybackOf = (total: number | null, net: number | null) => (total !== null && net !== null && net > 0 ? total / net : null)

export function computeQuote(items: QuoteItem[], rates: QuoteRates, econ: EconomicInput): QuoteResult {
  const equipmentItems = items.filter((i) => i.section === 'equipment')
  const equipment = sum(equipmentItems)
  const civil = sum(items.filter((i) => i.section === 'civil'))
  const service = sum(items.filter((i) => i.section === 'service'))
  const engineering = equipment + civil + service

  const otherLines: CostLine[] = [
    { key: 'mgmt', label: '建设单位管理费', amount: engineering * rates.mgmt },
    { key: 'design', label: '勘察设计费', amount: engineering * rates.design },
    { key: 'supervision', label: '工程监理费', amount: engineering * rates.supervision },
    { key: 'bidding', label: '招投标代理费', amount: rates.bidding },
    { key: 'eia', label: '环境影响评价费', amount: rates.eia },
    { key: 'safetyEval', label: '安全评价费', amount: rates.safetyEval },
    { key: 'energyEval', label: '节能评估费', amount: rates.energyEval },
    { key: 'trial', label: '联合试运转费', amount: 0 },
    { key: 'prep', label: '生产准备及开办费', amount: 0 },
    { key: 'insurance', label: '工程保险费', amount: engineering * rates.insurance },
  ]
  const other = otherLines.reduce((s, l) => s + l.amount, 0)
  const prepBasic = (engineering + other) * rates.prepBasic
  const prepPrice = (engineering + other) * rates.prepPrice
  const prep = prepBasic + prepPrice
  const construction = engineering + other + prep
  const interest = construction * rates.loanRatio * rates.loanRate * rates.buildYears * 0.5

  const maintenance = ok(econ.maintRate) ? equipment * econ.maintRate : null
  const electricity = ok(econ.electricityPerYear) ? econ.electricityPerYear : null
  const software = ok(econ.softwarePerYear) ? econ.softwarePerYear : null
  const running = maintenance !== null && electricity !== null && software !== null ? maintenance + electricity + software : null
  const workingCapital = running !== null ? running * rates.workingCapitalRatio : null
  const totalInvestment = workingCapital !== null ? construction + interest + workingCapital : null

  const laborSaving = ok(econ.replaced) && ok(econ.laborCostPerYear) ? econ.replaced * econ.laborCostPerYear : null
  const netBenefit = laborSaving !== null && running !== null ? laborSaving - running : null
  const roi = netBenefit !== null && totalInvestment !== null && totalInvestment > 0 ? netBenefit / totalInvestment : null
  const staticPayback = staticPaybackOf(totalInvestment, netBenefit)

  const n = rates.analysisYears
  const residual = equipment * rates.residualRate
  let cashflows: number[] | null = null
  if (totalInvestment !== null && netBenefit !== null && workingCapital !== null) {
    cashflows = [-totalInvestment, ...Array.from({ length: n }, () => netBenefit)]
    cashflows[n] = cashflows[n]! + residual + workingCapital
  }
  const rate = ok(econ.discountRate) ? econ.discountRate : null
  const npv = cashflows && rate !== null ? npvAt(cashflows, rate) : null
  const irrValue = cashflows ? irr(cashflows) : null
  const dynamicPayback = cashflows && rate !== null && netBenefit !== null && netBenefit > 0 ? discountedPayback(cashflows, rate) : null
  const cumulative = cashflows ? cashflows.reduce((s, v) => s + v, 0) : null
  const cumulativeNanjing = netBenefit !== null && totalInvestment !== null ? netBenefit * n - totalInvestment : null

  const depRow = (category: DepreciationRow['category'], original: number): DepreciationRow => {
    const annual = (original * (1 - rates.residualRate)) / rates.deprecYears
    const accumulated = annual * rates.deprecYears
    return { category, original, annual, accumulated, residual: original - accumulated }
  }
  const depreciation = [
    ...EQUIPMENT_CATEGORIES.map((c) => depRow(c, sum(equipmentItems.filter((i) => i.category === c)))),
    depRow('合计', equipment),
  ]
  const annualDepreciation = depreciation.at(-1)!.annual

  // 敏感性：机器人行只改总投资；人数与人工成本行改人工节省后重算年净收益
  const robotBody = sum(items.filter((i) => i.robotBody))
  const scenario = (label: string, dT: number, laborFactor: number): SensitivityRow => {
    const t = totalInvestment !== null ? totalInvestment + dT : null
    const net = laborSaving !== null && running !== null ? laborSaving * laborFactor - running : null
    const payback = staticPaybackOf(t, net)
    return { label, totalInvestment: t, netBenefit: net, staticPayback: payback, deltaPayback: payback !== null && staticPayback !== null ? payback - staticPayback : null }
  }
  const sensitivity = [
    scenario('基准', 0, 1),
    scenario('机器人本体单价 +10%', robotBody * 0.1, 1),
    scenario('机器人本体单价 −10%', -robotBody * 0.1, 1),
    scenario('替代人数 +20%', 0, 1.2),
    scenario('替代人数 −20%', 0, 0.8),
    scenario('人均人工成本 +10%', 0, 1.1),
    scenario('人均人工成本 −10%', 0, 0.9),
  ]

  return {
    equipment, civil, service, engineering, engineeringWithTax: engineering * (1 + rates.vat),
    otherLines, other, prepBasic, prepPrice, prep, construction, interest,
    maintenance, electricity, software, running, workingCapital, totalInvestment,
    laborSaving, netBenefit, roi, staticPayback, dynamicPayback, npv, irr: irrValue,
    cashflows, cumulative, cumulativeNanjing, annualDepreciation, depreciation, sensitivity,
  }
}

/** 可调经济参数（方案保存的形态）；Override 为 null / undefined 表示「自动」 */
export interface QuoteParams {
  laborCostPerYear?: number
  /** 人工单产 箱/(人·h) */
  manualCasesPerHour?: number
  /** 其他可替代岗位 人/班 */
  extraRolesPerShift?: number
  shiftsOverride?: number | null
  replacedOverride?: number | null
  maintRate?: number
  electricityPerYear?: number
  softwarePerYear?: number
  discountRate?: number
  /** 调整后的单价（元），键为 12 位编码，只存调整过的项；未列出的项按参考价 */
  unitPrices?: Record<string, number>
  /** 可更换项的所选型号 ID（码垛机器人本体、整层抓手）；缺省或未知按原配 */
  equipment?: { robot?: string; gripper?: string }
}

export interface StaffingInput {
  /** 所用产出测算的理论产能；无可用测算时为 null */
  casesPerHour: number | null
  /** 产出测算记录里的每日班次 */
  calcShifts?: number
  manualCasesPerHour?: number
  extraRolesPerShift?: number
  shiftsOverride?: number | null
  replacedOverride?: number | null
}

export interface Staffing {
  casesPerHour: number | null
  shifts: number
  shiftsSource: 'manual' | 'calc' | 'default'
  palletizersPerShift: number | null
  extraPerShift: number | null
  auto: number | null
  replaced: number | null
  manual: boolean
}

export const DEFAULT_SHIFTS = 2

const positive = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

/** 替代人数 =（⌈产能 ÷ 人工单产⌉ + 其他可替代岗位）× 班制；手动值（含 0）优先 */
export function resolveStaffing(s: StaffingInput): Staffing {
  const [shifts, shiftsSource]: [number, Staffing['shiftsSource']] = positive(s.shiftsOverride)
    ? [s.shiftsOverride, 'manual']
    : positive(s.calcShifts)
      ? [s.calcShifts, 'calc']
      : [DEFAULT_SHIFTS, 'default']
  const palletizersPerShift = positive(s.casesPerHour) && positive(s.manualCasesPerHour) ? Math.ceil(s.casesPerHour / s.manualCasesPerHour) : null
  const extraPerShift = ok(s.extraRolesPerShift) ? s.extraRolesPerShift : null
  const auto = palletizersPerShift !== null && extraPerShift !== null ? (palletizersPerShift + extraPerShift) * shifts : null
  const manual = ok(s.replacedOverride)
  return { casesPerHour: s.casesPerHour, shifts, shiftsSource, palletizersPerShift, extraPerShift, auto, replaced: manual ? s.replacedOverride! : auto, manual }
}
