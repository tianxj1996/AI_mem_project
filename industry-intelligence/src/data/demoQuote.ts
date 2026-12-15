/**
 * OIP Demo 码垛线的报价清单与经济参数默认值（设计文档 2026-11-26 第 5.3、5.4 节）。
 * 结构与单价参照南京项目《码垛机器人工作站物料报价清单》，设备以 Demo 场景为准；均为参考价，待正式询价。
 */
import { computeQuote, resolveStaffing, type QuoteItem, type QuoteParams, type QuoteRates, type QuoteResult, type Staffing } from '../domain/quote'
import type { TaktInput, ThroughputResult } from '../domain/throughput'
import { SCENE } from './devices'
import { SWAP_CODE, optionOf, resolveEquipment, type SwapKind } from './equipmentOptions'

const idsOf = (packageId: string) => SCENE.parts.filter((p) => p.packageId === packageId).map((p) => p.id)

type Def = Omit<QuoteItem, 'section' | 'partIds'> & { partIds?: string[] }
const equipment = (d: Def): QuoteItem => ({ ...d, section: 'equipment', partIds: d.partIds ?? [] })
const civil = (d: Def): QuoteItem => ({ ...d, section: 'civil', partIds: d.partIds ?? [] })
const service = (d: Def): QuoteItem => ({ ...d, section: 'service', partIds: d.partIds ?? [] })

const ROLLER = { unit: 'm', unitPrice: 12000, basis: '参照南京折算', basisNote: '南京带式约 14.6 千元/m、链式约 16.1 千元/m，辊道结构较简单取 12,000 元/m', category: '输送系统' } as const

