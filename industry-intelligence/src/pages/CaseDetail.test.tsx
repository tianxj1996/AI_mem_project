import { App } from 'antd'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { CaseDetail } from './CaseDetail'
import { CASES } from '../data/cases'
import { DEMO_DESIGN } from '../data/designMock'

const view = (id: string) =>
  render(
    <App>
      <MemoryRouter initialEntries={[`/cases/${id}`]}>
        <Routes>
          <Route path="/cases/:id" element={<CaseDetail />} />
        </Routes>
      </MemoryRouter>
    </App>,
  )
const text = () => document.body.textContent ?? ''
const siblingCard = () => screen.getByText('同车间其他路线方案').closest('.ant-card') as HTMLElement

test('案例顺序：真实素材在前，素材整理中在后', () => {
  expect(CASES.map((c) => c.id)).toEqual(['layer-palletizing', 'food-cell-a', 'food-cell-b', 'food-cell-c', 'single-case-palletizing', 'mixed-sku-palletizing'])
})

test('路线 A 详情：工序、2D、仿真实测与同车间方案', () => {
  const { container } = view('food-cell-a')
  expect(screen.getByRole('heading', { name: '箱装成品码垛单元 · 路线 A' })).toBeTruthy()
  expect(text()).toContain('视觉定位取料')
  expect(text()).toContain('仿真实测')
  expect([...container.querySelectorAll('svg title')].some((t) => t.textContent?.includes('埃斯顿四轴码垛机器人'))).toBe(true)
  const hrefs = within(siblingCard()).getAllByRole('link').map((a) => a.getAttribute('href'))
  expect(hrefs).toEqual(['/cases/food-cell-b', '/cases/food-cell-c'])
})

test('从路线 A 跳到 B 时页面整体切换，3D 回到未加载状态', () => {
  view('food-cell-a')
  fireEvent.click(screen.getByText('加载 3D 场景', { selector: 'button span' }))
  expect(screen.queryByText('加载 3D 场景', { selector: 'button span' })).toBeNull()
  fireEvent.click(within(siblingCard()).getByText('箱装成品码垛单元 · 路线 B'))
  expect(screen.getByRole('heading', { name: '箱装成品码垛单元 · 路线 B' })).toBeTruthy()
  expect(screen.getByText('加载 3D 场景', { selector: 'button span' })).toBeTruthy()
})

test('整层抓取案例不显示同车间方案，工序仍来自设计 Demo', () => {
  view('layer-palletizing')
  expect(text()).not.toContain('同车间其他路线方案')
  expect(text()).toContain(DEMO_DESIGN.steps[0]!.name)
})

test('无素材案例：显示矢量封面与说明，不再显示「素材整理中」', () => {
  view('single-case-palletizing')
  expect(screen.getByRole('heading', { level: 1, name: '单箱抓取双工位码垛' })).toBeTruthy()
  const img = screen.getByRole('img', { name: /单箱抓取双工位码垛/ }) as HTMLImageElement
  expect(img.getAttribute('src')).toBe('/portal/cases/single-case-palletizing.svg')
  expect(text()).toContain('工艺示意图，2D / 3D 场景待接入')
  expect(text()).not.toContain('素材整理中')
})
