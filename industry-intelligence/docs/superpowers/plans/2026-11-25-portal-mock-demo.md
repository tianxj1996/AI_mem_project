# 门户 Mock 版演示（里程碑 1）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用 Mock 内容把门户全部页面搭出来，方案详情内嵌 OIP 码垛 Demo，并能一键播放。

**Architecture:** 仓库根目录放一个 Vite + React 单页门户，`base: '/portal/'`。门户开发服务器把 `/portal/` 以外的所有路径代理到本地 OIP 开发服务器（:5173），这样同源 iframe 可以通过 `window.__oip` 控制 3D。所有「后端」能力是一层基于 `localStorage` 的模拟异步接口，产出计算是真实规则。

**Tech Stack:** Node ≥ 24、Vite 8、React 19、TypeScript、Ant Design 6 + @ant-design/icons、react-router 7、Vitest 5 + jsdom、playwright-core（驱动本机 Google Chrome，用于导出场景与冒烟截图）。

**Spec:** `docs/superpowers/specs/2026-11-25-portal-demo-design.md`

**本里程碑范围（用户 2026-11-25 调整）：** 页面全用 Mock 内容，3D 能播放。暂缓：OIP 节拍实测（先用 `OIP_DEMO_TAKT` 假设值，页面标「演示假设，待 OIP 实测」）、概念方案与待补字段、测算前后对比、快照与实时场景比对、2D 上传图底图。

## Global Constraints

- OIP 路径：环境变量 `OIP_DIR`，默认 `../Open-Industry-Project`。**不修改 OIP 任何文件。**
- 端口：OIP `5173`（`--strictPort`），门户 `5180`（`strictPort`）。演示入口 `http://localhost:5180/portal/`。
- 门户所有响应带 `Cross-Origin-Opener-Policy: same-origin`、`Cross-Origin-Embedder-Policy: require-corp`、`Cross-Origin-Resource-Policy: same-origin`。
- 门户资源全部本地化，不引用任何外部 CDN、字体或图片 URL（COEP 会拦截，也要能断网演示）。
- 3D iframe 地址：`/app/?scene=demo&hook&present=1`（展示模式）；完整编辑器模式去掉 `&present=1`。
- 只有 `src/oip/oipBridge.ts` 可以访问 `window.__oip`。
- 预置账号 `admin` / `admin123`，登录页明示「演示账号」。关闭注册。
- 所有模拟内容标「演示」：案例标「演示案例」，AI 结果标「AI 设计结果（演示）」，假设值标「演示假设」。
- UI 全中文，Ant Design `ConfigProvider` 使用 `zh_CN`。目标环境：桌面 Chrome，宽度 ≥ 1440px。

## Review Focus

1. **OIP 未启动或还在加载**：3D 页在 30 秒内显示「3D 引擎加载中」，超时后显示启动提示卡片和「重试」，不能白屏。由 Task 2 的 `waitReady` 返回 `'timeout'` 和 Task 7 的兜底卡片负责。
2. **在 `run()` 之前就点了「播放」，或 Start 脉冲在程序挂载前被拒**：`play()` 要重试 `forcePlcValue('Start','TRUE')`，直到返回 `null`（最多 5 秒），然后释放。由 Task 2 的冒烟验证负责。
3. **刷新或直接打开登录后才能访问的地址**：先跳到登录页，登录后回到原地址（含 `/portal` 前缀下的完整路径）。由 Task 4 的路由守卫测试负责。
4. **节拍输入为空或为 0**：对应工序显示「待填写」，整线不出数，不能出现 `Infinity` 或 `NaN`。由 Task 3 的测试负责。
5. **切换页签后回到 3D**：iframe 不能重新加载，正在播放的不能被打断。由 Task 7 负责：Tabs 首次进入才渲染，之后不销毁。

---

## File Structure

