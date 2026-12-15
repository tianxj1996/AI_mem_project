import { App } from 'antd'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { FinanceTab } from './FinanceTab'
import { seedProjects } from '../../data/seed'
import { DEFAULT_QUOTE_PARAMS } from '../../data/demoQuote'
import type { DetailCtx } from './ProjectDetail'

function makeCtx(over: Partial<DetailCtx> = {}): DetailCtx {
  return { project: seedProjects()[0]!, setProject: vi.fn(), selectedId: null, setSelectedId: vi.fn(), bridge: null, setBridge: vi.fn(), goTab: vi.fn(), ...over }
}
const view = (ctx: DetailCtx = makeCtx()) =>
  render(
    <App>
      <FinanceTab ctx={ctx} />
    </App>,
  )
const text = () => document.body.textContent ?? ''
const section = (label: string) => screen.getByLabelText(label).textContent ?? ''
const combo = (name: string) => screen.getByRole('radio', { name })
const goStep = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }))
const MAIN = '固定资产贷款 + 流动资金贷款 + 政策贴息'
const LEASE = '设备融资租赁 + 固定资产贷款 + 流动资金贷款'

test('① 融资需求测算：总投资 − 自筹 − 残值 − 补贴 = 资金缺口，拟融资 129.46 万，按节点分批提款', () => {
  view()
  const t = section('① 融资需求测算')
  for (const v of ['199.46', '60.00', '10.00', '129.46', '铺底流动资金', '设备预付', '30%']) expect(t).toContain(v)
  expect(text()).toContain('不代表获贷概率')
  expect(text()).toContain('日日送物流有限公司')
  expect(text()).not.toContain('演示')
})

test('② 金融产品匹配：五类产品与主体准入红线，应收账款质押不适用', () => {
  view()
  const t = section('② 金融产品匹配')
  for (const n of ['固定资产贷款（技改专项）', '设备融资租赁 / 按揭', '中期流动资金贷款', '应收账款质押 / 供应链融资', '政策性贴息贷款']) expect(t).toContain(n)
  expect(t).toContain('不适用')
  expect(t).toContain('资产负债率')
  expect(t).toContain('52%')
})

test('③ 推荐固贷 + 流贷 + 贴息组合，基础参数按方案文档列出', () => {
  view()
  goStep(/方案设计/)
  expect(within(combo(MAIN)).getByText('推荐')).toBeTruthy()
  const t = section('③ 融资方案基础参数')
  for (const v of ['3.1%', '按季', '30% / 40% / 30%', '不超过项目总投资的 70%']) expect(t).toContain(v)
})

test('点击另一组合切换方案参数', () => {
  view()
  goStep(/方案设计/)
  fireEvent.click(combo(LEASE))
  expect(combo(LEASE).getAttribute('aria-checked')).toBe('true')
  expect(screen.getByRole('heading', { level: 3 }).textContent).toBe(LEASE)
})

test('④ 经济性测算：DSCR 主口径取最高年度，平均口径并列，≥ 1.2 成立', () => {
  view()
  const t = section('④ 融资经济性测算')
  for (const v of ['DSCR', '2.54', '3.05', '≥ 1.2', '融资后回收期']) expect(t).toContain(v)
})

test('⑤ 审批材料基础数据包：13 项核心财务数据、项目类材料与授信风险参数', () => {
  view()
  const t = section('⑤ 审批材料基础数据包')
  for (const v of ['经营性现金流量净额', '所有者权益', '平台可生成', '残值与补贴口径文件', '待金融机构模型接入']) expect(t).toContain(v)
})

test('总负债调到 6,000 万：资产负债率 75% 超红线，组合不成立', () => {
  view()
  fireEvent.change(screen.getByLabelText('总负债'), { target: { value: '6000' } })
  goStep(/方案设计/)
  expect(within(combo(MAIN)).getByText('不成立')).toBeTruthy()
  expect(text()).toContain('暂无成立的融资方案')
})

test('未纳入支持范围：固贷不叠加贴息，按 3.6% 测算', () => {
  view()
  fireEvent.click(screen.getByRole('button', { name: /企业条件/ }))
  fireEvent.click(within(screen.getByRole('radiogroup', { name: '纳入设备更新 / 技改支持范围', hidden: true })).getByText('否'))
  expect(section('③ 融资方案基础参数')).toContain('3.6%')
})

test('总投资未算出时提示先完成报价测算', () => {
  const goTab = vi.fn()
  view(makeCtx({ goTab, quoteDraft: { ...DEFAULT_QUOTE_PARAMS, maintRate: undefined } }))
  expect(text()).toContain('先完成投资与报价测算')
  fireEvent.click(screen.getByRole('button', { name: /去投资与报价/ }))
  expect(goTab).toHaveBeenCalledWith('quote')
})

