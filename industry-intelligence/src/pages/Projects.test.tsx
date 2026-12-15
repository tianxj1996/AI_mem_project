import { App as AntApp } from 'antd'
import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '../App'
import { seedProjects } from '../data/seed'

const at = (path: string) =>
  render(
    <AntApp>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </AntApp>,
  )

beforeEach(() => localStorage.setItem('ii.session', JSON.stringify({ username: 'admin', displayName: '平台管理员' })))
afterEach(() => localStorage.clear())

test('统计：方案总数、已完成测算、平均静态回收期 2.33、总投资合计 199.46', async () => {
  at('/projects')
  await screen.findByRole('heading', { level: 1, name: '我的方案' })
  const stats = (await screen.findByLabelText('方案统计')).textContent!
  for (const v of ['方案总数', '已完成测算', '平均静态回收期', '2.33', '总投资合计', '199.46']) expect(stats).toContain(v)
})

test('方案卡片：名称链接、三个数字、进度条与三个操作按钮', async () => {
  at('/projects')
  expect(await screen.findByRole('link', { name: '苏州吴中仓 · 2 号码垛线' })).toBeTruthy()
  const card = document.querySelector('.project-card')!.textContent!
  for (const v of ['600 箱/h', '199.46 万元', '2.33 年']) expect(card).toContain(v)
  expect(screen.getByRole('list', { name: '方案进度' }).textContent).toBe('设计方案已完成产出测算已完成投资测算已完成')
  // antd 会在两个汉字的按钮文字中间插入空格（「打 开」），按字间可有空白匹配
  // 只在卡片内查找（顶栏另有「打开菜单」按钮）
  const cardEl = document.querySelector<HTMLElement>('.project-card')!
  for (const b of ['打开', '3D 预览', '测算']) expect(within(cardEl).getByRole('button', { name: new RegExp([...b].join('\\s*')) })).toBeTruthy()
})

test('未保存报价的方案：卡片照常显示总投资，进度显示「未保存」', async () => {
  const ps = seedProjects()
  ps[0]!.quotes = []
  localStorage.setItem('ii.projects', JSON.stringify(ps))
  at('/projects')
  await screen.findByRole('link', { name: '苏州吴中仓 · 2 号码垛线' })
  expect(document.querySelector('.project-card')!.textContent).toContain('199.46')
  expect(screen.getByRole('list', { name: '方案进度' }).textContent).toContain('投资测算未保存')
})