```
package.json / tsconfig.json / vite.config.ts / index.html
scripts/dev.mjs                 一键启动 OIP + 门户
scripts/export-oip-scene.mjs    导出 OIP Demo 场景快照与 3D 封面截图
scripts/smoke.mjs               端到端冒烟 + 截图
src/main.tsx                    入口（ConfigProvider、Router）
src/App.tsx                     路由表
src/layout/PortalLayout.tsx     顶栏导航、登录状态
src/auth/RequireAuth.tsx        路由守卫
src/services/api.ts             模拟接口（会话、项目、版本、节拍、测算）
src/services/storage.ts         KV 存储抽象（localStorage / 内存）
src/domain/throughput.ts        产出计算（真实规则）
src/data/oip-demo-scene.json    OIP 场景快照（脚本生成）
src/data/devices.ts             关键设备映射
src/data/designMock.ts          AI 设计结果 Mock 内容
src/data/cases.ts               演示案例
src/data/seed.ts                种子方案
src/oip/oipBridge.ts            唯一访问 window.__oip 的适配层
src/oip/OipViewer.tsx           iframe + 就绪/兜底
src/components/Plan2D.tsx       SVG 平面图
src/pages/Home.tsx  Cases.tsx  CaseDetail.tsx  Login.tsx  Projects.tsx  ProjectNew.tsx
src/pages/project/ProjectDetail.tsx  DesignTab.tsx  Layout2DTab.tsx  Viewer3DTab.tsx  TaktTab.tsx  VersionsTab.tsx
public/cases/oip-demo.png       3D 封面（脚本生成）
```

---

### Task 1: 工程骨架、同源代理、一键启动

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `scripts/dev.mjs`, `src/main.tsx`, `src/App.tsx`（先只有一个占位首页）, `.gitignore`（`node_modules`、`dist`、`out`）

**Interfaces:**
- Produces: `npm run dev`（启动两个服务）、`npm test`（vitest run）、`npm run export-scene`、`npm run smoke`

- [ ] **Step 1: 初始化依赖**

`npm i react react-dom antd @ant-design/icons react-router@^7`；`npm i -D vite @vitejs/plugin-react typescript @types/react @types/react-dom vitest jsdom playwright-core`。

- [ ] **Step 2: 写 `vite.config.ts`**

- `base: '/portal/'`，`server: { port: 5180, strictPort: true, headers: COI }`，`preview` 同样带上 headers。
- `server.proxy`：键为 `'^/(?!portal(/|$)).*'`，target 为 `http://localhost:5173`，`ws: true`。
- 一个 `configureServer` 插件（返回前置中间件）：`req.url === '/'` 时 302 到 `/portal/`。
- `test: { environment: 'jsdom' }`。

- [ ] **Step 3: 写 `scripts/dev.mjs`**

用 `child_process.spawn` 起两个进程：在 `OIP_DIR` 下执行 `npx vite --port 5173 --strictPort`，在本仓库执行 `npx vite`。两路输出都加 `[oip]`、`[portal]` 前缀；任一进程退出时结束另一个；启动前检查 `OIP_DIR/node_modules` 是否存在，不存在就打印 `请先在 OIP 目录执行 npm ci` 并退出（退出码 1）。

- [ ] **Step 4: 验证代理与响应头**

运行 `npm run dev`（后台），然后：
- `curl -sI http://localhost:5180/` → `302`，`location: /portal/`
- `curl -sI http://localhost:5180/portal/` → `200`，并带 `cross-origin-embedder-policy: require-corp`
- `curl -s http://localhost:5180/app/ | head -c 400` → 返回 OIP 编辑器的 HTML

---

### Task 2: OIP 场景快照与 oipBridge（技术验证）

**Files:**
- Create: `scripts/export-oip-scene.mjs`, `src/data/oip-demo-scene.json`, `public/cases/oip-demo.png`, `src/oip/oipBridge.ts`, `src/oip/OipViewer.tsx`, `src/data/devices.ts`
- Modify: `src/App.tsx`（临时路由 `/dev/oip`，Task 9 后删除）

