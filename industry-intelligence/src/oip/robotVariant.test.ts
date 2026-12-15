import { applyEquipment3D, buildRobotVariantScene, srgbToLinear } from './robotVariant'
import { resolveEquipment } from '../data/equipmentOptions'
import type { OipBridge } from './oipBridge'

const fixture = () => ({
  version: 4,
  packages: [
    {
      id: 'oip.six-axis-robot',
      materials: [
        { id: 'sixaxis', albedo: 'albedo', orm: 'orm' },
        { id: 'eoatPaint', color: [0.639, 0.116, 0.0066], metalness: 0, roughness: 0.55 },
      ],
      geometry: {
        kind: 'rig',
        links: [
          { name: 'base', shape: { kind: 'mesh', asset: 'glb', node: 'Base', material: 'sixaxis' } },
          { name: 'tool', shape: { kind: 'frame' } },
          { name: 'linkage1', shape: { kind: 'mesh', asset: 'glb', node: 'L1', material: 'sixaxis' } },
        ],
      },
    },
    { id: 'oip.shape', materials: [] },
  ],
  parts: [
    { id: 'pt_160', type: 'part', packageId: 'oip.six-axis-robot', params: { tool: 'vacuum', speed: 120, scale: 1.7 } },
    { id: 'pt_161', type: 'part', packageId: 'oip.shape', params: { color: '#3f4650' } },
  ],
})
type Fixture = ReturnType<typeof fixture>
const pkgOf = (s: unknown, id: string) => (s as Fixture).packages.find((p) => p.id === id)!
const partOf = (s: unknown, id: string) => (s as Fixture).parts.find((p) => p.id === id)!

test('srgbToLinear', () => {
  expect(srgbToLinear('#ffffff')).toEqual([1, 1, 1])
  expect(srgbToLinear('#000000')).toEqual([0, 0, 0])
  const [r, g, b] = srgbToLinear('#1f6feb')
  expect(r).toBeCloseTo(0.0137, 3)
  expect(g).toBeCloseTo(0.159, 3)
  expect(b).toBeCloseTo(0.831, 3)
})

test('r210 + gv: recolored arm with a new material id, faster joints', () => {
  const input = fixture()
  const out = buildRobotVariantScene(input, resolveEquipment({ robot: 'r210', gripper: 'gv' }))!
  expect(out.packageId).toBe('ii.six-axis-robot.r210-gv')
  const v = pkgOf(out.scene, 'ii.six-axis-robot.r210-gv') as unknown as { materials: Record<string, unknown>[]; geometry: { links: { shape: { material?: string } }[] } }
  expect(v.geometry.links.filter((l) => l.shape.material).map((l) => l.shape.material)).toEqual(['sixaxis-r210', 'sixaxis-r210'])
  const arm = v.materials.find((m) => m.id === 'sixaxis-r210')!
  expect(arm.color).toEqual(srgbToLinear('#1f6feb'))
  expect(arm.albedo).toBeUndefined()
  expect(v.materials.find((m) => m.id === 'eoatPaint')!.color).toEqual([0.639, 0.116, 0.0066])
  expect(partOf(out.scene, 'pt_160')).toMatchObject({ packageId: 'ii.six-axis-robot.r210-gv', params: { tool: 'vacuum', speed: 150, scale: 1.7 } })
  // 原包保留，入参不被修改
  expect(pkgOf(out.scene, 'oip.six-axis-robot')).toEqual(fixture().packages[0])
  expect(input).toEqual(fixture())
})

test('r180 + gc: arm keeps its texture under a new id, clamp gripper repainted', () => {
  const out = buildRobotVariantScene(fixture(), resolveEquipment({ robot: 'r180', gripper: 'gc' }))!
  const v = pkgOf(out.scene, 'ii.six-axis-robot.r180-gc') as unknown as { materials: Record<string, unknown>[] }
  expect(v.materials.find((m) => m.id === 'sixaxis-r180')).toEqual({ id: 'sixaxis-r180', albedo: 'albedo', orm: 'orm' })
  expect(v.materials.find((m) => m.id === 'eoatPaint')!.color).toEqual(srgbToLinear('#f5b301'))
  expect(partOf(out.scene, 'pt_160').params).toMatchObject({ tool: 'gripper', speed: 120 })
})

test('missing robot package or pt_160 → null', () => {
  const c = resolveEquipment({ robot: 'r210' })
  const noPkg = { ...fixture(), packages: [] }
  const noPart = { ...fixture(), parts: [] }
  expect(buildRobotVariantScene(noPkg, c)).toBeNull()
  expect(buildRobotVariantScene(noPart, c)).toBeNull()
  expect(buildRobotVariantScene(null, c)).toBeNull()
})

describe('applyEquipment3D', () => {
  const fakeBridge = (opts: { live?: unknown | null; load?: 'ready' | 'timeout'; applies?: boolean } = {}) => {
    let current: unknown = opts.live === undefined ? fixture() : opts.live
    const loadScene = vi.fn(async (scene: unknown) => {
      if (opts.applies !== false && (opts.load ?? 'ready') === 'ready') current = scene
      return opts.load ?? 'ready'
    })
    const bridge = { currentScene: () => (current === null ? null : { scene: structuredClone(current), program: 'PROGRAM' }), loadScene } as unknown as OipBridge
    return { bridge, loadScene }
  }

  test('original → skipped', async () => {
    const { bridge, loadScene } = fakeBridge()
    expect(await applyEquipment3D(bridge, resolveEquipment(undefined))).toBe('skipped')
    expect(loadScene).not.toHaveBeenCalled()
  })

  test('swapped → applied with keepStart and keepCamera', async () => {
    const { bridge, loadScene } = fakeBridge()
    expect(await applyEquipment3D(bridge, resolveEquipment({ robot: 'r210' }))).toBe('applied')
    expect(loadScene).toHaveBeenCalledWith(expect.anything(), 'PROGRAM', expect.objectContaining({ keepStart: true, keepCamera: true }))
  })

  test('no live scene → failed', async () => {
    expect(await applyEquipment3D(fakeBridge({ live: null }).bridge, resolveEquipment({ robot: 'r210' }))).toBe('failed')
  })

  test('load timeout → failed', async () => {
    expect(await applyEquipment3D(fakeBridge({ load: 'timeout' }).bridge, resolveEquipment({ robot: 'r210' }))).toBe('failed')
  })

  test('currentScene throws → failed', async () => {
    const bridge = { currentScene: () => { throw new Error('shape changed') }, loadScene: vi.fn() } as unknown as OipBridge
    expect(await applyEquipment3D(bridge, resolveEquipment({ robot: 'r210' }))).toBe('failed')
  })

  test('loadScene rejects → failed', async () => {
    const { bridge } = fakeBridge()
    ;(bridge as unknown as { loadScene: () => Promise<never> }).loadScene = async () => { throw new Error('enterDemoSession failed') }
    expect(await applyEquipment3D(bridge, resolveEquipment({ robot: 'r210' }))).toBe('failed')
  })

  test('scene not actually swapped → failed', async () => {
    expect(await applyEquipment3D(fakeBridge({ applies: false }).bridge, resolveEquipment({ robot: 'r210' }))).toBe('failed')
  })
})
