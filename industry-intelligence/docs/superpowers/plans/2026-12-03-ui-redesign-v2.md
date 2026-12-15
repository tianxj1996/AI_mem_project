# 门户 UI 重新设计（控制台风格）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 全站改为阿里云控制台 / 飞书后台风格；方案详情整页滚动、标签栏吸顶；投资与融资的深色驾驶舱换成指标卡加 ECharts 图表；其余页面统一新样式。

**Architecture:**
- 主题和全局样式定义控制台视觉，第 1 版的 `.hud` 卡片样式改为控制台卡片。
- 公共组件：
  - `PageHeader`：由 `PageBand` 改造的浅色页头；
  - `StatCard` 与迷你图示；
  - `EChart`：懒加载 ECharts，SVG 渲染，附读屏数据表。
- 页面只换外壳与可视化部件，计算逻辑不动。

**Tech Stack:** Vite 8、React 19、TypeScript、antd 6、react-router 7、ECharts 6.1.0、Vitest 4 + RTL、playwright-core。

**Spec:** `docs/superpowers/specs/2026-12-03-ui-redesign-design.md`（第 2 版）

## Global Constraints

- 不改功能、数据、计算逻辑、路由和交互流程；不换组件库；不改 OIP 源码。
- 新依赖只加 `echarts@6.1.0`，按需引入、SVG 渲染，不加 `echarts-for-react`。首页和登录页不加载 ECharts；ECharts 所在分块 gzip 后不超过 250 KB。
- 方案详情页签面板「首次进入才渲染、之后只隐藏不卸载」机制保留（3D iframe 只加载一次）。
- spec §4 列出的按钮、页签、文字、aria-label、`.ant-tabs-tab-active`、`.ant-drawer-close`、融资页唯一 h3，全部保持不变。
- 金额、比例等关键数字必须出现在 DOM 文字里（指标卡、表格，或 `EChart` 的读屏数据表任一处）；核对金额的测试只许改写，不许删除校验。
- 视觉取值按 spec §5.1：
  - 色值：主色 `#3370ff`，正文 `#1f2329`，次要文字 `#646a73`，辅助文字 `#8f959e`，边框 `#dee0e3`，底色 `#f5f6f7`。
  - 字号：正文 14px，辅助文字 ≥ 12px。
  - 圆角：卡片 8px，按钮 6px；卡片不加阴影。
  - 顶栏白色，高 48px。
- 除首页首屏、能力带和登录页外，不得再有深色大块、发光、网格、扫描线、四角括号。
- 页面不得出现「演示」字样。
- **不提交代码**（用户规则：只在用户要求时提交）。
- 每个任务结束跑 `npm test`。涉及外观的任务先重启开发服务器（`pkill -f "scripts/dev.mjs"; pkill -f vite; nohup npm run dev:lan > out/dev.log 2>&1 &`），再跑 `npm run smoke` 和 `node scripts/capture-pages.mjs <目录>`。
- 第 1 版留下的未提交改动在这一版基础上继续改：`PageBand`、`projectSummary`、`.band*` 样式、测试。

## Review Focus

1. 经济参数不完整或无法回收时（人工成本 10000、年电费为空），指标卡显示「无法回收」或「待填写」，图表显示空状态，页面不能出现 NaN，也不能是空白图——Task 4 测试。
2. 融资组合不成立时（总负债 6000），DSCR 卡不能显示绿色「达标」，指标卡要如实显示不成立——Task 5 测试。
3. 从 2D「在 3D 中定位」、报价清单「3D」按钮跳到 3D 页签时，页面自动滚到画布完整可见的位置——Task 3 测试。
4. 改变窗口宽度时，图表随容器重新计算尺寸，不能溢出卡片或被截断——Task 2 测试。
5. 整页滚动后，投资页子导航、融资页步骤导航吸顶时必须停在标签栏下方，不能被标签栏盖住——Task 3 量测，Task 4、5 复核。

---

### Task 1: 视觉规范与浅色页头 `PageHeader`