**Interfaces:**
- Produces:
```ts
// src/oip/oipBridge.ts
export interface OipPart { id: string; name: string; type: string; packageId?: string; parentId?: string;
  position: [number, number, number]; rotationY: number; params: Record<string, number | string | boolean> }
export type OipStatus = 'ready' | 'no-hook' | 'timeout'
export interface OipBridge {
  waitReady(timeoutMs?: number): Promise<OipStatus>   // 默认 30000
  play(): Promise<void>                                 // run() + Start 脉冲
  stop(): void
  isRunning(): boolean                                  // store.getState().running
  select(partId: string): void                          // store.select(id) + view.focusOn([id])
  setTimeScale(scale: number): void
  onSelect(cb: (partId: string | null) => void): () => void  // 订阅 selectedIds 最后一个
}
export function createOipBridge(frame: HTMLIFrameElement): OipBridge
// src/oip/OipViewer.tsx
export function OipViewer(props: { mode: 'present' | 'editor'; reloadKey?: number;
  onBridge(bridge: OipBridge | null, status: OipStatus | 'loading'): void }): JSX.Element
// src/data/devices.ts
export type DeviceCategory = '来料输送' | '排箱移载' | '码垛机器人' | '托盘供给' | '缠膜' | '出站物流'
export interface KeyDevice { id: string; oipName: string; name: string; category: DeviceCategory; process: string; model: string }
export const KEY_DEVICES: KeyDevice[]
export const SCENE: { exportedAt: string; parts: OipPart[] }   // 读取 oip-demo-scene.json
```

- [ ] **Step 1: 写 `scripts/export-oip-scene.mjs`**

用 `playwright-core` 的 `chromium.launch({ channel: 'chrome' })` 打开 `http://localhost:5180/app/?scene=demo&hook`，等待 `window.__oip?.controller` 出现，再等 `__oip.assetsBusy` 变为空闲（如果它是函数或标志位）。读取 `__oip.controller.store.getState().scene.parts`，按 `OipPart` 结构映射：`params` 只保留标量值。写入 `src/data/oip-demo-scene.json`（`{ exportedAt, parts }`）。然后调用 `__oip.controller.run()`，等 3 秒，把 iframe 视口截图到 `public/cases/oip-demo.png`（1280×720）。

- [ ] **Step 2: 运行导出并检查**

Run: `npm run export-scene`
Expected: JSON 中零件数约 120；存在 `name` 为 `Palletizer`、`Case source`、`Pallet dispenser`、`Stretch wrapper`、`Start` 的零件；PNG 生成。

- [ ] **Step 3: 写 `src/data/devices.ts`**

按快照里的 `name` 挑 8–12 台关键设备，`id` 从快照查出后写死，`name` 写中文名。至少包含：`Case source`（来料，30 箱/min）、卸车柔性输送、排箱/链式移载、`Palletizer`（六轴码垛机器人，整层 5 箱/次）、`Pallet dispenser`、`Stretch wrapper`、至少 1 台 AGV。`model` 写 OIP 的 `packageId`。

- [ ] **Step 4: 实现 `oipBridge.ts` 与 `OipViewer.tsx`**

`play()`：先调 `controller.run()`；然后每 200 ms 尝试一次 `controller.forcePlcValue('Start', 'TRUE')`，直到返回 `null`（最多 5 秒）；300 ms 后调 `controller.releasePlcForces('Start')`。`onSelect` 订阅 `controller.store.subscribe`，只在 `selectedIds` 变化时回调。`waitReady` 轮询 `frame.contentWindow.__oip?.controller` 和 `.view`：超时返回 `'timeout'`；页面已加载但钩子缺失（20 秒后仍没有 `__oip`，而 `document.readyState === 'complete'`）返回 `'no-hook'`。`OipViewer` 的 iframe 加 `allow="cross-origin-isolated"`，宽高铺满父容器；`reloadKey` 变化时重新加载。

- [ ] **Step 5: 技术验证**

