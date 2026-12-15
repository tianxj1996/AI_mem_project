import { App } from 'antd'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DesignTab } from './DesignTab'
import { seedProjects } from '../../data/seed'
import { api, type Project } from '../../services/api'
import type { DetailCtx } from './ProjectDetail'

function makeCtx(project: Project, over: Partial<DetailCtx> = {}): DetailCtx {
  return { project, setProject: vi.fn(), selectedId: null, setSelectedId: vi.fn(), bridge: null, setBridge: vi.fn(), goTab: vi.fn(), ...over }
}
const view = (ctx: DetailCtx) => (
  <App>
    <DesignTab ctx={ctx} />
  </App>
)
const text = () => document.body.textContent ?? ''

test('设备清单列出 34 项，显示数量、参考单价与参考价合计，没有「模型」列', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  expect(text()).toContain('参考价合计')
  expect(text()).toContain('1,669,930')
  expect(text()).toContain('出站缓存辊道')
  expect(text()).toContain('320,000')
  expect(text()).toContain('4.2 m')
  const heads = [...document.querySelectorAll('th')].map((th) => th.textContent)
  expect(heads).not.toContain('模型')
  expect(heads).toContain('参考单价（元）')
  expect(document.querySelectorAll('input').length).toBe(0)
})

test('鼠标移到名称上浮出模型', async () => {
  render(view(makeCtx(seedProjects()[0]!)))
  fireEvent.mouseEnter(screen.getByText('出站缓存辊道'))
  expect(await screen.findByText('模型：oip.roller-conveyor')).toBeTruthy()
})

test('投资与报价里调整过的项标「已调整」（跟随未保存的草稿）', () => {
  const seed = seedProjects()[0]!
  render(view(makeCtx(seed, { quoteDraft: { ...seed.quoteParams, unitPrices: { '010101010001': 400000 } } })))
  expect(text()).toContain('已调整')
  expect(text()).toContain('320,000')
})

test('「去调整单价」打开投资与报价的设备清单', () => {
  const ctx = makeCtx(seedProjects()[0]!, { setQuoteView: vi.fn() })
  render(view(ctx))
  fireEvent.click(screen.getByText('去调整单价', { selector: 'button span' }))
  expect(ctx.setQuoteView).toHaveBeenCalledWith('items')
  expect(ctx.goTab).toHaveBeenCalledWith('quote')
})

test('点击关键设备行跳到 2D；非关键设备行不跳', () => {
  const ctx = makeCtx(seedProjects()[0]!)
  render(view(ctx))
  fireEvent.click(screen.getByText('出站缓存辊道'))
  expect(ctx.goTab).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('缠膜机'))
  expect(ctx.goTab).toHaveBeenCalledWith('2d', 'pt_208')
})

const withEquipment = (equipment: { robot?: string; gripper?: string }, caseWeightKg?: number): Project => {
  const seed = seedProjects()[0]!
  const versions = caseWeightKg === undefined ? seed.versions : seed.versions.map((v) => ({ ...v, input: { ...v.input, caseWeightKg } }))
  return { ...seed, versions, quoteParams: { ...seed.quoteParams, equipment } }
}
// 整页 getByRole 在 34 行的大表上很慢：按 aria-label 查，弹窗内的查询限定在弹窗里
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
const openSwap = (name: string) => {
  fireEvent.click(screen.getByLabelText(name))
  return within(dialog())
}

afterEach(() => vi.restoreAllMocks())

test('swappable rows show 原配 and a 更换 button', () => {
  const ctx = makeCtx(seedProjects()[0]!)
  render(view(ctx))
  const swapButtons = [...document.querySelectorAll('button[aria-label^="更换"]')].map((b) => b.getAttribute('aria-label'))
  expect(swapButtons).toEqual(['更换码垛机器人本体', '更换整层真空吸盘抓手'])
  expect(screen.getAllByText('原配')).toHaveLength(2)
  // 「更换」不触发整行跳到 2D
  fireEvent.click(screen.getByLabelText('更换码垛机器人本体'))
  expect(ctx.goTab).not.toHaveBeenCalled()
})

test('swapped project shows 已更换 and the model price', () => {
  render(view(makeCtx(withEquipment({ robot: 'r210' }))))
  expect(text()).toContain('已更换')
  expect(text()).toContain('六轴，210 kg 级，高速型')
  expect(text()).toContain('395,000')
  expect(text()).toContain('1,744,930')
})

test('modal previews and saves', async () => {
  const seed = seedProjects()[0]!
  const saved = withEquipment({ robot: 'r210', gripper: 'gv' })
  const spy = vi.spyOn(api, 'saveEquipment').mockResolvedValue(saved)
  const ctx = makeCtx(seed)
  render(view(ctx))
  const dlg = openSwap('更换码垛机器人本体')
  fireEvent.click(dlg.getByRole('radio', { name: /高速六轴 210 kg 级/ }))
  const t = dialog().textContent ?? ''
  for (const s of ['199.46', '208.08', '600', '692', '2.33', '1.98']) expect(t).toContain(s)
  fireEvent.click(dlg.getByRole('button', { name: '确认更换' }))
  await waitFor(() => expect(ctx.setProject).toHaveBeenCalledWith(saved))
  expect(spy).toHaveBeenCalledWith(seed.id, { robot: 'r210', gripper: 'gv' })
})

test('overloaded option is disabled with a reason', () => {
  render(view(makeCtx(withEquipment({ gripper: 'gc' }))))
  const dlg = openSwap('更换码垛机器人本体')
  expect((dlg.getByRole('radio', { name: /经济型六轴 130 kg 级/ }) as HTMLInputElement).disabled).toBe(true)
  expect(dialog().textContent).toContain('负载不足：需 145 kg，额定 130 kg')
})

test('original stays selectable when overloaded', () => {
  render(view(makeCtx(withEquipment({ robot: 'r210' }, 30))))
  expect(text()).toContain('负载不足')
  const dlg = openSwap('更换码垛机器人本体')
  expect((dlg.getByRole('radio', { name: /六轴 180 kg 级/ }) as HTMLInputElement).disabled).toBe(false)
  expect((dlg.getByRole('radio', { name: /经济型六轴 130 kg 级/ }) as HTMLInputElement).disabled).toBe(true)
})
