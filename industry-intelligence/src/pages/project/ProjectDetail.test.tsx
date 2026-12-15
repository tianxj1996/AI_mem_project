import { App as AntApp } from 'antd'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '../../App'
import { seedProjects } from '../../data/seed'

const at = (path: string) =>
  render(
    <AntApp>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </AntApp>,
  )

beforeEach(() => localStorage.setItem('ii.session', JSON.stringify({ username: 'admin', displayName: '平台管理员' })))
afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

test('页头基本信息：更新时间、理论产能、班产、瓶颈工序、总投资、静态回收期', async () => {
  at('/projects/prj_demo?tab=design')
  expect(await screen.findByRole('heading', { level: 1, name: '苏州吴中仓 · 2 号码垛线' })).toBeTruthy()
  const info = document.querySelector('.page-header-info')!.textContent!
  for (const v of ['更新时间', '理论产能', '600 箱/h', '班产', '4,320 箱/班', '瓶颈工序', '总投资', '199.46 万元', '静态回收期', '2.33 年']) expect(info).toContain(v)
  expect(screen.getByRole('button', { name: /修改资料重新生成/ })).toBeTruthy()
})

test('标签栏在吸顶容器里，所有页签共用同一个页头', async () => {
  at('/projects/prj_demo?tab=design')
  const h1 = await screen.findByRole('heading', { level: 1 })
  expect(document.querySelector('.sticky-tabs')!.textContent).toContain('投资与报价')
  fireEvent.click(screen.getByRole('tab', { name: '2D 布局' }))
  expect(screen.getByRole('heading', { level: 1 })).toBe(h1)
})

test('有新版本时页头标「需重算」', async () => {
  const ps = seedProjects()
  ps[0]!.versions.push({ ...ps[0]!.versions[0]!, version: 2 })
  localStorage.setItem('ii.projects', JSON.stringify(ps))
  at('/projects/prj_demo?tab=design')
  expect((await screen.findAllByText('需重算')).length).toBeGreaterThan(0)
})

test('切换页签时 3D iframe 不被卸载', async () => {
  at('/projects/prj_demo?tab=3d')
  await screen.findByRole('heading', { level: 1 })
  const frame = document.querySelector('iframe')!
  expect(frame).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '设计方案' }))
  fireEvent.click(screen.getByRole('tab', { name: '3D 预览' }))
  expect(document.querySelector('iframe')).toBe(frame)
  expect(frame.isConnected).toBe(true)
})

test('切到 2D、3D 页签时自动滚到画布完整可见；切到其他页签不滚', async () => {
  const spy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  at('/projects/prj_demo?tab=design')
  await screen.findByRole('heading', { level: 1 })
  spy.mockClear() // 首次进入页面会回到顶部（ScrollRestoration），这里只看切换页签
  fireEvent.click(screen.getByRole('tab', { name: '节拍与产出' }))
  await new Promise((r) => setTimeout(r, 20))
  expect(spy).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('tab', { name: '3D 预览' }))
  await waitFor(() => expect(spy).toHaveBeenCalled())
})

test('点击跳到 3D：滚动时 3D 页签已挂载，目标位置按页头底边计算（页头滚走、标签栏吸顶）', async () => {
  // 页头外层底边在 300px，顶栏 48px → 应滚到 252
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const bottom = this.classList.contains('detail-head') ? 300 : 0
    return { top: 0, bottom, left: 0, right: 0, width: 0, height: bottom, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
  })
  let mountedAtCall = false
  const spy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {
    mountedAtCall = !!document.querySelector('iframe')
  })
  at('/projects/prj_demo?tab=design')
  await screen.findByRole('heading', { level: 1 })
  fireEvent.click(screen.getByRole('tab', { name: '3D 预览' }))
  await waitFor(() => expect(spy).toHaveBeenCalled())
  expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ top: 252 }))
  expect(mountedAtCall).toBe(true)
})