临时页 `/dev/oip`：一个 `OipViewer`，加「播放」「停止」「选中 Palletizer」三个按钮。写一段一次性脚本（可以合进 `scripts/smoke.mjs` 的第一段），打开 `http://localhost:5180/portal/dev/oip`，依次检查：
- 门户页 `window.crossOriginIsolated === true`；
- 点「播放」后 5 秒内 iframe 里 `store.getState().running === true`，10 秒后截图能看到线体在动；
- 点「选中 Palletizer」后 `selectedIds` 包含 Palletizer 的 id。

**如果 Start 脉冲不能让线体动起来**：先改用 `writePlcValue`，再试 `togglePlcBit`，把最终可用的写法记进 `oipBridge.ts` 的注释。**如果 HMR 的 WebSocket 冲突**导致 iframe 反复刷新：把代理改成 `ws: false`。

---

### Task 3: 产出计算

**Files:**
- Create: `src/domain/throughput.ts`, `src/domain/throughput.test.ts`

**Interfaces:**
- Produces:
```ts
export interface TaktInput {
  infeedPerMin?: number; beltSpeed?: number; pitchMm?: number
  robotCycleS?: number; casesPerCycle?: number
  casesPerPallet?: number; palletChangeS?: number; palletChangeBlocks?: boolean
  wrapCycleS?: number; wrapParallel?: boolean
  shiftHours?: number; availability?: number /* 0–1 */; shiftsPerDay?: number
}
export type StageKey = 'infeed' | 'conveyor' | 'palletizing' | 'palletChange' | 'wrap'
export interface StageResult { key: StageKey; label: string; casesPerHour: number | null; missing: (keyof TaktInput)[]; isBottleneck: boolean }
export interface ThroughputResult {
  stages: StageResult[]; complete: boolean
  casesPerHour: number | null; palletsPerHour: number | null; casesPerShift: number | null; casesPerDay: number | null
  stationCycleS: number | null; bottleneck: StageKey[]; assumptions: string[]
}
export function computeThroughput(input: TaktInput): ThroughputResult
export const OIP_DEMO_TAKT: TaktInput  // { infeedPerMin: 30, robotCycleS: 20, casesPerCycle: 5, casesPerPallet: 15, palletChangeS: 30, palletChangeBlocks: true, wrapCycleS: 45, wrapParallel: true, shiftHours: 8, availability: 0.9 }
```

规则以 spec 5.7 为准。补充三条：
- 值为 `undefined`、`≤ 0` 或 `NaN` 都算缺失。
- `palletizing` 的 label：停等时为「码垛与换托」，不停等时为「码垛」，缠膜不能并行时为「码垛、换托与缠膜」。
- `casesPerShift`、`casesPerDay` 用 `Math.round`。`wrapCycleS` 缺失时没有 `wrap` 工序，`assumptions` 里加「缠膜/出站能力视为足够」。`assumptions` 始终包含「简化估算：未计有限缓冲、重启、缺料与堵塞」。

- [ ] **Step 1: 写失败测试**（`doc` 为架构说明的试算数据：`{ infeedPerMin: 12, robotCycleS: 6, casesPerCycle: 1, casesPerPallet: 40, palletChangeS: 60, palletChangeBlocks: true, shiftHours: 8, availability: 0.9 }`）