export const DEMO_QUOTE_ITEMS: QuoteItem[] = [
  // 机器人系统
  equipment({ code: '010101010001', name: '码垛机器人本体', spec: '六轴，180 kg 级（整层 5 箱 × 10 kg + 吸盘）', category: '机器人系统', qty: 1, unit: '台', unitPrice: 320000, basis: '参照南京折算', basisNote: '南京四轴 60 kg 为 280,000', robotBody: true, partIds: ['pt_160'] }),
  equipment({ code: '010101020001', name: '整层真空吸盘抓手', spec: '吸盘尺寸约 1.2 × 1.0 m，一次抓一层', category: '机器人系统', qty: 1, unit: '套', unitPrice: 60000, basis: '参照南京折算', basisNote: '南京夹板式为 45,000', partIds: ['pt_160'] }),
  equipment({ code: '010101030001', name: '机器人控制柜（含示教器）', category: '机器人系统', qty: 1, unit: '台', unitPrice: 40000, basis: '南京报价', bundled: true }),
  // 输送系统
  equipment({ code: '010102010001', name: '卸车柔性输送机', spec: 'L = 16.7 m，W = 0.5 m', category: '输送系统', qty: 1, unit: '条', unitPrice: 58000, basis: '估算价', partIds: ['pt_2'] }),
  equipment({ ...ROLLER, code: '010102020001', name: '来料辊道输送线', spec: 'L = 4.2 m，W = 1.6 m', qty: 4.2, partIds: ['pt_1'] }),
  equipment({ ...ROLLER, code: '010102020002', name: '排箱辊道', spec: 'L = 2.4 m', qty: 2.4, partIds: ['pt_149'] }),
  equipment({ ...ROLLER, code: '010102020003', name: '码垛工位辊道', spec: 'L = 1.7 m', qty: 1.7, partIds: ['pt_162'] }),
  equipment({ ...ROLLER, code: '010102020004', name: '托盘输送线', spec: 'L = 4.3 m', qty: 4.3, partIds: ['pt_205'] }),
  equipment({ ...ROLLER, code: '010102020005', name: '满垛出站输送', spec: 'L = 4.5 m', qty: 4.5, partIds: ['pt_207'] }),
  equipment({ ...ROLLER, code: '010102020006', name: '出站缓存辊道', spec: 'L = 1.8 m', qty: 1.8, partIds: ['pt_210'] }),
  equipment({ code: '010102030001', name: '成层链式移载机', category: '输送系统', qty: 1, unit: '台', unitPrice: 35000, basis: '估算价', partIds: ['pt_151'] }),
  equipment({ code: '010102030002', name: '托盘链式移载机', category: '输送系统', qty: 1, unit: '台', unitPrice: 35000, basis: '估算价', partIds: ['pt_179'] }),
  equipment({ code: '010102040001', name: '出站转台', category: '输送系统', qty: 1, unit: '台', unitPrice: 45000, basis: '估算价', partIds: ['pt_209'] }),
  equipment({ code: '010102050001', name: '转向挡板', category: '输送系统', qty: 1, unit: '台', unitPrice: 12000, basis: '估算价', partIds: ['pt_145'] }),
  equipment({ code: '010102060001', name: '气动挡停', category: '输送系统', qty: 1, unit: '套', unitPrice: 6000, basis: '估算价', partIds: ['pt_150'] }),
  // 托盘与包装
  equipment({ code: '010103010001', name: '空托盘供给机', spec: '叠盘式，容量 10 托', category: '托盘与包装', qty: 1, unit: '套', unitPrice: 65000, basis: '南京报价', partIds: ['pt_206'] }),
  equipment({ code: '010103020001', name: '缠膜机', spec: '转盘式', category: '托盘与包装', qty: 1, unit: '台', unitPrice: 55000, basis: '南京报价', partIds: ['pt_208'] }),
  // 厂内物流
  equipment({ code: '010104010001', name: '托盘补给 AGV', spec: '叉车式，举升 3.5 m，含调度接入', category: '厂内物流', qty: 1, unit: '台', unitPrice: 180000, basis: '估算价', partIds: ['pt_217'] }),
  equipment({ code: '010104010002', name: '入库 AGV', spec: '叉车式，举升 3.5 m，含调度接入', category: '厂内物流', qty: 1, unit: '台', unitPrice: 180000, basis: '估算价', partIds: ['pt_216'] }),
  // 检测与电控
  equipment({ code: '010105010001', name: '主控柜（含安全 PLC）', category: '检测与电控', qty: 1, unit: '台', unitPrice: 60000, basis: '南京报价', bundled: true }),
  equipment({ code: '010105020001', name: 'HMI 触摸屏操作台', category: '检测与电控', qty: 1, unit: '台', unitPrice: 25000, basis: '南京报价', bundled: true }),
  equipment({ code: '010105030001', name: '光电传感器', category: '检测与电控', qty: 13, unit: '个', unitPrice: 800, basis: '估算价', partIds: idsOf('oip.diffuse-sensor') }),
  equipment({ code: '010105040001', name: '条码扫描器', category: '检测与电控', qty: 1, unit: '台', unitPrice: 12000, basis: '估算价', partIds: ['pt_143'] }),
  equipment({ code: '010105050001', name: '三色警示灯', category: '检测与电控', qty: 1, unit: '套', unitPrice: 450, basis: '南京报价', partIds: ['pt_159'] }),
  equipment({ code: '010105060001', name: '启停/急停按钮盒', spec: '启动、停止各 1，急停 5', category: '检测与电控', qty: 7, unit: '处', unitPrice: 500, basis: '南京报价', partIds: idsOf('oip.push-button') }),
  // 安全防护
  equipment({ code: '010106010001', name: '安全围栏', spec: 'H = 2000，合计约 25.9 m', category: '安全防护', qty: 25.9, unit: 'm', unitPrice: 2000, basis: '参照南京折算', basisNote: '南京约 13 m 为 28,000', partIds: idsOf('oip.fence') }),
  equipment({ code: '010106020001', name: '安全门（含门锁）', category: '安全防护', qty: 1, unit: '套', unitPrice: 4000, basis: '估算价', partIds: ['pt_192'] }),
  equipment({ code: '010106030001', name: '安全光栅', category: '安全防护', qty: 3, unit: '套', unitPrice: 6000, basis: '南京报价', partIds: ['pt_193', 'pt_196', 'pt_199'] }),
  // 土建及辅助物料
  civil({ code: '010201010001', name: '机器人钢底座及设备基础', qty: 1, unit: '座', unitPrice: 12000, basis: '参照南京折算', basisNote: '南京基础 8,000，另加钢底座', partIds: ['pt_161'] }),
  civil({ code: '010202010001', name: '木托盘 1219 × 1016', spec: '码垛位 1 块 + 供托机 10 块', qty: 11, unit: '块', unitPrice: 180, basis: '南京报价' }),
  civil({ code: '010203010001', name: '地面标识', spec: '14 处区域标线', qty: 1, unit: '项', unitPrice: 8000, basis: '估算价', partIds: idsOf('oip.floor-marking') }),
  civil({ code: '010204010001', name: '电气线缆、桥架与气路辅材', qty: 1, unit: '批', unitPrice: 45000, basis: '参照南京折算', basisNote: '南京 15 kW 为 30,000', bundled: true }),
  // 安装调试服务
  service({ code: '010301010001', name: '安装调试与联机试运行', qty: 1, unit: '项', unitPrice: 80000, basis: '参照南京折算', basisNote: '占设备费约 5.3%，南京为 5.5%' }),
  service({ code: '010302010001', name: '操作培训与随机备件包', qty: 1, unit: '项', unitPrice: 20000, basis: '参照南京折算', basisNote: '南京为 15,000' }),
]

