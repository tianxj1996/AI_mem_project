import { createApi, SAMPLE_INPUT } from './api'
import { DEFAULT_QUOTE_PARAMS } from '../data/demoQuote'
import { OIP_DEMO_TAKT } from '../domain/throughput'
import { memoryKV } from './storage'

const fresh = () => createApi(memoryKV(), 0)

test('账号或密码错误时拒绝登录', async () => {
  await expect(fresh().login('admin', 'wrong')).rejects.toThrow('账号或密码错误')
})

test('预置账号登录后有会话，退出后清除', async () => {
  const api = fresh()
  await api.login('admin', 'admin123')
  expect(api.session()?.username).toBe('admin')
  await api.logout()
  expect(api.session()).toBeNull()
})

test('首次读取写入一个种子方案', async () => {
  const list = await fresh().listProjects()
  expect(list).toHaveLength(1)
  expect(list[0]!.calcs.length).toBeGreaterThan(0)
})

test('创建方案生成 v1，节拍取 OIP Demo 默认值', async () => {
  const api = fresh()
  const p = await api.createProject(SAMPLE_INPUT)
  expect(p.versions).toHaveLength(1)
  expect(p.versions[0]!.version).toBe(1)
  expect(p.calcs).toHaveLength(0)
  expect(await api.getProject(p.id)).not.toBeNull()
  expect((await api.listProjects()).map((x) => x.id)).toContain(p.id)
})

test('保存节拍追加一条测算记录', async () => {
  const api = fresh()
  const p = await api.createProject(SAMPLE_INPUT)
  const saved = await api.saveTakt(p.id, p.takt)
  expect(saved.calcs).toHaveLength(1)
  expect(saved.calcs[0]!.result.casesPerHour).toBe(600)
  expect(saved.calcs[0]!.designVersion).toBe(1)
})

test('重新生成追加方案版本', async () => {
  const api = fresh()
  const p = await api.createProject(SAMPLE_INPUT)
  const again = await api.regenerate(p.id, { ...SAMPLE_INPUT, area: 900 })
  expect(again.versions).toHaveLength(2)
  expect(again.versions[1]!.input.area).toBe(900)
})

test('重置数据回到只有种子方案', async () => {
  const api = fresh()
  await api.createProject(SAMPLE_INPUT)
  api.resetDemoData()
  expect(await api.listProjects()).toHaveLength(1)
})

describe('报价测算', () => {
  test('createProject starts with default quote params and no quotes', async () => {
    const p = await fresh().createProject(SAMPLE_INPUT)
    expect(p.quoteParams).toEqual(DEFAULT_QUOTE_PARAMS)
    expect(p.quotes).toEqual([])
  })

  test('saveQuote appends a record and stores params', async () => {
    const api = fresh()
    const p0 = await api.createProject(SAMPLE_INPUT)
    const p1 = await api.saveTakt(p0.id, OIP_DEMO_TAKT)
    const p = await api.saveQuote(p0.id, { ...DEFAULT_QUOTE_PARAMS, laborCostPerYear: 90000 })
    expect(p.quotes).toHaveLength(1)
    const q = p.quotes[0]!
    expect(q.calcId).toBe(p1.calcs.at(-1)!.id)
    expect(q.replaced).toBe(10)
    expect(q.designVersion).toBe(1)
    expect(Math.round(q.summary.totalInvestment!)).toBe(1994580)
    expect(q.params.laborCostPerYear).toBe(90000)
    expect(p.quoteParams.laborCostPerYear).toBe(90000)
    expect((await api.getProject(p0.id))!.quotes).toHaveLength(1)
  })

  test('legacy project without quote fields opens with defaults', async () => {
    const kv = memoryKV()
    const api = createApi(kv, 0)
    const created = await api.createProject(SAMPLE_INPUT)
    const legacy = JSON.parse(kv.get('ii.projects')!).map((p: Record<string, unknown>) => {
      const { quoteParams: _a, quotes: _b, ...rest } = p
      return rest
    })
    kv.set('ii.projects', JSON.stringify(legacy))
    const p = (await api.getProject(created.id))!
    expect(p.quoteParams).toEqual(DEFAULT_QUOTE_PARAMS)
    expect(p.quotes).toEqual([])
    for (const x of await api.listProjects()) {
      expect(x.quoteParams).toEqual(DEFAULT_QUOTE_PARAMS)
      expect(x.quotes).toEqual([])
    }
  })

  test('seed project has one quote record (static payback ≈ 2.33)', async () => {
    const [seed] = await fresh().listProjects()
    expect(seed!.quotes).toHaveLength(1)
    expect(seed!.quotes[0]!.id).toBe('quote_demo')
    expect(seed!.quotes[0]!.summary.staticPayback!).toBeCloseTo(2.33, 2)
    expect(seed!.quotes[0]!.calcId).toBe('calc_demo')
  })
})