```ts
test('文档试算', () => { const r = computeThroughput(doc)
  expect(r.stationCycleS).toBe(300); expect(r.casesPerHour).toBe(480); expect(r.palletsPerHour).toBe(12)
  expect(r.bottleneck).toEqual(['palletizing']); expect(r.stages.find(s => s.key === 'palletizing')!.label).toBe('码垛与换托')
  expect(r.casesPerShift).toBe(3456) })
test('来料成为瓶颈', () => { const r = computeThroughput({ ...doc, infeedPerMin: 6 })
  expect(r.casesPerHour).toBe(360); expect(r.bottleneck).toEqual(['infeed']) })
test('缺失循环时间', () => { const r = computeThroughput({ ...doc, robotCycleS: undefined })
  expect(r.complete).toBe(false); expect(r.casesPerHour).toBeNull()
  expect(r.stages.find(s => s.key === 'palletizing')!.missing).toContain('robotCycleS') })
test('为 0 也算缺失且无 Infinity', () => { const r = computeThroughput({ ...doc, robotCycleS: 0 })
  expect(r.complete).toBe(false); expect(JSON.stringify(r)).not.toMatch(/Infinity|NaN/) })
test('不停等换托', () => { const r = computeThroughput({ ...doc, palletChangeBlocks: false })
  const cap = (k: StageKey) => r.stages.find(s => s.key === k)!.casesPerHour
  expect(cap('palletizing')).toBe(600); expect(cap('palletChange')).toBe(2400); expect(cap('infeed')).toBe(720)
  expect(r.casesPerHour).toBe(600); expect(r.bottleneck).toEqual(['palletizing']) })
test('输送能力与来料取小', () => { const r = computeThroughput({ ...doc, beltSpeed: 0.5, pitchMm: 500 })
  expect(r.stages.find(s => s.key === 'conveyor')!.casesPerHour).toBe(3600) })
test('每日产量', () => { expect(computeThroughput({ ...doc, shiftsPerDay: 2 }).casesPerDay).toBe(6912) })
test('OIP Demo 默认值快照', () => { const r = computeThroughput(OIP_DEMO_TAKT)
  expect(r.casesPerHour).toBe(600); expect(r.palletsPerHour).toBe(40); expect(r.casesPerShift).toBe(4320)
  expect(r.bottleneck).toEqual(['palletizing']) })
```

- [ ] **Step 2:** `npx vitest run src/domain` → FAIL（模块不存在）
- [ ] **Step 3:** 实现 `computeThroughput` 和 `OIP_DEMO_TAKT`
- [ ] **Step 4:** `npx vitest run src/domain` → 8 个用例全部 PASS

---

### Task 4: 模拟接口、会话与路由骨架

**Files:**
- Create: `src/services/storage.ts`, `src/services/api.ts`, `src/services/api.test.ts`, `src/data/seed.ts`, `src/data/designMock.ts`, `src/auth/RequireAuth.tsx`, `src/auth/RequireAuth.test.tsx`, `src/layout/PortalLayout.tsx`
- Modify: `src/App.tsx`（完整路由表，页面先用占位组件）, `src/main.tsx`

**Interfaces:**
- Consumes: Task 3 的 `TaktInput`、`ThroughputResult`、`computeThroughput`、`OIP_DEMO_TAKT`
- Produces:
```ts
// storage.ts
export interface KV { get(k: string): string | null; set(k: string, v: string): void; remove(k: string): void }
export const browserKV: KV; export function memoryKV(): KV
// api.ts
export interface Session { username: string; displayName: string }
export interface ProjectInput { name: string; drawingFile?: { name: string; size: number }; area: number; scale?: string
  obstacles?: string; infeedLocation: string; outfeedLocation: string; conveyorWidthMm?: number; dockHeightMm?: number
  caseSize: string; caseWeightKg?: number; palletSize: string; pattern: string; gripper: string; targetPerHour?: number }
export interface DesignVersion { version: number; createdAt: string; input: ProjectInput; note: string }
export interface CalcRecord { id: string; at: string; designVersion: number; input: TaktInput; result: ThroughputResult }
export interface Project { id: string; name: string; status: 'done'; createdAt: string; updatedAt: string
  versions: DesignVersion[]; takt: TaktInput; calcs: CalcRecord[] }
export const SAMPLE_INPUT: ProjectInput   // 「填入示例资料」，数值与 OIP Demo 一致：箱 600×400 mm、托盘 1200×1000 mm、3 层垛型、整层真空吸盘
export function createApi(kv: KV, delayMs?: number): Api   // 测试用 memoryKV、delayMs 为 0
export const api: Api                                      // browserKV，delayMs 为 300
export interface Api {
  login(u: string, p: string): Promise<Session>   // 账号或密码不对时抛 Error('账号或密码错误')
  logout(): Promise<void>; session(): Session | null
  listProjects(): Promise<Project[]>; getProject(id: string): Promise<Project | null>
  createProject(input: ProjectInput): Promise<Project>          // 生成 v1，takt 设为 OIP_DEMO_TAKT
  regenerate(id: string, input: ProjectInput): Promise<Project> // 追加新版本
  saveTakt(id: string, takt: TaktInput): Promise<Project>      // 计算并追加一条 CalcRecord
  resetDemoData(): void
}
// designMock.ts
export const DEMO_DESIGN: { summary: string; steps: { name: string; deviceIds: string[]; desc: string }[]
  flow: string[]; basis: string[]; pending: string[] }   // 内容按 spec 5.3 的 OIP 工艺写
// RequireAuth.tsx
export function RequireAuth(props: { children: ReactNode }): JSX.Element  // 未登录时跳到 /login?redirect=<原路径+查询>
```
存储键：`ii.session`、`ii.projects`。首次读取时如果为空，就写入 `seed.ts` 里的一个示例方案：「华东物流中心 · 末端码垛线」，含 v1 和一条测算。

