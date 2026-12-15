import { createOipBridge } from './oipBridge'

function fakeFrame(opts: { hook?: boolean; cover?: boolean; store?: boolean; readOnly?: boolean } = {}) {
  const calls: string[] = []
  const focused: string[][] = []
  const flags = { busy: false }
  const state = { running: false, paused: false, speedActual: null as number | null, selectedIds: [] as string[], showNotes: true, scene: { parts: [{ id: 'demo_part' }] } as unknown, stProgram: 'PROGRAM Main END_PROGRAM' as string | undefined }
  const subs: (() => void)[] = []
  const hook = {
    controller: {
      run: () => { calls.push('run'); state.running = true },
      stop: () => { calls.push('stop'); state.running = false },
      setTimeScale: (s: number) => calls.push(`controller.setTimeScale(${s})`),
      setPaused: (p: boolean) => { calls.push(`setPaused(${p})`); state.paused = p; subs.forEach((f) => f()) },
      forcePlcValue: (key: string) => { calls.push(`force(${key})`); return null },
      releasePlcForces: () => {},
      store: {
        getState: () => state,
        select: () => {},
        setTimeScale: (s: number) => calls.push(`store.setTimeScale(${s})`),
        subscribe: (f: () => void) => { subs.push(f); return () => {} },
        setShowNotes: (v: boolean) => { calls.push(`setShowNotes(${v})`); state.showNotes = v; subs.forEach((f) => f()) },
      },
    },
    view: { focusOn: (ids: readonly string[]) => { focused.push([...ids]) } },
    assetsBusy: () => flags.busy,
    ...(opts.store === false
      ? {}
      : {
          store: {
            enterDemoSession: (scene: unknown, _program: string, o: { bank: boolean; controller: null }) => {
              calls.push(`enterDemoSession(bank:${o.bank},controller:${o.controller})`)
              // OIP 只读时 enterDemoSession 什么也不做（store.ts）
              if (!opts.readOnly) state.scene = scene
            },
          },
        }),
  }
  const frame = {
    contentWindow: opts.hook === false ? {} : { __oip: hook },
    contentDocument: { readyState: 'complete', querySelector: () => (opts.cover ? {} : null) },
  } as unknown as HTMLIFrameElement
  const set = (patch: Partial<typeof state>) => { Object.assign(state, patch); subs.forEach((f) => f()) }
  return { frame, calls, set, focused, flags }
}

const ok = async () => new Response(null, { status: 200 })
const down = async () => new Response(null, { status: 502 })

test('播放倍率推送到正在运行的仿真（controller.setTimeScale）', () => {
  const { frame, calls } = fakeFrame()
  createOipBridge(frame, { fetch: ok }).setTimeScale(2)
  expect(calls).toContain('controller.setTimeScale(2)')
})

test('OIP 不可达时立即判定为 unreachable，而不是等到超时', async () => {
  const { frame } = fakeFrame({ hook: false })
  const t0 = Date.now()
  expect(await createOipBridge(frame, { fetch: down }).waitReady(5000)).toBe('unreachable')
  expect(Date.now() - t0).toBeLessThan(1000)
})

test('请求失败（服务未启动）也判定为 unreachable', async () => {
  const { frame } = fakeFrame({ hook: false })
  const fail = async (): Promise<Response> => { throw new TypeError('Failed to fetch') }
  expect(await createOipBridge(frame, { fetch: fail }).waitReady(5000)).toBe('unreachable')
})

test('可达且钩子就绪、加载遮罩已消失时返回 ready', async () => {
  const { frame } = fakeFrame()
  expect(await createOipBridge(frame, { fetch: ok }).waitReady(2000)).toBe('ready')
})

test('可达但仍在加载时持续等待，直到超时才返回 timeout', async () => {
  const { frame } = fakeFrame({ cover: true })
  expect(await createOipBridge(frame, { fetch: ok }).waitReady(600)).toBe('timeout')
})

test('暂停调用 controller.setPaused(true)，状态为 paused', () => {
  const { frame, calls, set } = fakeFrame()
  const b = createOipBridge(frame, { fetch: ok })
  set({ running: true })
  expect(b.playState()).toBe('playing')
  b.pause()
  expect(calls).toContain('setPaused(true)')
  expect(b.playState()).toBe('paused')
})

test('暂停后播放是继续运行，不重新启动', async () => {
  const { frame, calls, set } = fakeFrame()
  const b = createOipBridge(frame, { fetch: ok })
  set({ running: true, paused: true })
  await b.play()
  expect(calls).toContain('setPaused(false)')
  expect(calls).not.toContain('run')
})

test('播放状态变化时通知订阅者，并带上实际倍率', () => {
  const { frame, set } = fakeFrame()
  const b = createOipBridge(frame, { fetch: ok })
  const seen: string[] = []
  b.onPlayStateChange((s, actual) => seen.push(`${s}:${actual}`))
  set({ running: true })
  set({ speedActual: 5.2 })
  set({ paused: true })
  set({ running: false, paused: false, speedActual: null })
  expect(seen).toEqual(['playing:null', 'playing:5.2', 'paused:5.2', 'stopped:null'])
})

const scene = { version: 4, parts: [{ id: 'r', type: 'part' }, { id: 'n', type: 'annotation' }] }

