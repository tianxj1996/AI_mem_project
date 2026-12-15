import { App } from 'antd'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Home } from './Home'

test('首页典型案例多于一行时，行与行之间留出间距', () => {
  render(
    <App>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </App>,
  )
  const row = screen.getByText('箱装成品码垛单元 · 路线 C').closest('.ant-row') as HTMLElement
  expect(row.style.rowGap).toBe('24px')
})

test('首页：五步含投资与融资，平台能力不再标「规划中」', () => {
  render(
    <App>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </App>,
  )
  const t = document.body.textContent ?? ''
  expect(t).toContain('五步完成')
  expect(t).toContain('融资与贷款方案')
  expect(t).toContain('平台能力')
  expect(t).not.toContain('规划中')
  expect(t).not.toContain('后续能力')
})

test('五步流程文案：投资测算、融资方案，不再出现「驾驶舱」', () => {
  render(
    <App>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </App>,
  )
  const t = document.body.textContent ?? ''
  expect(t).toContain('投资测算')
  expect(t).toContain('融资方案')
  expect(t).not.toContain('驾驶舱')
})