**Files:**
- Modify: `src/theme.ts`（色值 token；`Layout.headerBg: '#fff'`，`headerHeight: 48`）
- Modify: `src/global.css`
  - 删除 `.band*`、`.band-extend*` 整节；
  - `.hud` 卡片改为控制台卡片：圆角 8px、1px `#dee0e3` 边框、无阴影、去掉四角括号；
  - `.hud-title` 竖条改为纯色 `#3370ff`；
  - `.subnav*`、`.stepnav*` 改为浅色控制台样式；
  - 新增 `.page-header*`、`.sticky-tabs`。
- Modify: `src/layout/PortalLayout.tsx`
  - 顶栏改白色：Logo 文字深色；菜单浅色主题，当前项蓝字加下划线；
  - 用户菜单与「登录」按钮改成浅色版本。
- Rename/Modify: `src/components/PageBand.tsx` → `src/components/PageHeader.tsx`，`PageBand.test.tsx` → `PageHeader.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface InfoItem { label: string; value: ReactNode; tone?: 'warn' | 'muted'; note?: string }
  export interface PageHeaderProps {
    title: ReactNode                                  // <h1 class="page-header-title">
    breadcrumb?: { title: ReactNode; to?: string }[]
    tags?: ReactNode; subtitle?: ReactNode; actions?: ReactNode
    info?: InfoItem[]                                 // 一行「标签：数值」，类名 .page-header-info
    width?: 'page' | 'full'
    children?: ReactNode                              // 底部插槽（步骤条等）
  }
  export function PageHeader(props: PageHeaderProps): JSX.Element
  ```
  - `summaryStats`（`projectSummary.ts`）的返回类型从 `BandStat[]` 改为 `InfoItem[]`。
  - `mode` 参数删除，固定返回 5 项：理论产能、班产、瓶颈工序、总投资、静态回收期。
  - 数值带单位写进 `value`，例如 `'600 箱/h'`，未测算时为 `'未测算'`。
  - 「更新时间」由 ProjectDetail 自己拼在最前面，不放进 `summaryStats`。

- [ ] **Step 1: 改写测试**
  - `PageHeader.test.tsx`：
    - h1 标题和面包屑链接；
    - `.page-header-info` 的文字依次为「理论产能600 箱/h」「总投资199.46 万元」；
    - `tone: 'muted'` 的值带 `.muted` 类，`note: '需重算'` 可见。
  - `projectSummary.test.ts` 中 `summaryStats` 那一项改为：
    ```ts
    expect(summaryStats(summarizeProject(seed())).map((x) => [x.label, x.value])).toEqual([
      ['理论产能', '600 箱/h'], ['班产', '4,320 箱/班'], ['瓶颈工序', bottleneckText], ['总投资', '199.46 万元'], ['静态回收期', '2.33 年']])
    // 无测算：理论产能 value '未测算'、tone 'muted'；有新版本：理论产能与班产 note '需重算'
    ```
- [ ] **Step 2: 运行，确认失败**
  Run: `npx vitest run src/components/PageHeader.test.tsx src/pages/project/projectSummary.test.ts`
  Expected: FAIL（模块不存在，或 `summaryStats` 签名不符）。
- [ ] **Step 3: 实现** `PageHeader`、`summaryStats` 新签名，以及主题、全局样式、顶栏。
  - `ProjectDetail.tsx` 暂时改用 `PageHeader` 把编译跑通，完整改造留给 Task 3。
- [ ] **Step 4: 运行，确认通过**
  Run: `npx tsc --noEmit && npm test`
  Expected: 全部通过。如果 `ProjectDetail.test.tsx` 里断言 `.band` 的用例失败，它们由 Task 3 改写，这里先改成 `.page-header` 选择器，让它们通过。
- [ ] **检查点**：不提交。

### Task 2: 指标卡、迷你图示与 `EChart` 图表容器

