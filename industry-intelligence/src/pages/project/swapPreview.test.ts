import { previewSwap } from './swapPreview'
import { seedProjects } from '../../data/seed'
import { DEFAULT_QUOTE_PARAMS } from '../../data/demoQuote'
import type { Project } from '../../services/api'

const seed = () => seedProjects()[0]!
const base = (p: Project) => ({ ...DEFAULT_QUOTE_PARAMS, ...p.quoteParams })
const r2 = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100)
const R210 = { robot: 'r210', gripper: 'gv' }

test('r210 on seed: investment, capacity and payback before → after', () => {
  const p = seed()
  const r = previewSwap(p, base(p), R210)
  expect(Math.round(r.before.totalInvestment!)).toBe(1994580)
  expect(Math.round(r.after.totalInvestment!)).toBe(2080784)
  expect(r.before.casesPerHour).toBe(600)
  expect(r.after.casesPerHour).toBe(692.31)
  expect(r2(r.before.staticPayback)).toBe(2.33)
  expect(r2(r.after.staticPayback)).toBe(1.98)
  expect(r.cycleFollows).toBe(true)
  expect(r.hasUsableCalc).toBe(true)
})

test('manual cycle 22 does not follow the model', () => {
  const p = { ...seed(), takt: { ...seed().takt, robotCycleS: 22 } }
  const r = previewSwap(p, base(p), R210)
  expect(r.after.casesPerHour).toBe(562.5)
  expect(r.cycleFollows).toBe(false)
})

test('project without calcs: no payback, capacity from takt', () => {
  const p = { ...seed(), calcs: [] }
  const r = previewSwap(p, base(p), R210)
  expect(r.before.staticPayback).toBeNull()
  expect(r.after.staticPayback).toBeNull()
  expect(r.hasUsableCalc).toBe(false)
  expect(r.before.casesPerHour).toBe(600)
  expect(r.after.casesPerHour).toBe(692.31)
})

test("swapped item's manual price in the draft is dropped", () => {
  const p = seed()
  const r = previewSwap(p, { ...base(p), unitPrices: { '010101010001': 400000 } }, R210)
  expect(Math.round(r.after.totalInvestment!)).toBe(2080784)
})
