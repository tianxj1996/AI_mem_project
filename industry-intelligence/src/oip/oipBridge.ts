/**
 * OIP 适配层：门户中唯一访问 window.__oip 的模块。
 * __oip 是 OIP 在 ?hook 下暴露的内部测试钩子（非稳定 API），OIP 升级后只需改这里。
 * 依据：Open-Industry-Project/src/editor/main.tsx、App.tsx（hook），controller.ts（run/stop/forcePlcValue），
 * store.ts（select/setTimeScale），render/viewport/view.ts（focusOn）。
 */

export interface OipPart {
  id: string
  name: string
  type: string
  packageId?: string
  parentId?: string
  position: [number, number, number]
  rotationY: number
  params: Record<string, number | string | boolean>
}

/** ready 就绪；unreachable OIP 服务不可达（未启动）；timeout 可达但加载超时；no-hook 已加载但无控制接口 */
export type OipStatus = 'ready' | 'unreachable' | 'timeout' | 'no-hook'

export interface OipBridgeOptions {
  /** 可注入（测试用），默认 window.fetch */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>
  /** 探测地址，默认 /app/ */
  probeUrl?: string
}

export type PlayState = 'stopped' | 'playing' | 'paused'

export interface OipBridge {
  waitReady(timeoutMs?: number): Promise<OipStatus>
  /** 停止时：启动 + 按 Start；暂停时：继续 */
  play(): Promise<void>
  pause(): void
  stop(): void
  playState(): PlayState
  select(partId: string): void
  setTimeScale(scale: number): void
  onSelect(cb: (partId: string | null) => void): () => void
  /** 播放状态或实际倍率（设备跟不上目标倍率时不为 null）变化时回调 */
  onPlayStateChange(cb: (state: PlayState, speedActual: number | null) => void): () => void
  /**
   * 以 OIP 的临时演示会话换入外部场景与 PLC 程序（不写 OIP 存储），等模型加载完后框选 focusIds
   * （缺省为全部非标注零件）。之后播放只启动仿真，不再按 Start（外部程序没有 Start）。
   * OIP 未暴露载入接口时返回 timeout。
   */
  loadScene(
    scene: unknown,
    program: string,
    opts?: {
      focusIds?: readonly string[]
      timeoutMs?: number
      /** 换入的是 Demo 场景的变体（沿用 Demo 的 PLC 程序）：播放时仍按 Start */
      keepStart?: boolean
      /** 保持当前视角，不框选 */
      keepCamera?: boolean
    },
  ): Promise<'ready' | 'timeout'>
  /** 当前场景（含模型包）与 PLC 程序的深拷贝；没有控制接口或程序时为 null */
  currentScene(): { scene: unknown; program: string } | null
  /** 场景标注（设备名称标签）是否显示；OIP 把这个开关记在浏览器里 */
  labelsShown(): boolean
  setLabelsShown(show: boolean): void
  /** 标注开关变化时回调（含在 OIP 完整编辑器的 View 菜单里切换） */
  onLabelsChange(cb: (shown: boolean) => void): () => void
}

interface OipStoreState {
  running: boolean
  paused: boolean
  speedActual: number | null
  selectedIds: readonly string[]
  showNotes?: boolean
  scene?: { parts?: readonly { id: string }[]; packages?: readonly unknown[] }
  /** 当前 PLC 程序（ST 源码） */
  stProgram?: string
}
interface OipHook {
  controller: {
    run(): void
    stop(): void
    /** 同时推送到正在运行的仿真（store.setTimeScale 只改状态，要到下次 run 才生效） */
    setTimeScale(scale: number): void
    setPaused(paused: boolean): void
    forcePlcValue(key: string, text?: string): string | null
    releasePlcForces(key?: string): void
    store: {
      getState(): OipStoreState
      select(id: string | null): void
      setTimeScale(scale: number): void
      subscribe(fn: () => void): () => void
      /** View → Show Annotations（OIP store.ts，写入 localStorage oip-web/shownotes） */
      setShowNotes?(show: boolean): void
    }
  }
  view: { focusOn(ids: readonly string[], opts?: { instant?: boolean }): void }
  /** 编辑器 store；enterDemoSession 以不持久化的演示会话换入场景与程序（OIP store.ts） */
  store?: { enterDemoSession?(scene: unknown, program: string, opts: { bank: boolean; controller: null }): void }
  /** 模型仍在加载（函数或布尔，见 OIP App.tsx 的 hook） */
  assetsBusy?: boolean | (() => boolean)
}