**Files:**
- Modify: `package.json`（`npm install echarts@6.1.0`）
- Create: `src/components/StatCard.tsx`、`src/components/StatCard.test.tsx`
- Create: `src/components/charts/loadECharts.ts`
  - 按需引入 `echarts/core` 和 `LineChart`、`PieChart`、`BarChart`；
  - 组件：`GridComponent`、`TooltipComponent`、`LegendComponent`、`MarkLineComponent`、`MarkPointComponent`；
  - 渲染器：`SVGRenderer`。
- Create: `src/components/charts/EChart.tsx`、`src/components/charts/EChart.test.tsx`、`src/components/charts/theme.ts`（控制台配色、悬停提示样式）
- Modify: `src/test/setup.ts`（全局 mock `loadECharts`）

**Interfaces:**
- Produces:
  ```ts
  // StatCard.tsx
  export interface StatCardProps { label: string; tag?: ReactNode; value: ReactNode; unit?: string; sub?: ReactNode[]; visual?: ReactNode; ariaLabel?: string }
  export function StatCard(p: StatCardProps): JSX.Element               // 根元素 .stat-card，数字 .stat-card-value
  export function StatGrid({ children }: { children: ReactNode }): JSX.Element   // 4 列网格 .stat-grid
  export function SegmentBar({ parts }: { parts: { value: number; color: string; label: string }[] }): JSX.Element
  export function BulletBar({ value, max, mark, good }: { value: number | null; max: number; mark: number; good: boolean }): JSX.Element  // 阈值线位置 = mark/max
  export function Sparkline({ points, markIndex }: { points: number[]; markIndex?: number }): JSX.Element
  // charts/loadECharts.ts
  export interface EChartsLike { init(el: HTMLElement, theme?: unknown, opts?: { renderer: 'svg' }): { setOption(o: unknown, notMerge?: boolean): void; resize(): void; dispose(): void } }
  export function loadECharts(): Promise<EChartsLike>
  // charts/EChart.tsx
  export interface ChartTable { head: string[]; rows: (string | number)[][] }
  export function EChart(p: { option: unknown; ariaLabel: string; height: number; table?: ChartTable }): JSX.Element
  // 渲染：<div role="img" aria-label={ariaLabel} style={{height}} />；有 table 时另外渲染 <table className="sr-only"><caption>{ariaLabel}</caption>…</table>
  ```

- [ ] **Step 1: 写失败测试**
  - `StatCard.test.tsx`：
    - 标签、数值、单位、说明文字都在 `.stat-card` 内；
    - `BulletBar` 的阈值线 `left` 为 `40%`（mark 1.2、max 3）；
    - `value=null` 时不渲染数值条。
  - `EChart.test.tsx`：使用 setup 里 mock 的 fake 实例。
    - 渲染后 `init` 被调用一次，参数里 `renderer: 'svg'`，并调用 `setOption(option)`；
    - `option` 变化时再次调用 `setOption`；
    - 触发 ResizeObserver 回调后调用 `resize()`（Review Focus 4）；
    - 卸载时调用 `dispose()`；
    - 有 `table` 时，读屏表格的文字包含行里的数字。
- [ ] **Step 2: 运行，确认失败**
  Run: `npx vitest run src/components/StatCard.test.tsx src/components/charts/EChart.test.tsx`
  Expected: FAIL（模块不存在）。
- [ ] **Step 3: 实现**
  - `EChart` 在 `useEffect` 里调用 `await loadECharts()`，然后 `init(el, theme, { renderer: 'svg' })`。用 `ResizeObserver` 监听容器尺寸变化。
  - `src/test/setup.ts` 里用 `vi.mock('../components/charts/loadECharts', …)` 返回 fake。fake 记录每次调用，供 `EChart.test` 读取：从被 mock 的模块导出 `__fake`。
- [ ] **Step 4: 运行，确认通过**
  Run: `npx tsc --noEmit && npm test && npm run build`
  Expected: 全部通过；打包能找到单独的 ECharts 分块，入口 chunk 里不含 `echarts`。检查方法：`grep -l "echarts" dist/assets/index-*.js` 应无输出。
