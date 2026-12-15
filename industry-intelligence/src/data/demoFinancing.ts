/**
 * 融资与贷款演示数据，结构依据 docs/制造业贷款方案v1.4：
 * 产品组合（Output ②）、主体准入红线（第五章）、组合设计逻辑（3.1）、方案基础参数（Output ③）。
 * 利率、额度与企业财务数据均为演示假设，非任何金融机构的真实报价。
 */
import { matchFinancing, type ComboDef, type EnterpriseProfile, type FinancingResult, type LoanProduct, type Rule } from '../domain/financing'
import type { QuoteResult } from '../domain/quote'
import { QUOTE_RATES } from './demoQuote'

/** 主体准入参考红线（方案文档 5.1），对所有贷款产品统一判断 */
export const RED_LINES: Rule[] = [
  { id: 'debt', label: '资产负债率', metric: 'debtRatio', op: 'le', expected: 0.7, text: '≤ 70%' },
  { id: 'current', label: '流动比率', metric: 'currentRatio', op: 'ge', expected: 1, text: '≥ 1.0' },
  { id: 'ocf', label: '经营性现金流量净额', metric: 'ocfPositiveYears', op: 'ge', expected: 2, text: '> 0（连续两年）' },
  { id: 'profit', label: '净利润', metric: 'netProfit', op: 'gt', expected: 0, text: '持续盈利（技改期可豁免）', waiver: '技改期可豁免，需金融机构认定' },
]

export const DEMO_LOAN_PRODUCTS: LoanProduct[] = [
  {
    id: 'fixed-asset-loan',
    name: '固定资产贷款（技改专项）',
    kind: '固定资产贷款',
    use: 'capex',
    scene: '设备购置、厂房建设改造',
    termRef: '5–8 年',
    guarantee: '设备 / 厂房抵押',
    inputs: '项目总投资、固定资产、长期借款、投资回收期',
    loan: { months: 60, graceCoversBuild: true, method: 'equal-principal', frequency: 'quarterly', annualRate: 0.036, rateRange: [0.031, 0.036] },
    rules: [{ id: 'collateral', label: '担保条件', metric: 'collateral', op: 'in', expected: ['厂房抵押', '设备抵押'], text: '可提供设备或厂房抵押' }],
    terms: [
      { label: '额度', value: '资金缺口内，且融资合计不超过项目总投资的 70%（资本金比例要求）' },
      { label: '期限', value: '5 年（参考 5–8 年），宽限期覆盖建设期' },
      { label: '资金用途', value: '严格对应投资构成，专款专用、受托支付' },
      { label: '还款方式', value: '宽限期内按季付息；还本期等额本金、按季还款' },
      { label: '定价', value: '参考 LPR，基准 3.6%；纳入支持范围可叠加贴息，综合 3.1%–3.6%' },
      { label: '提款', value: '按设备预付 / 到货 / 验收节点 30% / 40% / 30% 分批提款' },
      { label: '担保', value: '新购设备按评估值 ≤ 70% 设定抵押率；或厂房、土地按评估值 60%–70% 抵押' },
    ],
  },
  {
    id: 'equipment-lease',
    name: '设备融资租赁 / 按揭',
    kind: '融资租赁',
    use: 'equipment',
    scene: '大型单台设备、分期付款需求',
    termRef: '3–5 年',
    guarantee: '设备所有权安排',
    inputs: '设备清单与报价、分年资金需求',
    loan: { months: 36, method: 'equal-installment', frequency: 'monthly', annualRate: 0.058, rateRange: [0.055, 0.068], upfrontFeeRate: 0.01, baseRatio: 0.8 },
    rules: [],
    terms: [
      { label: '额度', value: '不超过设备购置费的 80%，首付 20% 由企业自筹' },
      { label: '期限', value: '3 年（参考 3–5 年）' },
      { label: '还款方式', value: '按月等额租金' },
      { label: '定价', value: '租息年化 5.5%–6.8%，本测算取 5.8%；手续费为融资额的 1%' },
      { label: '担保', value: '租期内设备所有权归出租人，期满留购后转归企业，一般无需另行抵押' },
    ],
  },
  {
    id: 'working-capital-loan',
    name: '中期流动资金贷款',
    kind: '流动资金贷款',
    use: 'working-capital',
    scene: '铺底流动资金、原材料采购',
    termRef: '1–3 年',
    guarantee: '信用或担保',
    inputs: '流动资产、流动负债、经营性现金流',
    loan: { months: 36, method: 'interest-only', frequency: 'quarterly', annualRate: 0.035, rateRange: [0.031, 0.04] },
    rules: [],
    terms: [
      { label: '额度', value: '仅覆盖铺底流动资金，不与固定资产贷款重复' },
      { label: '期限', value: '3 年（参考 1–3 年），投产时提用' },
      { label: '还款方式', value: '按季付息、到期还本' },
      { label: '定价', value: '年化 3.1%–4.0%，本测算取 3.5%' },
      { label: '担保', value: '资信良好企业可采用信用方式' },
    ],
  },
  {
    id: 'receivables-financing',
    name: '应收账款质押 / 供应链融资',
    kind: '供应链融资',
    use: 'receivables',
    scene: '下游回款周期长、应收占用高',
    termRef: '1 年以内（循环）',
    guarantee: '应收账款质押',
    inputs: '应收账款、主营业务收入',
    loan: { months: 12, method: 'interest-only', frequency: 'monthly', annualRate: 0.04, rateRange: [0.035, 0.045] },
    rules: [],
    terms: [{ label: '用途', value: '经营周转，以应收账款质押循环使用' }],
  },
  {
    id: 'policy-subsidy',
    name: '政策性贴息贷款',
    kind: '政策贴息',
    use: 'overlay',
    scene: '纳入设备更新 / 技改支持范围的项目',
    termRef: '随主产品',
    guarantee: '随主产品',
    inputs: '旧设备残值、政策补贴口径',
    rateCut: 0.005,
    appliesTo: ['fixed-asset-loan'],
    rules: [{ id: 'listed', label: '政策支持范围', metric: 'policyListed', op: 'in', expected: ['是'], text: '纳入设备更新 / 技改支持范围' }],
    terms: [
      { label: '方式', value: '叠加在固定资产贷款上，不单独形成一笔贷款' },
      { label: '贴息', value: '年利率降低 0.5 个百分点，直接冲减融资成本' },
    ],
  },
]

