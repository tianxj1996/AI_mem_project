import { computeThroughput, OIP_DEMO_TAKT, type StageKey, type TaktInput } from './throughput'

/** 架构说明 3.3「演示试算」的数据 */
const doc: TaktInput = {
  infeedPerMin: 12, robotCycleS: 6, casesPerCycle: 1, casesPerPallet: 40,
  palletChangeS: 60, palletChangeBlocks: true, shiftHours: 8, availability: 0.9,
}

test('文档试算', () => {
  const r = computeThroughput(doc)
  expect(r.stationCycleS).toBe(300)
  expect(r.casesPerHour).toBe(480)
  expect(r.palletsPerHour).toBe(12)
  expect(r.bottleneck).toEqual(['palletizing'])
  expect(r.stages.find((s) => s.key === 'palletizing')!.label).toBe('码垛与换托')
  expect(r.casesPerShift).toBe(3456)
})

test('来料成为瓶颈', () => {
  const r = computeThroughput({ ...doc, infeedPerMin: 6 })
  expect(r.casesPerHour).toBe(360)
  expect(r.bottleneck).toEqual(['infeed'])
})

test('缺失循环时间', () => {
  const r = computeThroughput({ ...doc, robotCycleS: undefined })
  expect(r.complete).toBe(false)
  expect(r.casesPerHour).toBeNull()
  expect(r.stages.find((s) => s.key === 'palletizing')!.missing).toContain('robotCycleS')
})

test('为 0 也算缺失且无 Infinity', () => {
  const r = computeThroughput({ ...doc, robotCycleS: 0 })
  expect(r.complete).toBe(false)
  expect(JSON.stringify(r)).not.toMatch(/Infinity|NaN/)
})

test('不停等换托', () => {
  const r = computeThroughput({ ...doc, palletChangeBlocks: false })
  const cap = (k: StageKey) => r.stages.find((s) => s.key === k)!.casesPerHour
  expect(cap('palletizing')).toBe(600)
  expect(cap('palletChange')).toBe(2400)
  expect(cap('infeed')).toBe(720)
  expect(r.casesPerHour).toBe(600)
  expect(r.bottleneck).toEqual(['palletizing'])
})

test('输送能力与来料取小', () => {
  const r = computeThroughput({ ...doc, beltSpeed: 0.5, pitchMm: 500 })
  expect(r.stages.find((s) => s.key === 'conveyor')!.casesPerHour).toBe(3600)
})

test('每日产量', () => {
  expect(computeThroughput({ ...doc, shiftsPerDay: 2 }).casesPerDay).toBe(6912)
})

test('OIP Demo 默认值快照', () => {
  const r = computeThroughput(OIP_DEMO_TAKT)
  expect(r.casesPerHour).toBe(600)
  expect(r.palletsPerHour).toBe(40)
  expect(r.casesPerShift).toBe(4320)
  expect(r.bottleneck).toEqual(['palletizing'])
})

test('缠膜未填写时视为足够并写入假设', () => {
  const r = computeThroughput(doc)
  expect(r.stages.some((s) => s.key === 'wrap')).toBe(false)
  expect(r.assumptions).toContain('缠膜/出站能力视为足够')
  expect(r.assumptions).toContain('简化估算：未计有限缓冲、重启、缺料与堵塞')
})