- [ ] **检查点**：不提交。

### Task 3: 方案详情整页滚动、页头、标签栏吸顶

**Files:**
- Modify: `src/pages/project/ProjectDetail.tsx`
- Modify: `src/layout/PortalLayout.tsx`：方案详情不再全屏，改用普通页脚，去掉 `fullBleed` 细版权栏分支
- Modify: `src/pages/project/Layout2DTab.tsx`、`Viewer3DTab.tsx`：根容器高度改为 `calc(100vh - var(--nav-h) - var(--tabs-h))`
- Modify: `src/global.css`：定义 `--nav-h: 48px`、`--tabs-h: 46px`；`.sticky-tabs` 用 `position: sticky; top: var(--nav-h)`；`.subnav-wrap` 的吸顶位置改为 `top: calc(var(--nav-h) + var(--tabs-h))`
- Modify: `src/pages/project/ProjectDetail.test.tsx`
- Modify: `scripts/capture-pages.mjs`：新增量测项 `fixedTop`。在 `detail-design` 滚到底部后，读 `.sticky-tabs` 底边位置，单位 px
- Modify: `src/App.test.tsx`：版权测试改为方案详情也走普通页脚

**Interfaces:**
- Consumes: `PageHeader`、`InfoItem`（Task 1）；`summarizeProject`、`summaryStats`。
- Produces: CSS 变量 `--nav-h`、`--tabs-h`，供 Task 4、5 的吸顶元素使用。

- [ ] **Step 1: 改写测试** `ProjectDetail.test.tsx`
  ```tsx
  test('页头基本信息：更新时间、理论产能、班产、瓶颈工序、总投资、静态回收期', async () => {
    at('/projects/prj_demo?tab=design')
    expect(await screen.findByRole('heading', { level: 1, name: '苏州吴中仓 · 2 号码垛线' })).toBeTruthy()
    const info = document.querySelector('.page-header-info')!.textContent!
    for (const v of ['更新时间', '理论产能', '600 箱/h', '班产', '4,320 箱/班', '瓶颈工序', '总投资', '199.46 万元', '静态回收期', '2.33 年']) expect(info).toContain(v)
  })
  test('标签栏在吸顶容器里，所有页签共用同一个页头', async () => { /* .sticky-tabs 内有 role=tab「投资与报价」；切到 2d 后 h1 仍是同一元素 */ })
  test('有新版本时页头标「需重算」', …)          // 沿用
  test('切换页签时 3D iframe 不被卸载', …)       // 沿用
  test('切到 2D、3D 页签时自动滚到画布完整可见；切到其他页签不滚', async () => {
    const spy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    at('/projects/prj_demo?tab=design'); await screen.findByRole('heading', { level: 1 })
    fireEvent.click(screen.getByRole('tab', { name: '节拍与产出' })); expect(spy).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('tab', { name: '3D 预览' })); expect(spy).toHaveBeenCalled()
  })
  ```
  - 「在 3D 中定位」走的是 `ctx.goTab('3d', id)`，和点页签是同一条路径，这一项测试已经覆盖它（Review Focus 3）。
- [ ] **Step 2: 运行，确认失败**
  Run: `npx vitest run src/pages/project/ProjectDetail.test.tsx`
  Expected: 新增或改写的项 FAIL。
- [ ] **Step 3: 实现**
  - 去掉外层 `height: calc(100vh …)` 和面板的绝对定位。当前面板正常排布；已访问但不是当前的面板用 `display: none` 隐藏，不卸载。
  - 页头用 `<PageHeader width="full">`。`info` 依次是「更新时间」（`project.updatedAt` 格式化到分钟），然后是 `summaryStats(summarizeProject(project, quoteDraft))` 的 5 项。
  - 标签栏用 `<div className="sticky-tabs"><Tabs …/></div>`。
  - `goTab` 切到 `2d`、`3d` 后，在 `requestAnimationFrame` 里执行 `window.scrollTo({ top: 页头底边的页面坐标 − var(--nav-h) })`。
