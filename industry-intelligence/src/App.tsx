import { createBrowserRouter, Outlet, RouterProvider, ScrollRestoration, type RouteObject } from 'react-router'
import { PortalLayout } from './layout/PortalLayout'
import { RequireAuth } from './auth/RequireAuth'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { Cases } from './pages/Cases'
import { CaseDetail } from './pages/CaseDetail'
import { Projects } from './pages/Projects'
import { ProjectNew } from './pages/ProjectNew'
import { ProjectDetail } from './pages/project/ProjectDetail'

/** 根路由：进入新页面时回到顶部；浏览器前进 / 后退时恢复离开时的滚动位置 */
function Root() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  )
}

export const routes: RouteObject[] = [
  {
    element: <Root />,
    children: [
      // 登录页独立整屏，不带顶部导航
      { path: '/login', element: <Login /> },
      {
        element: <PortalLayout />,
        children: [
          { path: '/', element: <Home /> },
          { path: '/cases', element: <Cases /> },
          { path: '/cases/:id', element: <CaseDetail /> },
          { path: '/projects', element: <RequireAuth><Projects /></RequireAuth> },
          { path: '/projects/new', element: <RequireAuth><ProjectNew /></RequireAuth> },
          { path: '/projects/:id', element: <RequireAuth><ProjectDetail /></RequireAuth> },
        ],
      },
    ],
  },
]

const router = createBrowserRouter(routes, { basename: '/portal' })

export function App() {
  return <RouterProvider router={router} />
}
