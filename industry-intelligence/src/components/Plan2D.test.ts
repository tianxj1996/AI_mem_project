import { partRect, placeLabels, sceneBounds } from './Plan2D'
import type { OipPart } from '../oip/oipBridge'

const base: OipPart = { id: 'x', name: 'x', type: 'part', packageId: 'oip.roller-conveyor', position: [0, 0, 0], rotationY: 0, params: {} }

test('按位置、尺寸参数与朝向得到俯视矩形', () => {
  const r = partRect({ ...base, position: [2, 0, 3], rotationY: Math.PI / 2, params: { length: 4, width: 1 } })
  expect(r).toEqual({ cx: 2, cz: 3, w: 4, d: 1, deg: -90 })
})

test('没有尺寸参数时用 0.4 m 方块', () => {
  const r = partRect(base)
  expect(r.w).toBe(0.4)
  expect(r.d).toBe(0.4)
})

test('场景边界外扩 1 m，且忽略货物与分组', () => {
  const b = sceneBounds([
    { ...base, position: [0, 0, 0], params: { length: 2, width: 2 } },
    { ...base, id: 'g', type: 'group', position: [100, 0, 100] },
    { ...base, id: 'c', packageId: 'oip.box', position: [-100, 0, 0] },
  ])
  expect(b).toEqual({ minX: -2, minZ: -2, maxX: 2, maxZ: 2 })
})

test('边界外扩距离可配置', () => {
  const b = sceneBounds([{ ...base, params: { length: 2, width: 2 } }], 3)
  expect(b).toEqual({ minX: -4, minZ: -4, maxX: 4, maxZ: 4 })
})

test('重叠的标签依次上移，互不重叠', () => {
  const placed = placeLabels([
    { id: 'a', x: 0, y: 0, w: 2, h: 0.5 },
    { id: 'b', x: 0.5, y: 0.1, w: 2, h: 0.5 },
    { id: 'c', x: 10, y: 0, w: 2, h: 0.5 },
  ])
  const a = placed.find((l) => l.id === 'a')!
  const b = placed.find((l) => l.id === 'b')!
  const c = placed.find((l) => l.id === 'c')!
  expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(0.5)
  expect(c.y).toBe(0)
  expect(b.shifted || a.shifted).toBe(true)
})

test('在平面图上滚轮缩放时阻止页面滚动', async () => {
  const { render } = await import('@testing-library/react')
  const { createElement } = await import('react')
  const { Plan2D } = await import('./Plan2D')
  const { container } = render(createElement(Plan2D, { parts: [{ ...base, params: { length: 2, width: 2 } }], selectedId: null, onSelect: () => {} }))
  const svg = container.querySelector('svg')!
  const ev = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })
  svg.dispatchEvent(ev)
  expect(ev.defaultPrevented).toBe(true)
})

const curve = (rotationY: number): OipPart => ({ ...base, id: 'cv', packageId: 'oip.curved-roller-conveyor', position: [11.25, 0.7, -3.35], rotationY, params: { innerRadius: 1, width: 1.5 } })

test('弯道按 90° 扇区取外接方形（rotationY = 0：从 −Z 扫到 +X）', () => {
  expect(partRect(curve(0))).toEqual({ cx: 12.5, cz: -4.6, w: 2.5, d: 2.5, deg: 0 })
})

test('弯道随 rotationY 旋转（−π/2：扇区在 +X、+Z 象限）', () => {
  expect(partRect(curve(-Math.PI / 2))).toEqual({ cx: 12.5, cz: -2.1, w: 2.5, d: 2.5, deg: 90 })
})

async function renderPlan(props: Partial<Parameters<typeof import('./Plan2D').Plan2D>[0]> & { parts: OipPart[] }) {
  const { render, cleanup } = await import('@testing-library/react')
  const { createElement } = await import('react')
  const { Plan2D } = await import('./Plan2D')
  // 动态导入时 RTL 不会自动注册 afterEach 清理：先清掉之前测试留下的渲染
  cleanup()
  return render(createElement(Plan2D, { selectedId: null, onSelect: () => {}, ...props }))
}
const titles = (c: HTMLElement) => [...c.querySelectorAll('title')].map((t) => t.textContent ?? '')

test('弯道画成扇形路径', async () => {
  const { container } = await renderPlan({ parts: [curve(0)] })
  expect(container.querySelector('[data-curve]')).not.toBeNull()
})

test('占地 ≥ 0.2 m² 的形状画出，小形状不画', async () => {
  const { container } = await renderPlan({
    parts: [
      { ...base, id: 's1', packageId: 'oip.shape', name: '机器人钢筋混凝土基础', params: { length: 1.25, width: 1.25 } },
      { ...base, id: 's2', packageId: 'oip.shape', name: '3D 结构光视觉相机', position: [3, 0, 3], params: { length: 0.145, width: 0.105 } },
    ],
  })
  expect(titles(container)).toContain('机器人钢筋混凝土基础')
  expect(titles(container)).not.toContain('3D 结构光视觉相机')
})

test('发箱器、移除器默认不画，作为关键设备时画出', async () => {
  const d: OipPart = { ...base, id: 'd', packageId: 'oip.despawner', name: '叉车取走', params: { length: 1, width: 1.7 } }
  const { container, unmount } = await renderPlan({ parts: [d] })
  expect(titles(container).some((t) => t.includes('叉车取走'))).toBe(false)
  unmount()
  const keyed = await renderPlan({ parts: [d], keyDeviceIds: ['d'] })
  expect(titles(keyed.container).some((t) => t.includes('叉车取走'))).toBe(true)
})

test('关键设备不在门户设备表中时，标签用零件自身名称', async () => {
  const { getByText } = await renderPlan({ parts: [{ ...base, id: 'k', packageId: 'oip.six-axis-robot', name: '埃斯顿四轴码垛机器人' }], keyDeviceIds: ['k'] })
  expect(getByText('埃斯顿四轴码垛机器人')).toBeTruthy()
})

test('传入 flows 时画案例箭头，不画默认的来料/入库', async () => {
  const parts = [{ ...base, params: { length: 2, width: 2 } }]
  const custom = await renderPlan({ parts, flows: [{ from: [0, 0], to: [3, 0], text: '出垛' }] })
  expect(custom.queryByText('出垛')).not.toBeNull()
  expect(custom.queryByText('入库')).toBeNull()
  custom.unmount()
  const dflt = await renderPlan({ parts })
  expect(dflt.queryByText('来料')).not.toBeNull()
  expect(dflt.queryByText('入库')).not.toBeNull()
})