- [ ] **Step 4: 验证**
  Run: `npm test`，然后重启开发服务器，跑 `npm run smoke` 和 `node scripts/capture-pages.mjs out/redesign/v2-detail`
  Expected:
  - 测试通过；冒烟显示「冒烟通过」。
  - `canvas2d ≥ 677`，`canvas3d ≥ 624`，`fixedTop ≤ 100`，`overflow1280 = []`。
  - 3D 面板单独 `display: none` 之后，再切回 3D 能正常显示画面，冒烟里 3D 播放那一步通过即可证明。
- [ ] **检查点**：不提交。

### Task 4: 投资与报价换成指标卡 + ECharts

**Files:**
- Create: `src/pages/project/QuoteStats.tsx`：工具条和 4 张指标卡，替代 `QuoteCockpit`
- Modify: `src/pages/project/QuoteTab.tsx`：去掉 `.band-extend`，结构改为提示条 → 工具条 → 指标卡 → 融资入口 → 子导航 → 各分屏
- Modify: `src/pages/project/QuoteVisuals.tsx`
  - 删除 `QuoteCockpit`；
  - `CategoryBars` 改成带内嵌占比条的表格，卡片标题仍为「设备费构成」；
  - `Tornado` 改用 `EChart`；
  - 新增 `CashflowLine`：累计净现金流折线，标出回本点；
  - 新增 `CompositionDonut`：投资构成环图；
  - 这两个组件都放进「总览」分屏。
- Modify: `src/pages/project/QuoteParts.tsx`：`CashflowChart` 改用 `EChart`
- Modify: `src/pages/project/FinanceParts.tsx`：`FinanceEntry` 改为白色卡片，`aria-label` 和按钮文字不变
- Modify: `src/pages/project/QuoteTab.test.tsx`
- Modify: `scripts/capture-home-steps.mjs`：step-4 的截取区域改为 `.stat-grid` + `section[aria-label="融资与贷款"]`（Task 7 用）

**Interfaces:**
- Consumes: `StatCard`、`StatGrid`、`SegmentBar`、`Sparkline`、`EChart`（Task 2）。
- Produces: `QuoteStats({ r, prev, staffing, dirty, onOpenParams, onSave, saving })`。工具条里的「调整参数」「保存测算」按钮从原驾驶舱底栏、原保存位置移到这里，文字不变。

- [ ] **Step 1: 写或改测试** `QuoteTab.test.tsx`
  - 删除 `.band-extend` 那一项，新增：
    ```tsx
    test('4 张指标卡：总投资、静态回收期、年净收益、IRR 与 NPV', () => {
      render(view(makeCtx(seedProjects()[0]!)))
      const cards = [...document.querySelectorAll('.stat-card')].map((c) => c.textContent!)
      expect(cards).toHaveLength(4)
      expect(cards[0]).toContain('199.46'); expect(cards[1]).toContain('2.33'); expect(cards[1]).toContain('2.69')
      expect(cards[3]).toContain('NPV')
      expect(document.querySelector('.ck')).toBeNull()
    })
    test('无法回收时指标卡与图表不出现 NaN，累计现金流图显示空状态', () => {
      // 人均年人工成本 10000 → 静态回收期卡含「无法回收」；页面无 NaN
      // 年电费清空 → 总览里累计现金流卡显示「补充经济参数后显示」，不渲染 role=img 的累计现金流图
    })
    test('总览图表带关键数字的读屏说明', () => {
      // getByRole('img', { name: /累计净现金流.*回本 2\.33 年/ })；getByRole('img', { name: /投资构成.*199\.46/ })
    })
    ```
  - 现有断言（199.46、2.33、2.69、10 人、口径文字、无法回收、保存测算、查看设备清单、要点解读 / 收益从哪来 / 设备费构成 / 敏感性 · 回收期变化、融资入口）保持不变，并且都要通过。
- [ ] **Step 2: 运行，确认失败**
  Run: `npx vitest run src/pages/project/QuoteTab.test.tsx`
  Expected: 新增项 FAIL。
