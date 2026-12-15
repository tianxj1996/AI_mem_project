import { ROUTE_CASES, toOipParts } from './routeCases'
import { sceneBounds } from '../components/Plan2D'

test('toOipParts 只保留基本类型参数，皮带机长度取 segments 之和', () => {
  const [p] = toOipParts({
    version: 4,
    parts: [{ id: 'b', type: 'part', packageId: 'oip.belt-conveyor', position: [1, 0, 2], params: { segments: [[2, 0], [1.5, 0]], width: 0.75, waypoints: [[1]], runTag: 'FeedRun' } }],
  })
  expect(p).toEqual({ id: 'b', name: '', type: 'part', packageId: 'oip.belt-conveyor', parentId: undefined, position: [1, 0, 2], rotationY: 0, params: { length: 3.5, width: 0.75, runTag: 'FeedRun' } })
})

test('已有 length 的输送机不被 segments 覆盖', () => {
  const [p] = toOipParts({ version: 4, parts: [{ id: 'r', type: 'part', packageId: 'oip.belt-conveyor', position: [0, 0, 0], params: { length: 6, segments: [[2, 0]] } }] })
  expect(p!.params.length).toBe(6)
})

test('三个路线案例都有场景、程序与关键设备', () => {
  expect(Object.keys(ROUTE_CASES)).toEqual(['food-cell-a', 'food-cell-b', 'food-cell-c'])
  for (const r of Object.values(ROUTE_CASES)) {
    expect(r.oip.program).toContain('VAR_INPUT')
    expect(r.oip.scene).toBe(r.file.scene)
    for (const id of r.keyDeviceIds) expect(r.parts.some((p) => p.id === id), `${r.id}:${id}`).toBe(true)
    expect(r.flows.map((f) => f.text)).toEqual(['来料', '出垛'])
    expect(r.areaM2 % 10).toBe(0)
    expect(r.areaM2).toBeGreaterThan(100)
  }
})

test('标注不参与面积计算', () => {
  const parts = ROUTE_CASES['food-cell-a']!.parts
  const far = { ...parts.find((p) => p.type === 'annotation')!, id: 'far', position: [500, 0, 500] as [number, number, number] }
  expect(sceneBounds([...parts, far], 1)).toEqual(sceneBounds(parts, 1))
})

test('没有实测数据时 measured 为 null', () => {
  for (const r of Object.values(ROUTE_CASES)) expect(r.measured === null || r.measured.casesPerHour > 0).toBe(true)
})
