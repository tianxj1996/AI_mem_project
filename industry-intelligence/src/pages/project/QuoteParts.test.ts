import { cashflowChartOption } from './QuoteParts'
import { evaluateDemoQuote, DEFAULT_QUOTE_PARAMS } from '../../data/demoQuote'
import { seedProjects } from '../../data/seed'

test('经济分析现金流图：横轴为数值轴，动态回收标记落在小数年份（2.69），不被取整到第 3 年', () => {
  const p = seedProjects()[0]!
  const { result: r } = evaluateDemoQuote({ ...DEFAULT_QUOTE_PARAMS, ...p.quoteParams }, p.calcs.at(-1))
  const opt = cashflowChartOption(r, DEFAULT_QUOTE_PARAMS.discountRate) as {
    xAxis: { type: string }
    series: { markLine?: { data: { xAxis: number }[] } }[]
  }
  expect(opt.xAxis.type).toBe('value')
  const mark = opt.series.find((s) => s.markLine)!.markLine!.data[0]!.xAxis
  expect(mark).toBeCloseTo(r.dynamicPayback!, 6)
  expect(mark).toBeCloseTo(2.69, 2)
})
