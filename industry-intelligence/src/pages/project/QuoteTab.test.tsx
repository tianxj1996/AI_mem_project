import { App } from 'antd'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QuoteTab } from './QuoteTab'
import { seedProjects } from '../../data/seed'
import { api, type Project } from '../../services/api'
import { computeThroughput, OIP_DEMO_TAKT } from '../../domain/throughput'
import type { DetailCtx } from './ProjectDetail'

function makeCtx(project: Project, over: Partial<DetailCtx> = {}): DetailCtx {
  return {
    project, setProject: vi.fn(), selectedId: null, setSelectedId: vi.fn(), bridge: null, setBridge: vi.fn(), goTab: vi.fn(), ...over,
  }
}
const view = (ctx: DetailCtx) => (
  <App>
    <QuoteTab ctx={ctx} />
  </App>
)
const text = () => document.body.textContent ?? ''

afterEach(() => vi.restoreAllMocks())

test('shows total investment and paybacks for the seed project', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  expect(text()).toContain('199.46')
  expect(text()).toContain('2.33')
  expect(text()).toContain('2.69')
  expect(text()).toContain('10 人')
  expect(text()).toContain('参考价 · 待询价 · 不含税')
  expect(text()).toContain('待金融组确认')
  expect(text()).not.toContain('演示')
})

test('labor cost 10,000 → 无法回收', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  fireEvent.change(screen.getByLabelText('人均年人工成本'), { target: { value: '10000' } })
  expect(text()).toContain('无法回收')
  expect(text()).not.toContain('NaN')
})

test('override replaced headcount, then restore auto', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  fireEvent.change(screen.getByLabelText('替代人数'), { target: { value: '6' } })
  expect(text()).toContain('已手动设定')
  fireEvent.click(screen.getByText('恢复自动'))
  expect(text()).not.toContain('已手动设定')
  expect(text()).toContain('10 人')
})

test('follows new calc', () => {
  const seed = seedProjects()[0]!
  const { rerender } = render(view(makeCtx(seed)))
  const input = { ...OIP_DEMO_TAKT, robotCycleS: 15 }
  const next: Project = { ...seed, calcs: [...seed.calcs, { id: 'c720', at: '2026-11-21T09:00:00.000Z', designVersion: 1, input, result: computeThroughput(input) }] }
  rerender(view(makeCtx(next)))
  expect(text()).toContain('12 人')
  expect(text()).toContain('1.89')
})

test('saving appends a quote record via api.saveQuote', async () => {
  const seed = seedProjects()[0]!
  const saved: Project = { ...seed, quotes: [...seed.quotes, { ...seed.quotes[0]!, id: 'q2' }] }
  const spy = vi.spyOn(api, 'saveQuote').mockResolvedValue(saved)
  const ctx = makeCtx(seed)
  render(view(ctx))
  fireEvent.change(screen.getByLabelText('人均年人工成本'), { target: { value: '90000' } })
  // 顶栏在有改动时也有「保存测算」，这里点抽屉里的
  fireEvent.click(within(document.querySelector<HTMLElement>('.ant-drawer')!).getByText('保存测算', { selector: 'button span' }))
  await waitFor(() => expect(ctx.setProject).toHaveBeenCalledWith(saved))
  expect(spy).toHaveBeenCalledWith(seed.id, expect.objectContaining({ laborCostPerYear: 90000 }))
})

test('key device rows link to 2D/3D; selected device row is announced', () => {
  const ctx = makeCtx(seedProjects()[0]!, { selectedId: 'pt_206' })
  render(view(ctx))
  expect(text()).toContain('正在查看「空托盘供给机」的报价项')
  // getByRole 在大表格上极慢（jsdom 计算可访问性树），按文字找按钮
  fireEvent.click(screen.getAllByText('3D', { selector: 'button span' })[0]!)
  expect(ctx.goTab).toHaveBeenCalledWith('3d', 'pt_160')
})