/** 固定口径（只读），取自南京资料；贷款三项为演示假设、待金融组确认 */
export const QUOTE_RATES: QuoteRates = {
  mgmt: 0.015, design: 0.02, supervision: 0.012, insurance: 0.003, bidding: 8000, eia: 15000, safetyEval: 12000, energyEval: 8000,
  prepBasic: 0.06, prepPrice: 0.02, loanRatio: 0.5, loanRate: 0.045, buildYears: 0.5,
  workingCapitalRatio: 0.3, deprecYears: 10, residualRate: 0.05, vat: 0.13, analysisYears: 10,
}

export const DEFAULT_QUOTE_PARAMS: QuoteParams = {
  laborCostPerYear: 100000,
  manualCasesPerHour: 170,
  extraRolesPerShift: 1,
  shiftsOverride: null,
  replacedOverride: null,
  maintRate: 0.03,
  electricityPerYear: 80000,
  softwarePerYear: 20000,
  discountRate: 0.08,
}

/** 报价项 + 参考价与是否调整；可更换项另带所选型号 */
export type PricedItem = QuoteItem & { refPrice: number; adjusted: boolean; swap?: { kind: SwapKind; optionId: string; original: boolean } }

/**
 * 先按所选型号替换可更换项的名称、规格、单价与价格依据（作为该项参考价），
 * 再套方案的调整价；负数、非有限数忽略，等于参考价视为未调整
 */
export function pricedItems(params: QuoteParams): PricedItem[] {
  const choice = resolveEquipment(params.equipment)
  return DEMO_QUOTE_ITEMS.map((raw) => {
    const kind = (Object.keys(SWAP_CODE) as SwapKind[]).find((k) => SWAP_CODE[k] === raw.code)
    let i: QuoteItem & { swap?: PricedItem['swap'] } = raw
    if (kind) {
      const o = optionOf(choice, kind)
      i = { ...raw, name: o.name, spec: o.spec, unitPrice: o.unitPrice, basis: o.basis, basisNote: o.basisNote, swap: { kind, optionId: o.id, original: o.original } }
    }
    const v = params.unitPrices?.[i.code]
    const adjusted = typeof v === 'number' && Number.isFinite(v) && v >= 0 && v !== i.unitPrice
    return { ...i, refPrice: i.unitPrice, unitPrice: adjusted ? v : i.unitPrice, adjusted }
  })
}

export interface CalcLike { id: string; input: TaktInput; result: ThroughputResult }

/** 用最后一条产出测算（结果完整时）推算替代人数，再计算报价与经济指标 */
export function evaluateDemoQuote(params: QuoteParams, lastCalc: CalcLike | undefined): { staffing: Staffing; result: QuoteResult; calcId?: string } {
  const usable = lastCalc?.result.complete ? lastCalc : undefined
  const staffing = resolveStaffing({
    casesPerHour: usable?.result.casesPerHour ?? null,
    calcShifts: usable?.input.shiftsPerDay,
    manualCasesPerHour: params.manualCasesPerHour,
    extraRolesPerShift: params.extraRolesPerShift,
    shiftsOverride: params.shiftsOverride,
    replacedOverride: params.replacedOverride,
  })
  const result = computeQuote(pricedItems(params), QUOTE_RATES, {
    replaced: staffing.replaced,
    laborCostPerYear: params.laborCostPerYear,
    maintRate: params.maintRate,
    electricityPerYear: params.electricityPerYear,
    softwarePerYear: params.softwarePerYear,
    discountRate: params.discountRate,
  })
  return { staffing, result, calcId: usable && !staffing.manual && staffing.auto !== null ? usable.id : undefined }
}
