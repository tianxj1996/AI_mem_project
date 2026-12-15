import { act, render, screen, waitFor } from '@testing-library/react'
import { EChart } from './EChart'
import * as loader from './loadECharts'

const fake = (loader as unknown as { __fake: { init: number; opts: unknown[]; setOption: unknown[]; resize: number; dispose: number } }).__fake
const roCallbacks = (globalThis as unknown as { __roCallbacks: ResizeObserverCallback[] }).__roCallbacks
let width = 600
beforeEach(() => {
  width = 600
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
})
afterEach(() => vi.restoreAllMocks())

test('初始化为 SVG 渲染并设置 option；option 变化重设；尺寸变化 resize；卸载 dispose', async () => {
  const before = { init: fake.init, set: fake.setOption.length, resize: fake.resize, dispose: fake.dispose }
  const { rerender, unmount } = render(<EChart option={{ a: 1 }} ariaLabel="测试图" height={200} />)
  await waitFor(() => expect(fake.init).toBe(before.init + 1))
  expect(fake.opts.at(-1)).toMatchObject({ renderer: 'svg' })
  await waitFor(() => expect(fake.setOption.at(-1)).toEqual({ a: 1 }))

  rerender(<EChart option={{ a: 2 }} ariaLabel="测试图" height={200} />)
  await waitFor(() => expect(fake.setOption.at(-1)).toEqual({ a: 2 }))

  act(() => roCallbacks.at(-1)!([], {} as ResizeObserver))
  expect(fake.resize).toBe(before.resize + 1)

  unmount()
  expect(fake.dispose).toBe(before.dispose + 1)
})

test('带 aria-label 的图形区域与读屏数据表', () => {
  render(<EChart option={{}} ariaLabel="累计净现金流，回本 2.33 年" height={200} table={{ head: ['年份', '累计净现金流（万元）'], rows: [[0, -199.46], [3, 57.01]] }} />)
  expect(screen.getByRole('img', { name: '累计净现金流，回本 2.33 年' })).toBeTruthy()
  const table = document.querySelector('.sr-only table')!
  expect(table.textContent).toContain('-199.46')
  expect(table.textContent).toContain('57.01')
})

test('容器宽度为 0（藏在未显示的分屏里）时不初始化，显示出来后再初始化', async () => {
  width = 0
  const before = fake.init
  render(<EChart option={{ b: 1 }} ariaLabel="隐藏图" height={200} />)
  await new Promise((r) => setTimeout(r, 20))
  expect(fake.init).toBe(before)
  width = 600
  act(() => roCallbacks.at(-1)!([], {} as ResizeObserver))
  await waitFor(() => expect(fake.init).toBe(before + 1))
  expect(fake.setOption.at(-1)).toEqual({ b: 1 })
})