test('步骤导航：一次只显示一步，「下一步」进入产品匹配', () => {
  view()
  expect(screen.getByLabelText('① 融资需求测算').closest('[hidden]')).toBeNull()
  expect(screen.getByLabelText('② 金融产品匹配').closest('[hidden]')).not.toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /下一步：产品匹配/ }))
  expect(screen.getByLabelText('② 金融产品匹配').closest('[hidden]')).toBeNull()
  expect(screen.getByLabelText('① 融资需求测算').closest('[hidden]')).not.toBeNull()
})

const cardTexts = () => [...document.querySelectorAll('.stat-card')].map((c) => c.textContent ?? '')
const img = (pattern: RegExp) => [...document.querySelectorAll('[role="img"][aria-label]')].find((e) => pattern.test(e.getAttribute('aria-label')!))

test('4 张指标卡：拟融资 129.46 万（上限 70%）、综合年化 3.11%、DSCR 2.54 达标、融资后回收期；不再有深色驾驶舱', () => {
  view()
  const cards = cardTexts()
  expect(cards).toHaveLength(4)
  expect(cards[0]).toContain('129.46')
  expect(cards[0]).toContain('70%')
  expect(cards[1]).toContain('3.11')
  expect(cards[2]).toContain('2.54')
  expect(cards[2]).toContain('达标')
  expect(cards[3]).toContain('融资后回收期')
  expect(text()).toContain('不代表获贷概率')
  expect(document.querySelector('.ck')).toBeNull()
  expect(document.querySelector('.band-extend')).toBeNull()
})

test('组合不成立时 DSCR 卡不显示达标', () => {
  view()
  fireEvent.change(screen.getByLabelText('总负债'), { target: { value: '6000' } })
  expect(cardTexts()[2]).not.toContain('达标')
  expect(cardTexts()[2]).toContain('不成立')
})

test('准入红线表：资产负债率 52% 达标；净利润转负时为待确认并保留豁免说明，不写成已豁免', () => {
  view()
  expect(section('② 金融产品匹配')).toContain('达标')
  fireEvent.change(screen.getByLabelText('净利润'), { target: { value: '-50' } })
  const t = section('② 金融产品匹配')
  expect(t).toContain('待确认')
  expect(t).toContain('需金融机构认定')
  expect(t).toContain('机构判断')
  expect(t).not.toContain('已豁免')
})

test('资金缺口瀑布、年度还本付息与 DSCR 图带读屏说明', () => {
  view()
  expect(img(/资金缺口.*129\.46/)).toBeTruthy()
  expect(img(/年度还本付息/)).toBeTruthy()
  expect(img(/DSCR.*1\.2/)).toBeTruthy()
})

test('项目无法回收时，融资后回收期卡写明「无法回收」', () => {
  view(makeCtx({ quoteDraft: { ...DEFAULT_QUOTE_PARAMS, laborCostPerYear: 10000 } }))
  expect([...document.querySelectorAll('.stat-card')][3]!.textContent).toContain('无法回收')
})

test('③ 方案设计：资金来源结构分段条（自筹、补贴与各笔融资）', () => {
  view()
  goStep(/方案设计/)
  const sec = screen.getByLabelText('③ 融资方案基础参数')
  expect(sec.textContent).toContain('资金来源结构')
  const bar = sec.querySelector('.seg-bar')!
  expect(bar.getAttribute('aria-label')).toMatch(/企业自筹.*政策补贴.*固定资产贷款.*流动资金贷款/)
})

test('控制台风格：融资页各步骤不再有渐变、发光阴影、斜纹等装饰', () => {
  view()
  const decorated = [...document.querySelectorAll<HTMLElement>('[style]')].filter((e) => /gradient|shadow/.test(e.getAttribute('style') ?? ''))
  expect(decorated.map((e) => e.getAttribute('style'))).toEqual([])
})

test('⑤ 审批材料：全链条进度停在「授信审批与放款」，前四步已完成', () => {
  view()
  goStep(/审批材料/)
  const steps = [...screen.getByLabelText('⑤ 审批材料基础数据包').querySelectorAll('.ant-steps-item')]
  expect(steps).toHaveLength(5)
  const status = steps.map((s) => (s.className.match(/ant-steps-item-(finish|process|wait)/)?.[1] ?? '?'))
  expect(status).toEqual(['finish', 'finish', 'finish', 'finish', 'process'])
  expect(steps[4]!.textContent).toContain('授信审批与放款')
})