describe('更换型号（saveEquipment）', () => {
  const ROBOT = '010101010001'
  const NOTE = '更换码垛机器人本体：六轴 180 kg 级 → 高速六轴 210 kg 级'
  const seeded = async () => {
    const api = fresh()
    const [seed] = await api.listProjects()
    return { api, seed: seed! }
  }

  test('saveEquipment r210 on seed', async () => {
    const { api, seed } = await seeded()
    const p = await api.saveEquipment(seed.id, { robot: 'r210', gripper: 'gv' })
    expect(p.quoteParams.equipment).toEqual({ robot: 'r210', gripper: 'gv' })
    expect(p.takt.robotCycleS).toBe(16)
    expect(p.calcs).toHaveLength(seed.calcs.length + 1)
    const calc = p.calcs[p.calcs.length - 1]!
    expect(calc.note).toBe(NOTE)
    expect(calc.result.casesPerHour).toBe(692.31)
    expect(p.quotes).toHaveLength(seed.quotes.length + 1)
    const q = p.quotes[p.quotes.length - 1]!
    expect(q.note).toBe(NOTE)
    expect(Math.round(q.summary.totalInvestment!)).toBe(2080784)
    expect(q.replaced).toBe(12)
    expect(await api.getProject(seed.id)).toEqual(p)
  })

  test('manual cycle is kept', async () => {
    const { api, seed } = await seeded()
    const t = await api.saveTakt(seed.id, { ...seed.takt, robotCycleS: 22 })
    const p = await api.saveEquipment(seed.id, { robot: 'r210', gripper: 'gv' })
    expect(p.takt.robotCycleS).toBe(22)
    expect(p.calcs).toHaveLength(t.calcs.length)
    expect(p.quotes).toHaveLength(t.quotes.length + 1)
  })

  test("clears only the swapped item's manual price", async () => {
    const { api, seed } = await seeded()
    await api.saveQuote(seed.id, { ...seed.quoteParams, unitPrices: { [ROBOT]: 400000, '010105030001': 0 } })
    const p = await api.saveEquipment(seed.id, { robot: 'r210', gripper: 'gv' })
    expect(p.quoteParams.unitPrices).toEqual({ '010105030001': 0 })
  })

  test('no usable calc adds no calc record', async () => {
    const api = fresh()
    const created = await api.createProject(SAMPLE_INPUT)
    const p = await api.saveEquipment(created.id, { robot: 'r210', gripper: 'gv' })
    expect(p.takt.robotCycleS).toBe(16)
    expect(p.calcs).toHaveLength(0)
    expect(p.quotes).toHaveLength(1)
    expect(p.quotes[0]!.replaced).toBeNull()
  })

  test('stale calc keeps 需重算', async () => {
    const { api, seed } = await seeded()
    await api.regenerate(seed.id, { ...seed.versions[0]!.input })
    const p = await api.saveEquipment(seed.id, { robot: 'r210', gripper: 'gv' })
    expect(p.takt.robotCycleS).toBe(16)
    expect(p.calcs).toHaveLength(1)
    expect(p.calcs[0]!.designVersion).toBe(1)
  })

  test('restore original', async () => {
    const { api, seed } = await seeded()
    await api.saveEquipment(seed.id, { robot: 'r210', gripper: 'gv' })
    const p = await api.saveEquipment(seed.id, { robot: 'r180', gripper: 'gv' })
    expect(Math.round(p.quotes[p.quotes.length - 1]!.summary.totalInvestment!)).toBe(1994580)
    expect(p.takt.robotCycleS).toBe(20)
    expect(p.quotes[p.quotes.length - 1]!.note).toBe('更换码垛机器人本体：高速六轴 210 kg 级 → 六轴 180 kg 级')
  })

  test('same choice is a no-op', async () => {
    const { api, seed } = await seeded()
    const p = await api.saveEquipment(seed.id, { robot: 'r180', gripper: 'gv' })
    expect(p.calcs).toHaveLength(seed.calcs.length)
    expect(p.quotes).toHaveLength(seed.quotes.length)
  })

  test('both items changed in one save join notes with ；', async () => {
    const { api, seed } = await seeded()
    const p = await api.saveEquipment(seed.id, { robot: 'r210', gripper: 'gc' })
    expect(p.quotes[p.quotes.length - 1]!.note).toBe(`${NOTE}；更换整层抓手：整层真空吸盘 → 整层夹板式`)
    expect(p.takt.robotCycleS).toBe(18)
  })

  test('overloaded new option is rejected, original is always allowed', async () => {
    const { api, seed } = await seeded()
    await api.saveEquipment(seed.id, { robot: 'r180', gripper: 'gc' })
    await expect(api.saveEquipment(seed.id, { robot: 'r130', gripper: 'gc' })).rejects.toThrow('负载不足：需 145 kg，额定 130 kg')
    await api.saveEquipment(seed.id, { robot: 'r210', gripper: 'gv' })
    await api.regenerate(seed.id, { ...seed.versions[0]!.input, caseWeightKg: 30 })
    const p = await api.saveEquipment(seed.id, { robot: 'r180', gripper: 'gv' })
    expect(p.quoteParams.equipment).toEqual({ robot: 'r180', gripper: 'gv' })
  })
})