- [ ] **Step 3: 实现**（4 张卡片内容按 spec §5.3②；图表配色用 `charts/theme.ts`）
- [ ] **Step 4: 验证**
  Run: `npm test`，然后重启开发服务器，跑 `npm run smoke`
  Expected: 测试全部通过；冒烟显示「冒烟通过」。投资子导航的 5 个分屏、调整参数抽屉、设备清单里的「3D」按钮、融资入口都能走通。
- [ ] **检查点**：不提交。

### Task 5: 融资与贷款换成指标卡 + ECharts

**Files:**
- Create: `src/pages/project/FinanceStats.tsx`：工具条（申请主体与依据、「企业条件」按钮）、免责提示行、4 张指标卡，替代 `FinanceCockpit`
- Modify: `src/pages/project/FinanceTab.tsx`：去掉 `.band-extend`
- Modify: `src/pages/project/FinanceVisuals.tsx`
  - 删除 `FinanceCockpit`；
  - `Waterfall`、`DscrBars` 改用 `EChart`，DSCR 图带 1.2 红线 markLine；
  - 新增 `RepaymentBars({ combo })`：用 `combo.years` 画本金、利息堆叠柱状图；
  - `RedLineMeters` 改成表格，结果映射见 spec §5.3③：`pass` 为「达标」，`fail` 为「不达标」，`unknown` 加 `waiver` 为「待确认」，`unknown` 且无数据为「待补充」，没有规则的行为「机构判断」；
  - `Completion` 改用浅色进度条，不再用 `Gauge`。
- Modify: `src/pages/project/FinanceParts.tsx`：`EconomicsSection` 在 DSCR 图前加 `RepaymentBars`；资金来源结构用 `SegmentBar`
- Modify: `src/components/tech.tsx`：删除不再使用的 `Cockpit`、`LiveDot`、`Gauge`、`Donut`、`CountUp`，以及 `.ck*`、`.gauge*` 样式；`SubNav`、`StepNav`、`hudTitle` 保留
- Modify: `src/pages/project/FinanceTab.test.tsx`
- Modify: `scripts/capture-home-steps.mjs`：step-5 的截取区域改为 `.stat-grid` + `.stepnav`

**Interfaces:**
- Consumes: Task 2 组件；`FinancingResult`、`ComboResult.years: YearRow[]`、`ComboResult.dscr`（`src/domain/financing.ts`）。
- Produces: `FinanceStats({ fin, combo, onOpenProfile })`。

- [ ] **Step 1: 写或改测试** `FinanceTab.test.tsx`
  - 删除 `.band-extend` 那一项，新增：
    ```tsx
    test('4 张指标卡：拟融资 129.46 万（上限 70%）、综合年化 3.11%、DSCR 2.54 达标、融资后回收期', () => {
      view(); const cards = [...document.querySelectorAll('.stat-card')].map((c) => c.textContent!)
      expect(cards).toHaveLength(4)
      expect(cards[0]).toContain('129.46'); expect(cards[0]).toContain('70%'); expect(cards[1]).toContain('3.11')
      expect(cards[2]).toContain('2.54'); expect(cards[2]).toContain('达标'); expect(text()).toContain('不代表获贷概率')
    })
    test('组合不成立时 DSCR 卡不显示达标', () => {
      view(); fireEvent.change(screen.getByLabelText('总负债'), { target: { value: '6000' } })
      expect([...document.querySelectorAll('.stat-card')][2]!.textContent).not.toContain('达标')
    })
    test('准入红线表：资产负债率 52% 达标，净利润为待确认，并保留豁免说明', () => {
      const t = section('② 金融产品匹配'); expect(t).toContain('达标'); expect(t).toContain('待确认'); expect(t).toContain('需金融机构认定')
      expect(t).not.toContain('已豁免')
    })
    test('年度还本付息图与 DSCR 图带读屏说明', () => { /* getByRole('img', { name: /年度还本付息/ })；getByRole('img', { name: /DSCR.*1\.2/ }) */ })
    ```
  - 现有断言全部保留并通过：①的 199.46 / 60.00 / 10.00 / 129.46 / 铺底流动资金 / 设备预付 / 30%，靠 `Waterfall` 的读屏数据表；②③④⑤、组合切换、不成立、未纳入支持范围、步骤导航。
  - 「净利润为待确认」这条断言依据的是现有种子数据下净利润的实际判定结果。如果种子数据下不是待确认，就改成断言该行的实际结果，同时把 `已豁免` 不出现的断言留着。
