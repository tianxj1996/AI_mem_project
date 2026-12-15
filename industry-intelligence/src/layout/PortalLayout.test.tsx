import { App as AntApp } from 'antd'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '../App'

const at = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AntApp>
      <RouterProvider router={router} />
    </AntApp>,
  )
  return router
}

afterEach(() => localStorage.removeItem('ii.session'))

test('手机菜单：点开后显示页面导航、创建方案与账号操作', async () => {
  localStorage.setItem('ii.session', JSON.stringify({ username: 'admin', displayName: '平台管理员' }))
  at('/')
  fireEvent.click(screen.getByRole('button', { name: '打开菜单' }))
  const drawer = await screen.findByRole('dialog')
  for (const name of ['首页', '案例库', '我的方案']) expect(within(drawer).getByRole('link', { name })).toBeTruthy()
  expect(within(drawer).getByRole('button', { name: /创建方案/ })).toBeTruthy()
  expect(within(drawer).getByText('平台管理员')).toBeTruthy()
  expect(within(drawer).getByRole('button', { name: /退出登录/ })).toBeTruthy()
})

test('手机菜单：未登录时显示登录入口，不显示我的方案', async () => {
  at('/cases')
  fireEvent.click(screen.getByRole('button', { name: '打开菜单' }))
  const drawer = await screen.findByRole('dialog')
  expect(within(drawer).queryByRole('link', { name: '我的方案' })).toBeNull()
  expect(within(drawer).getByRole('button', { name: /登\s*录/ })).toBeTruthy()
})

test('手机菜单：点链接后跳转并收起菜单', async () => {
  const router = at('/')
  fireEvent.click(screen.getByRole('button', { name: '打开菜单' }))
  const drawer = await screen.findByRole('dialog')
  fireEvent.click(within(drawer).getByRole('link', { name: '案例库' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/cases'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})
