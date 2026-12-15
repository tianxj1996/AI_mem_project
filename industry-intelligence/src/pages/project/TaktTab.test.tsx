import { App } from 'antd'
import { fireEvent, render, screen } from '@testing-library/react'
import { TaktTab } from './TaktTab'
import { seedProjects } from '../../data/seed'
import type { Project } from '../../services/api'
import type { DetailCtx } from './ProjectDetail'

function makeCtx(project: Project, over: Partial<DetailCtx> = {}): DetailCtx {
  return { project, setProject: vi.fn(), selectedId: null, setSelectedId: vi.fn(), bridge: null, setBridge: vi.fn(), goTab: vi.fn(), ...over }
}
const view = (ctx: DetailCtx) => (
  <App>
    <TaktTab ctx={ctx} />
  </App>
)
const cycle = () => screen.getByLabelText('一次完整抓放循环') as HTMLInputElement
const cycleRow = () => cycle().closest('.takt-field')!.textContent ?? ''
const project = (equipment: { robot?: string; gripper?: string } | undefined, robotCycleS: number): Project => {
  const seed = seedProjects()[0]!
  return { ...seed, takt: { ...seed.takt, robotCycleS }, quoteParams: { ...seed.quoteParams, equipment } }
}

test('original project keeps 默认值', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  expect(cycleRow()).toContain('默认值')
  expect(cycleRow()).not.toContain('按所选型号')
})

test('swapped project shows 按所选型号 with breakdown', async () => {
  render(view(makeCtx(project({ robot: 'r210' }, 16))))
  expect(cycleRow()).toContain('按所选型号')
  fireEvent.mouseEnter(screen.getByText('按所选型号'))
  expect(await screen.findByText('高速六轴 210 kg 级 16 s + 整层真空吸盘 0 s')).toBeTruthy()
})

test('manual cycle shows the model value', () => {
  render(view(makeCtx(project({ robot: 'r210' }, 22))))
  expect(cycleRow()).toContain('用户填写')
  expect(cycleRow()).toContain('型号值 16 s')
})

test('restore defaults uses the model cycle', () => {
  render(view(makeCtx(project({ robot: 'r210' }, 22))))
  fireEvent.click(screen.getByText('恢复默认值'))
  expect(cycle().value).toBe('16.0')
})

test('saved takt change syncs the form when not dirty', () => {
  const seed = seedProjects()[0]!
  const { rerender } = render(view(makeCtx(seed)))
  rerender(view(makeCtx(project({ robot: 'r210', gripper: 'gv' }, 16))))
  expect(cycle().value).toBe('16.0')
})

test('saved takt change keeps other unsaved edits', () => {
  const seed = seedProjects()[0]!
  const { rerender } = render(view(makeCtx(seed)))
  fireEvent.change(screen.getByLabelText('每托箱数'), { target: { value: '20' } })
  rerender(view(makeCtx(project({ robot: 'r210', gripper: 'gv' }, 16))))
  expect(cycle().value).toBe('16.0')
  expect((screen.getByLabelText('每托箱数') as HTMLInputElement).value).toBe('20')
})

test('dirty form with a manual cycle keeps the manual cycle', () => {
  const seed = seedProjects()[0]!
  const { rerender } = render(view(makeCtx(seed)))
  fireEvent.change(cycle(), { target: { value: '21' } })
  rerender(view(makeCtx(project({ robot: 'r210', gripper: 'gv' }, 16))))
  expect(cycle().value).toBe('21.0')
})