- [ ] **Step 2: 运行，确认失败**
  Run: `npx vitest run src/pages/project/FinanceTab.test.tsx`
  Expected: 新增项 FAIL。
- [ ] **Step 3: 实现**（4 张卡片内容按 spec §5.3③）
- [ ] **Step 4: 验证**
  Run: `npx tsc --noEmit && npm test`，然后重启开发服务器，跑 `npm run smoke` 和 `node scripts/capture-pages.mjs out/redesign/v2-detail`
  Expected:
  - 全部通过；冒烟显示「冒烟通过」；
  - 量测值满足 Task 3 的阈值；
  - `grep -rn "ck-\|gauge" src --include=*.tsx` 无结果。
- [ ] **⏸ 暂停：请用户确认效果**
  - 给用户看 `out/redesign/v2-detail` 里 7 个页签的截图，并告诉用户可以直接在浏览器里打开 `/portal/projects/prj_demo` 查看。
  - 用户确认后再做 Task 6–9。

### Task 6: 创建方案

**Files:** Modify `src/pages/ProjectNew.tsx`

- [ ] **Step 1: 实现**
  - 用 `<PageHeader width="page">`：标题、说明沿用原文；`children` 放浅色 antd `Steps`。
  - 去掉 `.page-title`、`.page-sub`。
  - 表单卡片标题改用 `hudTitle`。
  - 右侧「AI 将生成」卡片改成浅色卡片，按钮不变。
- [ ] **Step 2: 验证**
  Run: `npm test`，然后跑 `npm run smoke`
  Expected: 全部通过；创建 → 填入示例资料 → 生成方案 → 跳过，整段走通。
- [ ] **检查点**：不提交。

### Task 7: 案例库、案例详情、矢量封面、首页五步与案例区

**Files:**
- Create: `public/cases/single-case-palletizing.svg`、`public/cases/mixed-sku-palletizing.svg`（浅色底蓝色线稿，1200×760）
- Modify: `src/data/cases.ts`：两个案例的 `cover` 改为 `/portal/cases/<id>.svg`
- Modify: `src/pages/Cases.tsx`：`PageHeader` 加 3 个统计，`CaseCard` 改新样式
- Modify: `src/pages/CaseDetail.tsx`：`PageHeader`；`hasOip=false` 时卡片显示封面图和说明
- Modify: `src/pages/home/StepsSection.tsx`、`src/global.css`（`.wf-*`）
  - 去掉网格、扫描线、四角括号、深色画框、脉冲读数，换成浅色样式；
  - 文案「投资驾驶舱」改为「投资测算」，「融资驾驶舱」改为「融资方案」。
- Modify: `src/pages/Home.tsx`：「典型案例」标题用 `hudTitle`
- Regenerate: `public/home/step-4.jpg`、`public/home/step-5.jpg`（`node scripts/capture-home-steps.mjs`）
- Test: `src/App.test.tsx`、`src/pages/CaseDetail.test.tsx`、`src/pages/Home.test.tsx`

