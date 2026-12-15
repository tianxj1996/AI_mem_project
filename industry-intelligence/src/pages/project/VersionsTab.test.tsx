import { App } from 'antd'
import { render } from '@testing-library/react'
import { VersionsTab } from './VersionsTab'
import { seedProjects } from '../../data/seed'
import type { Project } from '../../services/api'
import type { DetailCtx } from './ProjectDetail'

function makeCtx(project: Project): DetailCtx {
  return { project, setProject: vi.fn(), selectedId: null, setSelectedId: vi.fn(), bridge: null, setBridge: vi.fn(), goTab: vi.fn() }
}
const text = () => document.body.textContent ?? ''
const NOTE = '更换码垛机器人本体：六轴 180 kg 级 → 高速六轴 210 kg 级'

test('calc and quote records show their note', () => {
  const seed = seedProjects()[0]!
  const p: Project = {
    ...seed,
    calcs: seed.calcs.map((c) => ({ ...c, note: `${NOTE}（测算）` })),
    quotes: seed.quotes.map((q) => ({ ...q, note: `${NOTE}（报价）` })),
  }
  render(<App><VersionsTab ctx={makeCtx(p)} /></App>)
  expect(text()).toContain(`${NOTE}（测算）`)
  expect(text()).toContain(`${NOTE}（报价）`)
})

test('records without a note add nothing', () => {
  render(<App><VersionsTab ctx={makeCtx(seedProjects()[0]!)} /></App>)
  expect(text()).not.toContain('更换')
})