describe('review fixes', () => {
  test('clearing 替代人数 leaves the box empty (auto shown as placeholder), typing then sets a clean override', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    const input = screen.getByLabelText('替代人数') as HTMLInputElement
    fireEvent.change(input, { target: { value: '1' } })
    fireEvent.change(input, { target: { value: '' } })
    expect(input.value).toBe('')
    expect(input.placeholder).toContain('10')
    fireEvent.change(input, { target: { value: '6' } })
    expect(input.value).toBe('6')
    expect(text()).toContain('已手动设定')
  })

  test('clearing 班制 leaves the box empty with the auto value as placeholder', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    const input = screen.getByLabelText('班制') as HTMLInputElement
    fireEvent.change(input, { target: { value: '3' } })
    fireEvent.change(input, { target: { value: '' } })
    expect(input.value).toBe('')
    expect(input.placeholder).toContain('2')
  })

  test('人工单产 0 → points at the parameter, not at the takt tab, and warns on the field', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    const input = screen.getByLabelText('人工单产')
    fireEvent.change(input, { target: { value: '0' } })
    expect(text()).not.toContain('先在『节拍与产出』完成计算')
    expect(text()).toContain('人工单产需大于 0')
    expect(input.closest('.ant-input-number')!.className).toContain('status-warning')
  })

  test('override then 恢复自动 is not reported as a parameter change', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    fireEvent.change(screen.getByLabelText('替代人数'), { target: { value: '6' } })
    expect(text()).toContain('参数已修改')
    fireEvent.click(screen.getByText('恢复自动'))
    expect(text()).not.toContain('参数已修改')
  })

  test('negative cash flow chart renders without duplicate-key warnings', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(view(makeCtx(seedProjects()[0]!)))
    fireEvent.change(screen.getByLabelText('人均年人工成本'), { target: { value: '10000' } })
    expect(err.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('same key'))).toEqual([])
  })
})

describe('融资与贷款入口', () => {
  test('显示融资需求与推荐方案，点击进入融资与贷款页签', () => {
    const ctx = makeCtx(seedProjects()[0]!)
    render(view(ctx))
    const entry = screen.getByLabelText('融资与贷款')
    expect(entry.textContent).toContain('129.46')
    expect(entry.textContent).toContain('固定资产贷款 + 流动资金贷款 + 政策贴息')
    expect(entry.textContent).toContain('DSCR')
    fireEvent.click(screen.getByText('查看融资与贷款方案', { selector: 'button span' }))
    expect(ctx.goTab).toHaveBeenCalledWith('finance')
  })

  test('经济参数（含未保存的修改）同步给融资页签', () => {
    const setQuoteDraft = vi.fn()
    render(view(makeCtx(seedProjects()[0]!, { setQuoteDraft })))
    fireEvent.change(screen.getByLabelText('人均年人工成本'), { target: { value: '90000' } })
    expect(setQuoteDraft).toHaveBeenLastCalledWith(expect.objectContaining({ laborCostPerYear: 90000 }))
  })

  test('总投资未算出时入口提示先补充参数', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    fireEvent.change(screen.getByLabelText('年电费'), { target: { value: '' } })
    expect(screen.getByLabelText('融资与贷款').textContent).toContain('补充经济参数')
  })
})

describe('驾驶舱与分屏', () => {
  test('默认显示总览：要点解读、收益构成、设备费构成与敏感性', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    for (const t of ['要点解读', '收益从哪来', '设备费构成', '敏感性 · 回收期变化']) expect(text()).toContain(t)
    expect(screen.getByText('要点解读').closest('[hidden]')).toBeNull()
    expect(screen.getByText('设备与工程量清单').closest('[hidden]')).not.toBeNull()
  })

  test('选中了设备时仍先显示总览，提示条可一键打开设备清单', () => {
    render(view(makeCtx(seedProjects()[0]!, { selectedId: 'pt_206' })))
    expect(screen.getByText('设备与工程量清单').closest('[hidden]')).not.toBeNull()
    fireEvent.click(screen.getByText('查看设备清单', { selector: 'button span' }))
    expect(screen.getByText('设备与工程量清单').closest('[hidden]')).toBeNull()
  })
})

const cardTexts = () => [...document.querySelectorAll('.stat-card')].map((c) => c.textContent ?? '')
const img = (pattern: RegExp) => [...document.querySelectorAll('[role="img"][aria-label]')].find((e) => pattern.test(e.getAttribute('aria-label')!))

