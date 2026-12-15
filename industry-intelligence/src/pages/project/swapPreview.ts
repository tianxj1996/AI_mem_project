/**
 * 更换型号弹窗的预览：模拟 api.saveEquipment 保存后的状态，给出「当前 → 更换后」。
 * 投资与回收期与页头同源（base 为未保存草稿或已保存参数），产能直接用节拍参数算。
 */
import { evaluateDemoQuote, type CalcLike } from '../../data/demoQuote'
import { SWAP_CODE, modelCycleS, optionOf, resolveEquipment, type EquipmentIds, type SwapKind } from '../../data/equipmentOptions'
import type { QuoteParams } from '../../domain/quote'
import { computeThroughput } from '../../domain/throughput'
import { usableCalc, type Project } from '../../services/api'

export interface SwapSnapshot {
  totalInvestment: number | null
  casesPerHour: number | null
  staticPayback: number | null
}

export function previewSwap(
  project: Project,
  base: QuoteParams,
  next: EquipmentIds,
): { before: SwapSnapshot; after: SwapSnapshot; cycleFollows: boolean; hasUsableCalc: boolean } {
  const prev = resolveEquipment(base.equipment)
  const target = resolveEquipment(next)
  const changed = (Object.keys(SWAP_CODE) as SwapKind[]).filter((k) => optionOf(prev, k).id !== optionOf(target, k).id)

  const unitPrices = { ...base.unitPrices }
  for (const k of changed) delete unitPrices[SWAP_CODE[k]]
  const afterParams: QuoteParams = { ...base, equipment: next, unitPrices }

  const cycleFollows = project.takt.robotCycleS === modelCycleS(prev)
  const afterTakt = cycleFollows ? { ...project.takt, robotCycleS: modelCycleS(target) } : project.takt
  const last = project.calcs[project.calcs.length - 1]
  const usable = usableCalc(project)
  // 保存时只有「可用测算」才会追加新测算记录；否则投资与报价仍引用原来的最后一条
  const afterCalc: CalcLike | undefined = usable && cycleFollows && changed.length ? { id: 'preview', input: afterTakt, result: computeThroughput(afterTakt) } : last

  const snap = (params: QuoteParams, calc: CalcLike | undefined, takt: Project['takt']): SwapSnapshot => {
    const { result } = evaluateDemoQuote(params, calc)
    return { totalInvestment: result.totalInvestment, casesPerHour: computeThroughput(takt).casesPerHour, staticPayback: result.staticPayback }
  }
  return {
    before: snap(base, last, project.takt),
    after: snap(afterParams, afterCalc, afterTakt),
    cycleFollows,
    hasUsableCalc: !!usable,
  }
}