test('loadScene 以临时会话载入场景，不持久化，并框选非标注零件', async () => {
  const { frame, calls, focused } = fakeFrame()
  expect(await createOipBridge(frame, { fetch: ok }).loadScene(scene, 'VAR_INPUT END_VAR')).toBe('ready')
  expect(calls).toContain('enterDemoSession(bank:false,controller:null)')
  expect(focused).toEqual([['r']])
})

test('运行中载入场景先停止仿真', async () => {
  const { frame, calls, set } = fakeFrame()
  set({ running: true })
  await createOipBridge(frame, { fetch: ok }).loadScene(scene, '')
  expect(calls.indexOf('stop')).toBeGreaterThanOrEqual(0)
  expect(calls.indexOf('stop')).toBeLessThan(calls.indexOf('enterDemoSession(bank:false,controller:null)'))
})

test('模型加载完毕才返回 ready；一直在加载则超时', async () => {
  const { frame, flags } = fakeFrame()
  flags.busy = true
  expect(await createOipBridge(frame, { fetch: ok }).loadScene(scene, '', { timeoutMs: 600 })).toBe('timeout')
  const b = createOipBridge(frame, { fetch: ok })
  setTimeout(() => (flags.busy = false), 500)
  const t0 = Date.now()
  expect(await b.loadScene(scene, '', { timeoutMs: 3000 })).toBe('ready')
  expect(Date.now() - t0).toBeGreaterThanOrEqual(450)
})

test('OIP 没有场景载入接口时返回 timeout', async () => {
  const { frame } = fakeFrame({ store: false })
  const t0 = Date.now()
  expect(await createOipBridge(frame, { fetch: ok }).loadScene(scene, '')).toBe('timeout')
  expect(Date.now() - t0).toBeLessThan(200)
})

test('载入外部场景后播放只启动仿真，不按 Start', async () => {
  const { frame, calls } = fakeFrame()
  const b = createOipBridge(frame, { fetch: ok })
  await b.loadScene(scene, '')
  await b.play()
  expect(calls).toContain('run')
  expect(calls).not.toContain('force(Start)')
})

test('内置演示播放仍按 Start', async () => {
  const { frame, calls } = fakeFrame()
  await createOipBridge(frame, { fetch: ok }).play()
  expect(calls).toContain('run')
  expect(calls).toContain('force(Start)')
})

test('指定 focusIds 时只框选这些设备', async () => {
  const { frame, focused } = fakeFrame()
  await createOipBridge(frame, { fetch: ok }).loadScene({ parts: [{ id: 'r', type: 'part' }, { id: 'x', type: 'part' }] }, '', { focusIds: ['r'] })
  expect(focused).toEqual([['r']])
})

test('OIP 只读、场景没有换入时返回 timeout，不把内置演示当作案例场景', async () => {
  const { frame, calls } = fakeFrame({ readOnly: true })
  const b = createOipBridge(frame, { fetch: ok })
  expect(await b.loadScene(scene, '', { timeoutMs: 600 })).toBe('timeout')
  await b.play()
  expect(calls).toContain('force(Start)')
})

test('设备名称：读取 OIP 的标注开关，切换时写回，只在开关变化时通知', () => {
  const { frame, calls, set } = fakeFrame()
  const b = createOipBridge(frame)
  expect(b.labelsShown()).toBe(true)
  const seen: boolean[] = []
  b.onLabelsChange((v) => seen.push(v))
  b.setLabelsShown(false)
  expect(calls).toContain('setShowNotes(false)')
  expect(b.labelsShown()).toBe(false)
  set({ running: true })
  expect(seen).toEqual([false])
})

test('OIP 未就绪时设备名称按显示处理，切换不报错', () => {
  const { frame } = fakeFrame({ hook: false })
  const b = createOipBridge(frame)
  expect(b.labelsShown()).toBe(true)
  expect(() => b.setLabelsShown(false)).not.toThrow()
  expect(typeof b.onLabelsChange(() => {})).toBe('function')
})

describe('方案场景换入（设备变体）', () => {
  test('currentScene returns a deep copy of scene and program', () => {
    const { frame, set } = fakeFrame()
    set({ scene: { parts: [{ id: 'pt_160', params: { speed: 120 } }], packages: [{ id: 'oip.six-axis-robot' }] } })
    const b = createOipBridge(frame, { fetch: ok })
    const live = b.currentScene()!
    expect(live.program).toBe('PROGRAM Main END_PROGRAM')
    ;(live.scene as { parts: { params: { speed: number } }[] }).parts[0]!.params.speed = 999
    expect((b.currentScene()!.scene as { parts: { params: { speed: number } }[] }).parts[0]!.params.speed).toBe(120)
  })

  test('currentScene is null without a program or a hook', () => {
    const { frame, set } = fakeFrame()
    set({ stProgram: undefined })
    expect(createOipBridge(frame, { fetch: ok }).currentScene()).toBeNull()
    expect(createOipBridge(fakeFrame({ hook: false }).frame, { fetch: ok }).currentScene()).toBeNull()
  })

  test('loadScene keepStart keeps pressing Start', async () => {
    const { frame, calls } = fakeFrame()
    const b = createOipBridge(frame, { fetch: ok })
    await b.loadScene(scene, '', { keepStart: true })
    await b.play()
    expect(calls).toContain('force(Start)')
  })

  test('keepCamera skips focusOn', async () => {
    const { frame, focused } = fakeFrame()
    await createOipBridge(frame, { fetch: ok }).loadScene(scene, '', { keepCamera: true })
    expect(focused).toEqual([])
  })
})
