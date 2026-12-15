import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { PageHeader, type PageHeaderProps } from './PageHeader'

const view = (props: PageHeaderProps) =>
  render(
    <MemoryRouter>
      <PageHeader {...props} />
    </MemoryRouter>,
  )

test('h1 标题与面包屑', () => {
  view({ title: '方案甲', breadcrumb: [{ title: '我的方案', to: '/projects' }, { title: '方案甲' }] })
  expect(screen.getByRole('heading', { level: 1, name: '方案甲' })).toBeTruthy()
  expect(screen.getByRole('link', { name: '我的方案' })).toBeTruthy()
})

test('基本信息行：「标签：数值」依次排列', () => {
  view({
    title: '方案甲',
    info: [
      { label: '理论产能', value: '600 箱/h' },
      { label: '总投资', value: '199.46 万元' },
    ],
  })
  const items = [...document.querySelectorAll('.page-header-info > *')].map((e) => e.textContent)
  expect(items).toEqual(['理论产能600 箱/h', '总投资199.46 万元'])
})

test('未测算弱化显示，需重算标签可见', () => {
  view({
    title: '方案甲',
    info: [
      { label: '理论产能', value: '未测算', tone: 'muted' },
      { label: '班产', value: '4,320 箱/班', note: '需重算' },
    ],
  })
  expect(document.querySelector('.page-header-info .muted')!.textContent).toBe('未测算')
  expect(screen.getByText('需重算')).toBeTruthy()
})