- [ ] **Step 1: 写失败测试 `api.test.ts`**：账号或密码错误时抛错；`admin/admin123` 登录后 `session()` 不为空；首次 `listProjects()` 返回 1 个种子方案；`createProject(SAMPLE_INPUT)` 返回的方案 `versions.length === 1`、`calcs.length === 0`；`saveTakt` 之后 `calcs.length === 1`，且 `result.casesPerHour === 600`；`regenerate` 之后 `versions.length === 2`。
- [ ] **Step 2: 写失败测试 `RequireAuth.test.tsx`**：用 `MemoryRouter` 打开 `/projects/p1?tab=3d`，未登录时渲染登录路由，且 `redirect` 参数为 `/projects/p1?tab=3d`。
- [ ] **Step 3:** `npx vitest run src/services src/auth` → FAIL
- [ ] **Step 4: 实现上述文件。** 路由：`/`、`/cases`、`/cases/:id`、`/login`、`/projects`、`/projects/new`、`/projects/:id`（`?tab=design|2d|3d|takt|versions`），router 的 `basename` 设为 `'/portal'`。`PortalLayout` 的顶栏放 Logo「工业智能一体化平台」、首页、演示案例、我的方案（登录后显示）、「创建方案」按钮、登录/用户菜单（菜单里有退出、重置演示数据）。
- [ ] **Step 5:** `npx vitest run` → 全部 PASS

---

### Task 5: 公开页面（首页、案例、登录）

**Files:**
- Create: `src/pages/Home.tsx`, `src/pages/Cases.tsx`, `src/pages/CaseDetail.tsx`, `src/pages/Login.tsx`, `src/data/cases.ts`

**Interfaces:**
- Consumes: `api.login`、`KEY_DEVICES`、`SCENE`、`computeThroughput(OIP_DEMO_TAKT)`、Task 6 的 `Plan2D`（CaseDetail 用；如果 Task 6 还没完成，先留占位）
- Produces: `export interface DemoCase { id: string; title: string; warehouse: string; areaM2: number; process: string; cover: string; hasOip: boolean }`、`export const CASES: DemoCase[]`（3 个，第 1 个 `hasOip: true`，封面用 `/portal/cases/oip-demo.png`；另外 2 个封面用本地 CSS 渐变加图标）

- [ ] **Step 1: 首页**：首屏标题、一期场景说明、「创建方案」主按钮（未登录时先登录，再回到 `/projects/new`）；三步能力卡片（AI 设计流水线 / AI 生成 2D 与 3D / 节拍与产出）；演示案例区；「规划中」能力条（设备报价、经济性测算、融资方案）。
- [ ] **Step 2: 案例列表与详情**：列表卡片显示封面、适用仓库、参考面积、工艺描述，以及「演示案例」角标。`hasOip` 的案例详情显示 2D 平面图，加一个「查看 3D 演示」按钮（展开 `OipViewer`，展示模式），以及产出示例（标「演示案例」）。
- [ ] **Step 3: 登录页**：提示「演示账号 admin / admin123」，不提供注册；登录成功后跳到 `redirect` 参数，没有就跳 `/projects`。
- [ ] **Step 4: 验证**：`npx tsc --noEmit` 无错误；浏览器依次打开 `/portal/`、`/portal/cases`、`/portal/cases/<第1个id>`、`/portal/login`，控制台无报错。