/** OIP 的语言偏好键：与门户同源，预先写成 en，避免 iframe 里弹出「是否翻译」提示 */
export const OIP_LANGUAGE_KEY = 'oip-web/language'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function createOipBridge(frame: HTMLIFrameElement, opts: OipBridgeOptions = {}): OipBridge {
  const doFetch = opts.fetch ?? ((input: string, init?: RequestInit) => fetch(input, init))
  const probeUrl = opts.probeUrl ?? '/app/'
  const doc = (): Document | null => {
    try {
      return frame.contentDocument
    } catch {
      return null
    }
  }
  const hook = (): OipHook | null => {
    try {
      return ((frame.contentWindow as unknown as { __oip?: Partial<OipHook> } | null)?.__oip as OipHook) ?? null
    } catch {
      return null
    }
  }
  const ready = (): boolean => {
    const h = hook()
    if (!h?.controller || !h.view) return false
    // 加载遮罩（Compiling shaders…）消失后才算就绪
    return !doc()?.querySelector('.viewport-cover:not(.ready)')
  }
  const busy = (): boolean => {
    const b = hook()?.assetsBusy
    return typeof b === 'function' ? b() : !!b
  }
  /** 播放时要按的 PLC 启动信号；载入外部场景后为 null */
  let startSignal: string | null = 'Start'
  const stateOf = (st: OipStoreState): PlayState => (!st.running ? 'stopped' : st.paused ? 'paused' : 'playing')
  const need = (): OipHook => {
    const h = hook()
    if (!h?.controller) throw new Error('OIP 未就绪')
    return h
  }

  return {
    async waitReady(timeoutMs = 120_000) {
      // 先探测 OIP 是否可达：未启动时代理返回 502 或请求失败，立即判定，不让观众盯着报错页等待
      try {
        const res = await doFetch(probeUrl, { method: 'HEAD', cache: 'no-store' })
        if (!res.ok) return 'unreachable'
      } catch {
        return 'unreachable'
      }
      // 可达：冷启动（依赖预构建 + 着色器编译）可能超过 1 分钟，持续等待直到就绪或超时
      const t0 = Date.now()
      while (Date.now() - t0 < timeoutMs) {
        if (ready()) return 'ready'
        // 页面已加载完、20 秒仍无钩子：多半是 OIP 版本不再暴露 __oip
        if (Date.now() - t0 > 20_000 && doc()?.readyState === 'complete' && !hook()) return 'no-hook'
        await sleep(250)
      }
      return 'timeout'
    },

    async play() {
      const c = need().controller
      const st = c.store.getState()
      if (st.running && st.paused) {
        c.setPaused(false)
        return
      }
      if (st.running) return
      c.run()
      if (startSignal === null) return
      // Demo 线由 PLC 控制：run() 之后要按 Start。程序挂载前 force 会被拒，重试到成功（最多 5 秒）
      const t0 = Date.now()
      while (Date.now() - t0 < 5000) {
        if (c.forcePlcValue(startSignal, 'TRUE') === null) break
        await sleep(200)
      }
      await sleep(300)
      c.releasePlcForces(startSignal)
    },

    pause() {
      hook()?.controller.setPaused(true)
    },

    stop() {
      hook()?.controller.stop()
    },

    playState() {
      const h = hook()
      return h ? stateOf(h.controller.store.getState()) : 'stopped'
    },

    select(partId) {
      const h = hook()
      if (!h) return
      h.controller.store.select(partId)
      h.view.focusOn([partId])
    },

    setTimeScale(scale) {
      hook()?.controller.setTimeScale(scale)
    },

    onSelect(cb) {
      const h = hook()
      if (!h) return () => {}
      let last = h.controller.store.getState().selectedIds
      return h.controller.store.subscribe(() => {
        const ids = h.controller.store.getState().selectedIds
        if (ids === last) return
        last = ids
        cb(ids.length ? ids[ids.length - 1]! : null)
      })
    },

    async loadScene(scene, program, opts = {}) {
      const timeoutMs = opts.timeoutMs ?? 60_000
      const h = hook()
      const enter = h?.store?.enterDemoSession
      if (!h?.controller || !enter) return 'timeout'
      if (h.controller.store.getState().running) h.controller.stop()
      enter.call(h.store, scene, program, { bank: false, controller: null })
      // 换场景时 OIP 会重新盖上加载遮罩：稍等再轮询，避免读到换入前的「已就绪」
      await sleep(300)
      const t0 = Date.now()
      while (!(ready() && !busy())) {
        if (Date.now() - t0 > timeoutMs) return 'timeout'
        await sleep(250)
      }
      const parts = (scene as { parts?: { id: string; type?: string }[] } | null)?.parts ?? []
      // OIP 只读时 enterDemoSession 不生效：确认场景确实换入，否则不能把内置演示当作案例场景
      const probe = parts.find((p) => p.type !== 'annotation')?.id
      if (probe && !h.controller.store.getState().scene?.parts?.some((p) => p.id === probe)) return 'timeout'
      if (!opts.keepCamera) {
        const ids = opts.focusIds ?? parts.filter((p) => p.type !== 'annotation').map((p) => p.id)
        if (ids.length) h.view.focusOn(ids, { instant: true })
      }
      if (!opts.keepStart) startSignal = null
      return 'ready'
    },

    currentScene() {
      const st = hook()?.controller?.store.getState()
      if (!st?.scene || typeof st.stProgram !== 'string') return null
      return { scene: structuredClone(st.scene), program: st.stProgram }
    },

    labelsShown() {
      return hook()?.controller?.store.getState().showNotes !== false
    },

    setLabelsShown(show) {
      hook()?.controller?.store.setShowNotes?.(show)
    },

    onLabelsChange(cb) {
      const h = hook()
      if (!h?.controller) return () => {}
      const read = () => h.controller.store.getState().showNotes !== false
      let last = read()
      return h.controller.store.subscribe(() => {
        const cur = read()
        if (cur === last) return
        last = cur
        cb(cur)
      })
    },

    onPlayStateChange(cb) {
      const h = hook()
      if (!h) return () => {}
      const read = () => {
        const st = h.controller.store.getState()
        return { state: stateOf(st), actual: st.running ? st.speedActual : null }
      }
      let last = read()
      return h.controller.store.subscribe(() => {
        const cur = read()
        if (cur.state === last.state && cur.actual === last.actual) return
        last = cur
        cb(cur.state, cur.actual)
      })
    },
  }
}