/** 组合设计逻辑（方案文档 3.1）：固贷为主体、流贷为补充、政策降成本 */
export const DEMO_COMBOS: ComboDef[] = [
  {
    id: 'fixed-wc',
    name: '固定资产贷款 + 流动资金贷款 + 政策贴息',
    desc: '固贷为主体，覆盖设备、安装、改造等资本性支出；流贷仅覆盖铺底流动资金，不与固贷重复；叠加设备更新 / 技改贴息降低成本',
    parts: [{ productId: 'fixed-asset-loan', covers: 'capex' }, { productId: 'working-capital-loan', covers: 'working-capital' }],
    overlayId: 'policy-subsidy',
  },
  {
    id: 'lease-fixed-wc',
    name: '设备融资租赁 + 固定资产贷款 + 流动资金贷款',
    desc: '设备费走融资租赁，以设备所有权安排替代抵押；其余资本性支出走固贷；流贷补充铺底流动资金',
    parts: [{ productId: 'equipment-lease', covers: 'equipment' }, { productId: 'fixed-asset-loan', covers: 'capex-rest' }, { productId: 'working-capital-loan', covers: 'working-capital' }],
    overlayId: 'policy-subsidy',
  },
]

/** 融资申请主体 */
export const COMPANY_NAME = '日日送物流有限公司'

/** 申请主体的 13 项核心财务数据（万元）与资金来源（模拟数据） */
export const DEFAULT_PROFILE: EnterpriseProfile = {
  selfFundsWan: 60,
  residualWan: 0,
  subsidyWan: 10,
  policyListed: true,
  collateral: '设备抵押',
  fin: {
    totalAssets: 8000,
    currentAssets: 3200,
    cash: 650,
    totalLiabilities: 4160,
    currentLiabilities: 2400,
    shortTermLoans: 800,
    longTermLoans: 600,
    revenue: 4800,
    netProfit: 360,
    operatingCashFlow: 520,
    operatingCashFlowPrev: 430,
  },
}

export const BUILD_MONTHS = Math.round(QUOTE_RATES.buildYears * 12)

/** 用报价测算结果（投资构成、年净收益、回收期）匹配演示产品；总投资未算出时返回 null */
export function evaluateDemoFinancing(r: QuoteResult, profile: EnterpriseProfile): FinancingResult | null {
  if (r.totalInvestment === null || r.workingCapital === null) return null
  return matchFinancing(DEMO_LOAN_PRODUCTS, DEMO_COMBOS, RED_LINES, profile, {
    inv: {
      total: r.totalInvestment,
      equipment: r.equipment,
      civil: r.civil,
      service: r.service,
      other: r.other,
      prep: r.prep,
      constructionInterest: r.interest,
      workingCapital: r.workingCapital,
    },
    netCashFlow: r.netBenefit,
    staticPayback: r.staticPayback,
    buildMonths: BUILD_MONTHS,
    purposes: ['capex', 'equipment', 'working-capital'],
  })
}