---

### Task 6: 创建方案、我的方案、2D 平面图组件

**Files:**
- Create: `src/pages/ProjectNew.tsx`, `src/pages/Projects.tsx`, `src/components/Plan2D.tsx`, `src/components/Plan2D.test.ts`

**Interfaces:**
- Consumes: `api.createProject`、`api.listProjects`、`SAMPLE_INPUT`、`SCENE`、`KEY_DEVICES`
- Produces:
```ts
export function partRect(p: OipPart): { cx: number; cz: number; w: number; d: number; deg: number }  // 纯函数，单独测试
export function Plan2D(props: { parts: OipPart[]; keyDeviceIds: string[]; selectedId: string | null; onSelect(id: string): void }): JSX.Element
```

- [ ] **Step 1: 写失败测试 `Plan2D.test.ts`**：`partRect({ ...p, position: [2, 0, 3], rotationY: Math.PI / 2, params: { length: 4, width: 1 } })` 返回 `cx: 2`、`cz: 3`、`w: 4`、`d: 1`、`deg: -90`；没有 `length`/`width` 参数时 `w` 和 `d` 都是 `0.4`。
- [ ] **Step 2:** `npx vitest run src/components` → FAIL
- [ ] **Step 3: 实现。** 俯视映射：SVG x = 世界 X，SVG y = 世界 Z，旋转角 `deg = -rotationY × 180/π`（OIP 中 rotationY 为正表示俯视逆时针，SVG 中角度为正表示顺时针）。跳过 `type` 为 `group`、`building`、`annotation` 的零件。所有零件包围盒外扩 1 m 作为厂房边界。货物类零件（`packageId` 为 `oip.box`、`oip.pallet`、`oip.unit-load`）不画。关键设备高亮，并在旁边标中文名。来料和出站处画箭头。支持滚轮缩放和拖拽平移，选中时描边加粗。
- [ ] **Step 4:** `npx vitest run src/components` → PASS
- [ ] **Step 5: 创建方案页**：用 Ant Design 的 `Form` 分三个分组（厂房空间 / 进出接口 / 码垛需求）。上传组件只记录文件名和大小（`beforeUpload` 返回 `false`）。「填入示例资料」按钮。「生成方案」后弹出生成过程：用 `Steps` 依次走 6 个阶段（图纸解析 → 场地与物流识别 → 工艺模板选择 → 设备选型 → 布局计算 → 约束校核），每阶段约 1.5 秒，配逐条出现的分析文字，可「跳过」。结束后调用 `createProject`，跳到 `/projects/:id?tab=design`。
- [ ] **Step 6: 我的方案页**：表格列为名称、状态、当前版本、上次测算（箱/班）、更新时间、操作（打开）；右上角放「创建方案」。
- [ ] **Step 7: 验证**：`npx tsc --noEmit` 通过；手动走一遍：登录 → 创建方案 → 填入示例 → 生成 → 跳到详情页。

---

### Task 7: 方案详情（设计 / 2D / 3D / 节拍与产出 / 版本）

**Files:**
- Create: `src/pages/project/ProjectDetail.tsx`, `DesignTab.tsx`, `Layout2DTab.tsx`, `Viewer3DTab.tsx`, `TaktTab.tsx`, `VersionsTab.tsx`

**Interfaces:**
- Consumes: `api.getProject`、`api.saveTakt`、`api.regenerate`、`DEMO_DESIGN`、`KEY_DEVICES`、`SCENE`、`Plan2D`、`OipViewer`、`OipBridge`、`computeThroughput`
- Produces: `ProjectDetail` 持有 `selectedDeviceId` 和 `bridge`，通过 props 传给各页签。页签与 URL 的 `?tab=` 双向同步。

