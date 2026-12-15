import { computeThroughput, OIP_DEMO_TAKT } from '../domain/throughput'
import type { Project } from '../services/api'
import { makeQuoteRecord, SAMPLE_INPUT } from '../services/api'
import { DEFAULT_QUOTE_PARAMS } from './demoQuote'

/** 种子数据：一个已完成的示例方案，便于直接从「我的方案」进入详情演示 */
export function seedProjects(): Project[] {
  const created = '2026-11-20T09:30:00.000Z'
  const calcAt = '2026-11-20T10:12:00.000Z'
  const quoteAt = '2026-11-20T10:20:00.000Z'
  const versions: Project['versions'] = [
    { version: 1, createdAt: created, input: { ...SAMPLE_INPUT, name: '苏州吴中仓 · 2 号码垛线', area: 1100 }, note: '首次生成' },
  ]
  const calcs: Project['calcs'] = [{ id: 'calc_demo', at: calcAt, designVersion: 1, input: { ...OIP_DEMO_TAKT }, result: computeThroughput(OIP_DEMO_TAKT) }]
  return [
    {
      id: 'prj_demo',
      name: '苏州吴中仓 · 2 号码垛线',
      status: 'done',
      createdAt: created,
      updatedAt: quoteAt,
      versions,
      takt: { ...OIP_DEMO_TAKT },
      calcs,
      quoteParams: { ...DEFAULT_QUOTE_PARAMS },
      quotes: [makeQuoteRecord({ versions, calcs }, DEFAULT_QUOTE_PARAMS, 'quote_demo', quoteAt)],
    },
  ]
}
