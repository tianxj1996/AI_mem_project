import { render } from '@testing-library/react'
import { BulletBar, StatCard } from './StatCard'

test('指标卡：标签、数值、单位、说明都在卡片内', () => {
  render(<StatCard label="项目总投资" value="199.46" unit="万元" sub={['设备费 150.29 万，占 75.3%']} />)
  const card = document.querySelector('.stat-card')!
  expect(card.textContent).toContain('项目总投资')
  expect(card.querySelector('.stat-card-value')!.textContent).toBe('199.46万元')
  expect(card.textContent).toContain('设备费 150.29 万，占 75.3%')
})

test('BulletBar：阈值线位置按 mark / max，值为空时不画数值条', () => {
  const { container, rerender } = render(<BulletBar value={2.54} max={3} mark={1.2} good />)
  expect((container.querySelector('.bullet-mark') as HTMLElement).style.left).toBe('40%')
  expect((container.querySelector('.bullet-value') as HTMLElement).style.width).toBe('84.67%')
  rerender(<BulletBar value={null} max={3} mark={1.2} good={false} />)
  expect(container.querySelector('.bullet-value')).toBeNull()
})