- [ ] **Step 1: 详情外壳**：顶部显示方案名、当前版本 `vN`、「AI 设计结果（演示）」标签，以及「修改资料重新生成」（回到表单并带入当前输入，生成后调用 `regenerate`）。`Tabs` 使用默认的懒渲染且不销毁（**不要**设置 `destroyOnHidden`），保证 3D iframe 只加载一次。
- [ ] **Step 2: 设计方案页签**：概要、工艺步骤（`Steps` 或 `Timeline`，每步列出关联设备，点击设备跳到 2D 并选中）、物料流向、设备清单表（ID / 名称 / 类别 / 位置 x,z / 朝向°/ 型号）、布局依据、待确认项。
- [ ] **Step 3: 2D 页签**：左侧 `Plan2D`，右侧设备面板（ID、类别、所属工序、位置、朝向，以及「在 3D 中定位」「设置节拍」按钮）。「在 3D 中定位」= 切到 3D 页签，然后调用 `bridge.select(id)`。
- [ ] **Step 4: 3D 页签**：左侧关键设备列表，点击调用 `bridge.select`；中间 `OipViewer`；顶部工具条有「播放」「停止」、倍率选择（0.5×/1×/2×，调用 `setTimeScale`，存入 `localStorage` 键 `ii.timeScale`）、「完整编辑器」开关（切换时提示「此处修改仅用于体验，不会保存到方案」）、「恢复 Demo」（`reloadKey + 1`）、状态标签（加载中 / 就绪 / 运行中 / 未就绪）。超时或缺少钩子时显示兜底卡片：说明、启动命令 `npm run dev`、「重试」。标注「演示配置：动作按 OIP Demo 默认参数播放」。`bridge.onSelect` 回写 `selectedDeviceId`。
- [ ] **Step 5: 节拍与产出页签**：按 5 个配置对象分组的参数表单，每项显示单位、默认值来源（「演示假设，待 OIP 实测」或「用户填写」）、待填写状态。「计算」调用 `saveTakt`；「采用演示默认值」填入 `OIP_DEMO_TAKT`。结果区：统计卡片（箱/h、托/h、箱/班，以及有每日班次时的箱/日）；目标产量、理论产能、预计产量三个字段；工序明细表（瓶颈行高亮）；假设清单；最后计算时间。
- [ ] **Step 6: 版本记录页签**：用时间线列出每个方案版本（输入摘要、生成时间、说明）和该版本下的测算记录（时间、箱/h、箱/班）。
- [ ] **Step 7: 验证**：`npx tsc --noEmit` 通过；手动检查：在 2D 点 Palletizer → 「在 3D 中定位」→ 3D 镜头飞到机器人；点播放后线体运动；切到节拍页签再切回来，3D 仍在运行。

---

### Task 8: 端到端冒烟与截图

**Files:**
- Create: `scripts/smoke.mjs`
- Modify: `src/App.tsx`（删除 `/dev/oip`）

- [ ] **Step 1: 写 `scripts/smoke.mjs`**：用 playwright-core 驱动 Chrome，窗口 1440×900，依次执行：打开 `/portal/` → 点「创建方案」→ 登录 `admin/admin123` → 断言回到 `/portal/projects/new` → 填入示例资料 → 生成（点「跳过」）→ 断言 URL 匹配 `/projects/.+tab=design` → 打开 2D 页签并点关键设备 → 打开 3D 页签，等待「就绪」→ 点播放，断言 iframe 中 `store.getState().running === true` → 打开节拍页签并点「计算」，断言页面出现「600」→ 打开 `/portal/projects` 和 `/portal/cases`。每一步截图保存到 `out/shots/NN-<name>.png`；收集 `pageerror` 和 `console.error`，有任何一条就以退出码 1 结束。
- [ ] **Step 2: 运行**：在 `npm run dev` 运行的前提下执行 `npm run smoke` → 退出码 0，`out/shots/` 下有约 10 张截图。
- [ ] **Step 3: 全量检查**：`npx vitest run` 全部 PASS，`npx tsc --noEmit` 无错误，`npx vite build` 成功。
