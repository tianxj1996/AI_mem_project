// Node 25 自带的 Web Storage（未指定 --localstorage-file 时不可用）会遮住 jsdom 的 localStorage，测试中补一个内存实现
if (typeof globalThis.localStorage?.setItem !== 'function') {
  const m = new Map<string, string>()
  const storage: Storage = {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  }
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
}

// jsdom 没有 matchMedia；antd 的 Table / 响应式组件需要它
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }) as MediaQueryList
}

// jsdom 没有 ResizeObserver；antd 横向 Menu（顶部导航）的溢出折叠需要它
if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
}

// ResizeObserver 记录回调，图表组件测试可手动触发
if (!('__roCallbacks' in globalThis)) {
  const callbacks: ResizeObserverCallback[] = []
  Object.assign(globalThis, { __roCallbacks: callbacks })
  globalThis.ResizeObserver = class {
    constructor(cb: ResizeObserverCallback) { callbacks.push(cb) }
    observe() {} unobserve() {} disconnect() {}
  } as unknown as typeof ResizeObserver
}

// ECharts 在 jsdom 里不初始化：全局替换为记录调用的假实现（EChart.test 读取 __fake）
vi.mock('../components/charts/loadECharts', () => {
  const fake = { init: 0, opts: [] as unknown[], setOption: [] as unknown[], resize: 0, dispose: 0 }
  const instance = {
    setOption: (o: unknown) => void fake.setOption.push(o),
    resize: () => void (fake.resize += 1),
    dispose: () => void (fake.dispose += 1),
  }
  return {
    __fake: fake,
    loadECharts: async () => ({
      init: (_el: HTMLElement, _theme: unknown, opts: unknown) => {
        fake.init += 1
        fake.opts.push(opts)
        return instance
      },
    }),
  }
})
