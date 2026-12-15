import { summarizeProject, summaryStats } from './projectSummary'
import { seedProjects } from '../../data/seed'
import { DEFAULT_QUOTE_PARAMS, evaluateDemoQuote } from '../../data/demoQuote'
import type { Project } from '../../services/api'

const seed = () => seedProjects()[0]!
/** 追加一个新设计版本（模拟「修改资料重新生成」） */
const withNewVersion = (p: Project): Project => ({ ...p, versions: [...p.versions, { ...p.versions[0]!, version: 2 }] })

test('种子方案：600 箱/h、4,320 箱/班、总投资 199.46 万、回收期 2.33 年，三步都完成', () => {
  const p = seed()
  const s = summarizeProject(p)
  expect(s.casesPerHour).toBe(600)
  expect(s.casesPerShift).toBe(4320)
  expect(s.totalInvestment).toBeCloseTo(199.46, 2)
  expect(s.staticPayback).toBeCloseTo(2.33, 2)
  expect(s.bottleneck).toEqual(p.calcs[0]!.result.stages.filter((x) => x.isBottleneck).map((x) => x.label))
  expect(s.bottleneck.length).toBeGreaterThan(0)
  expect(s.calcStale).toBe(false)
  expect(s.progress).toEqual({ design: 'done', takt: 'done', quote: 'done' })
})

test('有新设计版本：测算与报价都标 stale', () => {
  const s = summarizeProject(withNewVersion(seed()))
  expect(s.calcStale).toBe(true)
  expect(s.progress).toEqual({ design: 'done', takt: 'stale', quote: 'stale' })
})

test('没有测算与报价：产能为空、回收期为空、总投资照算，进度 todo', () => {
  const s = summarizeProject({ ...seed(), calcs: [], quotes: [] })
  expect(s.casesPerHour).toBeNull()
  expect(s.casesPerShift).toBeNull()
  expect(s.bottleneck).toEqual([])
  expect(s.staticPayback).toBeNull()
  expect(s.totalInvestment).toBeCloseTo(199.46, 2)
  expect(s.progress).toEqual({ design: 'done', takt: 'todo', quote: 'unsaved' })
})

test('未保存的参数修改：横栏与「投资与报价」同一套计算', () => {
  const p = seed()
  const draft = { ...DEFAULT_QUOTE_PARAMS, ...p.quoteParams, laborCostPerYear: 80000 }
  const r = evaluateDemoQuote(draft, p.calcs.at(-1)).result
  const s = summarizeProject(p, draft)
  expect(s.totalInvestment).toBe(r.totalInvestment! / 10000)
  expect(s.staticPayback).toBe(r.staticPayback)
  expect(s.staticPayback).not.toBeCloseTo(2.33, 2)
})

test('summaryStats：5 项「标签：数值」，缺值显示未测算，过期标需重算', () => {
  const s = summarizeProject(seed())
  expect(summaryStats(s).map((x) => [x.label, x.value])).toEqual([
    ['理论产能', '600 箱/h'],
    ['班产', '4,320 箱/班'],
    ['瓶颈工序', s.bottleneck.join('、')],
    ['总投资', '199.46 万元'],
    ['静态回收期', '2.33 年'],
  ])
  expect(summaryStats(s)[2]!.tone).toBe('warn')

  const empty = summaryStats(summarizeProject({ ...seed(), calcs: [], quotes: [] }))
  expect(empty[0]).toMatchObject({ label: '理论产能', value: '未测算', tone: 'muted' })

  const stale = summaryStats(summarizeProject(withNewVersion(seed())))
  expect(stale[0]!.note).toBe('需重算')
  expect(stale[1]!.note).toBe('需重算')
})

test('参数齐全但无法回收：页头静态回收期显示「无法回收」（警告色），不写成未测算', () => {
  const p = seed()
  const draft = { ...DEFAULT_QUOTE_PARAMS, ...p.quoteParams, laborCostPerYear: 10000 }
  const s = summarizeProject(p, draft)
  expect(s.paybackText).toBe('无法回收')
  expect(summaryStats(s)[4]).toMatchObject({ label: '静态回收期', value: '无法回收', tone: 'warn' })
})
