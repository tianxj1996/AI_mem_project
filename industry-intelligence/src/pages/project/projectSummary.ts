/**
 * 方案关键数字与进度：方案详情横栏、「我的方案」卡片共用。
 * 投资数字与「投资与报价」页签同一套计算（evaluateDemoQuote），含未保存的参数修改（quoteDraft）。
 */
import type { InfoItem } from '../../components/PageHeader'
import { DEFAULT_QUOTE_PARAMS, evaluateDemoQuote, QUOTE_RATES } from '../../data/demoQuote'
import { paybackText } from './QuoteParts'
import type { QuoteParams } from '../../domain/quote'
import type { Project } from '../../services/api'

/** done 已完成；stale 需重算（不是按当前设计版本做的）；todo 未做；unsaved 投资测算未保存 */
export type StepState = 'done' | 'stale' | 'todo' | 'unsaved'

export interface ProjectSummary {
  casesPerHour: number | null
  casesPerShift: number | null
  /** 瓶颈工序中文名 */
  bottleneck: string[]
  /** 最近一次产出测算不是按当前设计版本做的 */
  calcStale: boolean
  /** 万元 */
  totalInvestment: number | null
  /** 年 */
  staticPayback: number | null
  /** 静态回收期文案（与投资页签一致）：「2.33 年」「无法回收」「待填写」「超过分析期（10 年）」 */
  paybackText: string
  progress: { design: StepState; takt: StepState; quote: StepState }
}

const stepState = (records: { designVersion: number }[], currentVersion: number, missing: StepState): StepState => {
  const last = records[records.length - 1]
  if (!last) return missing
  return last.designVersion === currentVersion ? 'done' : 'stale'
}

export function summarizeProject(project: Project, quoteDraft?: QuoteParams): ProjectSummary {
  const version = project.versions.length
  const lastCalc = project.calcs[project.calcs.length - 1]
  const params = quoteDraft ?? { ...DEFAULT_QUOTE_PARAMS, ...project.quoteParams }
  const { result: q } = evaluateDemoQuote(params, lastCalc)
  return {
    casesPerHour: lastCalc?.result.casesPerHour ?? null,
    casesPerShift: lastCalc?.result.casesPerShift ?? null,
    bottleneck: lastCalc ? lastCalc.result.stages.filter((s) => s.isBottleneck).map((s) => s.label) : [],
    calcStale: !!lastCalc && lastCalc.designVersion !== version,
    totalInvestment: q.totalInvestment === null ? null : q.totalInvestment / 10000,
    staticPayback: q.staticPayback,
    paybackText: paybackText(q, 'static', QUOTE_RATES.analysisYears),
    progress: { design: 'done', takt: stepState(project.calcs, version, 'todo'), quote: stepState(project.quotes, version, 'unsaved') },
  }
}

const NOT_YET: Pick<InfoItem, 'value' | 'tone'> = { value: '未测算', tone: 'muted' }
const int = (v: number) => v.toLocaleString('zh-CN', { maximumFractionDigits: 0 })
const item = (label: string, v: number | null, fmt: (v: number) => string, note?: string): InfoItem =>
  v === null ? { label, ...NOT_YET } : { label, value: fmt(v), ...(note ? { note } : {}) }

/** 页头基本信息：理论产能、班产、瓶颈工序、总投资、静态回收期 */
export function summaryStats(s: ProjectSummary): InfoItem[] {
  const stale = s.calcStale ? '需重算' : undefined
  return [
    item('理论产能', s.casesPerHour, (v) => `${int(v)} 箱/h`, stale),
    item('班产', s.casesPerShift, (v) => `${int(v)} 箱/班`, stale),
    s.bottleneck.length ? { label: '瓶颈工序', value: s.bottleneck.join('、'), tone: 'warn' } : { label: '瓶颈工序', ...NOT_YET },
    item('总投资', s.totalInvestment, (v) => `${v.toFixed(2)} 万元`),
    s.staticPayback === null
      ? { label: '静态回收期', value: s.paybackText, tone: s.paybackText === '无法回收' ? 'warn' : 'muted' }
      : item('静态回收期', s.staticPayback, (v) => `${v.toFixed(2)} 年`),
  ]
}