test('4 张指标卡：总投资、静态回收期、年净收益、IRR 与 NPV，不再有深色驾驶舱', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  const cards = cardTexts()
  expect(cards).toHaveLength(4)
  expect(cards[0]).toContain('199.46')
  expect(cards[1]).toContain('2.33')
  expect(cards[1]).toContain('2.69')
  expect(cards[3]).toContain('NPV')
  expect(document.querySelector('.ck')).toBeNull()
  expect(document.querySelector('.band-extend')).toBeNull()
})

test('无法回收时指标卡不出现 NaN；经济参数不全时累计现金流图显示空状态', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  fireEvent.change(screen.getByLabelText('人均年人工成本'), { target: { value: '10000' } })
  expect(cardTexts()[1]).toContain('无法回收')
  expect(text()).not.toContain('NaN')
  fireEvent.change(screen.getByLabelText('年电费'), { target: { value: '' } })
  expect(text()).toContain('补充经济参数后显示')
  expect(img(/累计净现金流/)).toBeUndefined()
})

test('总览图表带关键数字的读屏说明', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  expect(img(/累计净现金流.*回本 2\.33 年/)).toBeTruthy()
  expect(img(/投资构成.*199\.46/)).toBeTruthy()
})

test('经济参数不全时敏感性图显示空状态，不画全为 0 的空白图', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  fireEvent.change(screen.getByLabelText('年电费'), { target: { value: '' } })
  expect(img(/敏感性分析/)).toBeUndefined()
  expect(text()).toContain('补充经济参数后显示敏感性分析')
})

test('参数齐全但无法回收时，敏感性区域说明原因而不是提示补充参数', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  fireEvent.change(screen.getByLabelText('人均年人工成本'), { target: { value: '10000' } })
  expect(text()).not.toContain('补充经济参数后显示敏感性分析')
  expect(img(/敏感性分析：.*无法回收/) ?? text().includes('回收期敏感性不适用')).toBeTruthy()
})

test('控制台风格：投资页不再有渐变、发光阴影等装饰', () => {
  render(view(makeCtx(seedProjects()[0]!)))
  const decorated = [...document.querySelectorAll<HTMLElement>('[style]')].filter((e) => /gradient|shadow/.test(e.getAttribute('style') ?? ''))
  expect(decorated.map((e) => e.getAttribute('style'))).toEqual([])
})

describe('设备单价调整', () => {
  const ROBOT = '010101010001'
  const GRIPPER = '010101020001'
  const price = () => screen.getByLabelText('码垛机器人本体 单价')

  test('editing a unit price updates total, marks adjusted; restore brings it back', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    fireEvent.change(price(), { target: { value: '400000' } })
    expect(cardTexts()[0]).toContain('208.65')
    expect(text()).toContain('已调整')
    expect(text()).toContain('参数已修改，尚未保存')
    fireEvent.click(screen.getByLabelText('恢复参考价'))
    expect(cardTexts()[0]).toContain('199.46')
    expect(text()).not.toContain('已调整')
    expect(text()).not.toContain('参数已修改，尚未保存')
  })

  test('clearing the input restores the reference price', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    fireEvent.change(price(), { target: { value: '400000' } })
    fireEvent.change(price(), { target: { value: '' } })
    fireEvent.blur(price())
    expect(cardTexts()[0]).toContain('199.46')
    expect(text()).not.toContain('已调整')
  })

  test('negative price is ignored on blur, not clamped to 0', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    fireEvent.change(price(), { target: { value: '-5000' } })
    fireEvent.blur(price())
    expect(cardTexts()[0]).toContain('199.46')
    expect(text()).not.toContain('已调整')
    expect(text()).not.toContain('参数已修改，尚未保存')
    expect((price() as HTMLInputElement).value).toBe('320,000')
  })

  test('toolbar save sends unitPrices', async () => {
    const seed = seedProjects()[0]!
    const spy = vi.spyOn(api, 'saveQuote').mockResolvedValue(seed)
    const ctx = makeCtx(seed)
    render(view(ctx))
    expect(document.querySelector('.quote-toolbar button')?.textContent).not.toMatch(/保\s*存/)
    fireEvent.change(price(), { target: { value: '400000' } })
    const btn = [...document.querySelectorAll<HTMLButtonElement>('.quote-toolbar button')].find((b) => /保存测算/.test(b.textContent ?? ''))!
    fireEvent.click(btn)
    await waitFor(() => expect(spy).toHaveBeenCalledWith(seed.id, expect.objectContaining({ unitPrices: { [ROBOT]: 400000 } })))
  })

  test('reset all appears only when adjusted', () => {
    render(view(makeCtx(seedProjects()[0]!)))
    expect(screen.queryByText('全部恢复参考价')).toBeNull()
    fireEvent.change(price(), { target: { value: '400000' } })
    fireEvent.change(screen.getByLabelText('整层真空吸盘抓手 单价'), { target: { value: '70000' } })
    fireEvent.click(screen.getByText('全部恢复参考价'))
    expect(cardTexts()[0]).toContain('199.46')
    expect(screen.queryByText('全部恢复参考价')).toBeNull()
  })

  test('saved prices in different key order are not dirty', () => {
    const seed = seedProjects()[0]!
    const project: Project = { ...seed, quoteParams: { ...seed.quoteParams, unitPrices: { [GRIPPER]: 70000, [ROBOT]: 400000 } } }
    render(view(makeCtx(project)))
    expect(text()).toContain('已调整')
    expect(text()).not.toContain('参数已修改，尚未保存')
  })

  test('ctx.quoteView controls the sub view', () => {
    render(view(makeCtx(seedProjects()[0]!, { quoteView: 'items', setQuoteView: vi.fn() })))
    expect(screen.getByText('设备与工程量清单').closest('[hidden]')).toBeNull()
  })
})

