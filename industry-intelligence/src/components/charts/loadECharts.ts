/** 按需加载 ECharts（独立分块，首页与登录页不加载）；引入清单见 echartsBundle.ts */
export interface ChartInstance {
  setOption(option: unknown, notMerge?: boolean): void
  resize(): void
  dispose(): void
}
export interface EChartsLike {
  init(el: HTMLElement, theme?: unknown, opts?: { renderer: 'svg' }): ChartInstance
}

let pending: Promise<EChartsLike> | null = null

export function loadECharts(): Promise<EChartsLike> {
  pending ??= import('./echartsBundle').then((m) => m.default as unknown as EChartsLike)
  return pending
}