- [ ] **Step 1: 写失败测试**
  ```tsx
  // App.test.tsx
  test('案例库统计：6 个案例、4 个含 3D 运行、3 个含仿真实测，无「素材整理中」', () => {
    at('/cases'); const t = document.querySelector('.page-header')!.textContent!
    expect(t).toMatch(/案例\D*6/); expect(t).toMatch(/含 3D 运行\D*4/); expect(t).toMatch(/仿真实测\D*3/)
    expect(document.body.textContent).not.toContain('素材整理中')
  })
  // CaseDetail.test.tsx
  test('无素材案例：显示矢量封面与说明', () => {
    // /cases/single-case-palletizing：h1「单箱抓取双工位码垛」；img alt 含标题、src 含 /portal/cases/single-case-palletizing.svg
    // 文字含「工艺示意图，2D / 3D 场景待接入」，不含「素材整理中」
  })
  // Home.test.tsx
  test('五步流程文案：投资测算、融资方案，不再出现驾驶舱', () => { /* 文字含「投资测算」「融资方案」，不含「驾驶舱」 */ })
  ```
- [ ] **Step 2: 运行，确认失败**
  Run: `npx vitest run src/App.test.tsx src/pages/CaseDetail.test.tsx src/pages/Home.test.tsx`
  Expected: 新增项 FAIL。
- [ ] **Step 3: 实现**，然后重启开发服务器，跑 `node scripts/capture-home-steps.mjs` 重新截取配图。
- [ ] **Step 4: 验证**
  Run: `npm test`，然后跑 `npm run smoke`
  Expected: 全部通过。肉眼检查新截的 `step-4.jpg`、`step-5.jpg`，画面应是新版指标卡。
- [ ] **检查点**：不提交。

### Task 8: 我的方案

**Files:**
- Modify: `src/pages/project/projectSummary.ts`：`progress.quote` 没有记录时的状态从 `'todo'` 改为 `'unsaved'`，`StepState` 增加 `'unsaved'`
- Modify: `src/pages/Projects.tsx`
- Create: `src/pages/Projects.test.tsx`

**Interfaces:**
- Consumes: `PageHeader`、`summarizeProject`、`StepState = 'done' | 'stale' | 'todo' | 'unsaved'`。

- [ ] **Step 1: 写失败测试**
  ```tsx
  test('统计：方案总数、已完成测算、平均静态回收期 2.33、总投资合计 199.46', async () => { /* 路由 /projects，带 ii.session */ })
  test('方案卡片：名称链接、三个数字、进度「设计方案已完成产出测算已完成投资测算已完成」、三个操作按钮', …)
  test('未保存报价的方案：卡片照常显示总投资，进度显示「未保存」', async () => {
    // ii.projects 中 prj_demo 的 quotes 置空；卡片含「199.46」，进度条含「未保存」
  })
  // projectSummary.test.ts：「没有测算与报价」那一项的 progress 改为 { design: 'done', takt: 'todo', quote: 'unsaved' }
  ```
- [ ] **Step 2: 运行，确认失败**
  Run: `npx vitest run src/pages/Projects.test.tsx src/pages/project/projectSummary.test.ts`
  Expected: FAIL。
- [ ] **Step 3: 实现**（按 spec §5.3⑥）
- [ ] **Step 4: 验证**
  Run: `npm test`
  Expected: 全部通过。
- [ ] **检查点**：不提交。

### Task 9: 全站验收

- [ ] **Step 1: 跑全部检查**
  Run: `npm run typecheck && npm test && npm run build`，然后重启开发服务器，跑 `npm run smoke` 和 `node scripts/capture-pages.mjs out/redesign/v2-after`
  Expected:
  - 全部通过。
  - 量测：`canvas2d ≥ 677`，`canvas3d ≥ 624`，`fixedTop ≤ 100`，`overflow1280 = []`。
  - 打包：`grep -l echarts dist/assets/index-*.js` 无输出；ECharts 分块 gzip 后 ≤ 250 KB，用 `gzip -9c <分块> | wc -c` 量。
- [ ] **Step 2: 对照 spec §6 检查截图**
  - 除首页首屏、能力带、登录页外，没有深色大块、发光、网格；
  - 页面没有「演示」字样。
- [ ] **Step 3: 收尾**
  - 按 executing-plans 做一次整体终审。
  - 向用户汇报：改动、测试与冒烟结果、截图位置、我替用户做的决定。按用户规则，等用户要求后再提交。
