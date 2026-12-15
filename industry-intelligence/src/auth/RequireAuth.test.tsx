import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useSearchParams } from 'react-router'
import { RequireAuth } from './RequireAuth'
import { api } from '../services/api'

function LoginProbe() {
  const [sp] = useSearchParams()
  return <div>login redirect={sp.get('redirect')}</div>
}

test('未登录访问受保护页面时跳到登录，并带上原地址', async () => {
  await api.logout()
  const router = createMemoryRouter(
    [
      { path: '/login', element: <LoginProbe /> },
      { path: '/projects/:id', element: <RequireAuth><div>detail</div></RequireAuth> },
    ],
    { initialEntries: ['/projects/p1?tab=3d'] },
  )
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('login redirect=/projects/p1?tab=3d')).toBeTruthy()
})

test('已登录时直接渲染受保护页面', async () => {
  await api.login('admin', 'admin123')
  const router = createMemoryRouter(
    [{ path: '/projects/:id', element: <RequireAuth><div>detail</div></RequireAuth> }],
    { initialEntries: ['/projects/p1'] },
  )
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('detail')).toBeTruthy()
  await api.logout()
})