describe('更换型号后的投资与报价', () => {
  const ROBOT = '010101010001'
  const withEquipment = (equipment: { robot?: string; gripper?: string }, extra: Partial<Project['quoteParams']> = {}): Project => {
    const seed = seedProjects()[0]!
    return { ...seed, quoteParams: { ...seed.quoteParams, ...extra, equipment } }
  }
  const price = () => screen.getByLabelText('码垛机器人本体 单价') as HTMLInputElement

  test('swapped model shows in items and totals', () => {
    render(view(makeCtx(withEquipment({ robot: 'r210' }), { quoteView: 'items' })))
    expect(text()).toContain('208.08')
    expect(text()).toContain('395,000')
    expect(text()).toContain('型号在设计方案中更换')
  })

  test('typing the model price is not an adjustment', () => {
    render(view(makeCtx(withEquipment({ robot: 'r210' }), { quoteView: 'items' })))
    fireEvent.change(price(), { target: { value: '400000' } })
    expect(text()).toContain('已调整')
    fireEvent.change(price(), { target: { value: '395000' } })
    expect(text()).not.toContain('已调整')
    expect(text()).not.toContain('参数已修改，尚未保存')
  })

  test('restored original is not dirty against old data', () => {
    const seed = seedProjects()[0]!
    const { rerender } = render(view(makeCtx(seed)))
    rerender(view(makeCtx(withEquipment({ robot: 'r180', gripper: 'gv' }))))
    expect(text()).not.toContain('参数已修改，尚未保存')
  })

  test('swap keeps other draft edits and drops the swapped item override', () => {
    const seed = seedProjects()[0]!
    const { rerender } = render(view(makeCtx(seed, { quoteView: 'items' })))
    fireEvent.change(price(), { target: { value: '400000' } })
    rerender(view(makeCtx(seed, { quoteView: 'overview' })))
    fireEvent.change(screen.getByLabelText('人均年人工成本'), { target: { value: '120000' } })
    rerender(view(makeCtx(withEquipment({ robot: 'r210', gripper: 'gv' }), { quoteView: 'overview' })))
    expect((screen.getByLabelText('人均年人工成本') as HTMLInputElement).value).toBe('120000')
    rerender(view(makeCtx(withEquipment({ robot: 'r210', gripper: 'gv' }), { quoteView: 'items' })))
    expect(price().value).toBe('395,000')
    const row = price().closest('tr')!
    expect(row.textContent).not.toContain('已调整')
    expect(text()).toContain('参数已修改，尚未保存')
    void ROBOT
  })
})
