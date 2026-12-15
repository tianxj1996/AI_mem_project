import { App as AntApp } from 'antd'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from './App'

const at = (path: string) =>
  render(
    <AntApp>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </AntApp>,
  )

test('登录页不显示顶部导航栏', () => {
  at('/login')
  expect(screen.getByPlaceholderText('账号')).toBeTruthy()
  expect(document.querySelector('.ant-layout-header')).toBeNull()
})

test('其他页面仍显示顶部导航栏', () => {
  at('/cases')
  expect(document.querySelector('.ant-layout-header')).toBeTruthy()
})

test.each(['/', '/cases', '/cases/layer-palletizing', '/cases/food-cell-a', '/login'])('页面 %s 不出现「演示」字样', (path) => {
  at(path)
  expect(document.body.textContent).not.toContain('演示')
})

const COPYRIGHT = '南京大学-工程管理学院-八个小AI人'

test.each(['/', '/cases', '/cases/food-cell-a', '/login'])('页面 %s 底部显示版权标识', (path) => {
  at(path)
  expect(document.body.textContent).toContain(COPYRIGHT)
})

test('方案详情等整屏页面也显示版权标识', () => {
  localStorage.setItem('ii.session', JSON.stringify({ username: 'admin', displayName: '平台管理员' }))
  at('/projects/prj_demo')
  expect(document.body.textContent).toContain(COPYRIGHT)
  localStorage.removeItem('ii.session')
})

test('案例库统计：6 个案例、4 个含 3D 运行、3 个含仿真实测，无「素材整理中」', () => {
  at('/cases')
  const t = document.querySelector('.page-header')!.textContent!
  expect(t).toMatch(/案例\D*6/)
  expect(t).toMatch(/含 3D 运行\D*4/)
  expect(t).toMatch(/仿真实测\D*3/)
  expect(document.body.textContent).not.toContain('素材整理中')
})

test('从案例库进入案例详情：新页面回到顶部，不沿用上一页的滚动位置', async () => {
  const spy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  at('/cases')
  fireEvent.click(screen.getAllByRole('link', { name: /整层抓取码垛/ })[0]!)
  await screen.findByRole('heading', { level: 1, name: '整层抓取码垛 + 缠膜出站' })
  await waitFor(() => expect(spy).toHaveBeenCalledWith(0, 0))
  spy.mockRestore()
})
