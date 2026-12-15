# 演示案例 · 路线方案 A/B/C 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `docs/` 下三个 .oip 路线方案做成三个独立演示案例，每个案例都有 2D、3D、仿真实测产出，并能在同车间方案之间互相跳转。

**Architecture:**
- **数据：** 导入脚本把 .oip 的场景和 PLC 程序提取成 JSON，`routeCases.ts` 把它们转换成门户的零件数据和案例配置。
- **3D：** 沿用现有 OIP iframe，桥新增 `loadScene`，用 OIP 的临时演示会话载入场景。
- **2D：** `Plan2D` 补画弯道、显示大件形状，并支持按案例传入物流箭头。
- **页面：** `CaseDetail` 按案例类型选择数据。
- **封面与实测：** 截图脚本截取 3D 封面，同时测出单托周期。

**Tech Stack:** React 19、TypeScript、Ant Design 6、react-router 7、Vitest 4 + jsdom + @testing-library/react、playwright-core（系统 Chrome）。

**Spec:** `docs/superpowers/specs/2026-11-27-oip-route-cases-design.md`（已确认）

## Global Constraints

**范围与依赖**
- 不修改 OIP（`../Open-Industry-Project`）任何文件。
- 不新增 npm 依赖。
- **不执行 git commit / push，除非用户明确要求。** 本计划没有提交步骤，每个任务完成后在 ledger 记录。

**接入方式**
- 3D 载入只用 `__oip.store.enterDemoSession(scene, program, { bank: false, controller: null })`。
- 不调用 OIP 的导入项目，不写 OIP 存储。

**案例数据**
- 案例 id：`food-cell-a`、`food-cell-b`、`food-cell-c`；分组：`food-cell`。
- 文案用词：页面标注「演示案例」；产出标注「仿真实测」，不写「理论」。

**开发服务器**
- 后台开发服务器的文件监听会失效。
- 运行冒烟或截图脚本前，先重启：`pkill -f "scripts/dev.mjs"; pkill -f vite; nohup npm run dev:lan > out/dev.log 2>&1 &`，等待 :5180 返回 200。

## Review Focus

1. **同车间跳转：** 在 A 的详情页加载 3D 后，点「同车间其他路线方案」里的 B。页面应完整切换到 B：3D 回到「加载 3D 演示」按钮，2D 选中被清空，不残留 A 的状态。（Task 5 测试）
2. **OIP 缺少场景载入接口：** 没有 `store.enterDemoSession` 时，显示「加载超时」遮罩，不能露出内置演示的场景。（Task 3、Task 4 测试）
3. **场景还没换入就点播放：** 场景换入完成之前不交出控制桥，播放控件保持不可用。（Task 4 测试）
4. **超时后点「重试」：** 重试时重新载入场景，不能停在内置演示。（Task 4 测试）
5. **标注零件：** 标注（`type: 'annotation'`）不参与 3D 框选，也不参与 2D 绘制与边界计算。（Task 2、Task 3 测试）

---

### Task 1: Plan2D 支持弯道、大件形状、案例箭头

**Files:**
- Modify: `src/components/Plan2D.tsx`
- Test: `src/components/Plan2D.test.ts`

**Interfaces:**
- Produces:
  - `export interface FlowArrow { from: [number, number]; to: [number, number]; text: string }`：坐标为世界 X、Z，单位 m。
  - Plan2D 新增可选属性 `flows?: FlowArrow[]`。不传时画原有的「来料」「入库」两个 FlowMark；传了就只画传入的箭头，文字放在箭头中点上方 0.5 m。
  - `partRect` 对 `oip.curved-conveyor`、`oip.curved-roller-conveyor` 返回覆盖整个扇区的方形：
    - 外半径 `ro = innerRadius + width`，`innerRadius` 缺省为 1。
    - 方形边长 `w = d = ro`。
    - 方形中心 = 零件位置 + 局部偏移 `(ro/2, −ro/2)` 按 `deg` 旋转后的结果。
    - 旋转公式：`(ox·cosA − oz·sinA, ox·sinA + oz·cosA)`，其中 `A = deg·π/180`。

- [ ] **Step 1: 写失败测试**，追加到 `Plan2D.test.ts`：

```ts
const curve = (rotationY: number): OipPart => ({ ...base, packageId: 'oip.curved-roller-conveyor', position: [11.25, 0.7, -3.35], rotationY, params: { innerRadius: 1, width: 1.5 } })

test('弯道按 90° 扇区取外接方形（rotationY = 0：从 −Z 扫到 +X）', () => {
  expect(partRect(curve(0))).toEqual({ cx: 12.5, cz: -4.6, w: 2.5, d: 2.5, deg: 0 })
})
test('弯道随 rotationY 旋转（−π/2：扇区在 +X、+Z 象限）', () => {
  expect(partRect(curve(-Math.PI / 2))).toEqual({ cx: 12.5, cz: -2.1, w: 2.5, d: 2.5, deg: 90 })
})
// 渲染类测试沿用文件末尾的动态 import 写法
test('弯道画成扇形路径', async () => { /* render Plan2D({ parts: [curve(0)] }) → container.querySelector('[data-curve]') 存在 */ })
test('占地 ≥ 0.2 m² 的形状画出，小形状不画', async () => {
  /* parts: oip.shape「机器人钢筋混凝土基础」1.25×1.25 与 oip.shape「3D 结构光视觉相机」0.145×0.105
     → 所有 <title> 文本中有前者、没有后者 */
})
test('发箱器、移除器默认不画，作为关键设备时画出', async () => {
  /* oip.despawner「叉车取走」：无 keyDeviceIds 时 title 中没有；keyDeviceIds=['d'] 时有 */
})
test('关键设备不在门户设备表中时，标签用零件自身名称', async () => {
  /* part id 'k' 名称「埃斯顿四轴码垛机器人」、keyDeviceIds=['k'] → getByText('埃斯顿四轴码垛机器人') */
})
test('传入 flows 时画案例箭头，不画默认的来料/入库', async () => {
  /* flows=[{ from:[0,0], to:[3,0], text:'出垛' }] → 有「出垛」，没有「入库」；不传 flows → 有「来料」「入库」 */
})
```

- [ ] **Step 2: 运行，确认失败**

运行：`npx vitest run src/components/Plan2D.test.ts`
预期：新增 7 个测试失败（弯道矩形不对，没有 `data-curve`、`flows` 等）。

- [ ] **Step 3: 实现**

在 `Plan2D.tsx` 中改以下几处：

**① 扇区路径。** 弯道的 kind 为 `'conveyor'`，主体画成带 `data-curve` 属性的扇区 `<path>`：
- 局部坐标下，圆心位于方形中心偏移 `(−ro/2, +ro/2)` 处。
- 路径为 `M 0 −ro A ro ro 0 0 1 ro 0 L ri 0 A ri ri 0 0 0 0 −ri Z`，整体平移到圆心。
- 选中框沿用方形。

**② 显示规则。**
- 从 `HIDDEN` 中移除 `oip.shape`，加入 `oip.box-spawner` 和 `oip.despawner`。
- 新的判定：`drawable(p) && (关键设备 || (!HIDDEN.has(pkg) && !(pkg === 'oip.shape' && length × width < 0.2)))`。

**③ 标签与提示文字。** `label(id)` 改为：先查 `KEY_DEVICES` 的名称，查不到再用零件自身的 `name`。

**④ 物流箭头。** 新增 `flows` 属性，规则见 Interfaces。

- [ ] **Step 4: 运行，确认通过**

运行：`npx vitest run src/components/Plan2D.test.ts`
预期：全部通过。

---

### Task 2: 导入脚本与路线案例数据

**Files:**
- Create: `scripts/import-oip-cases.mjs`
- Create（脚本生成）: `src/data/cases/food-cell-a.json`、`food-cell-b.json`、`food-cell-c.json`
- Create: `src/data/cases/measured.json`，初始内容为 `{}`
- Create: `src/data/routeCases.ts`
- Test: `src/data/routeCases.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `FlowArrow`、`sceneBounds`。
- Produces（`src/data/routeCases.ts`）：

```ts
export interface RawPart { id: string; type: string; packageId?: string; parentId?: string; name?: string; position: [number, number, number]; rotationY?: number; params?: Record<string, unknown> }
export interface CaseSceneFile { source: string; name: string; scene: { version: number; parts: RawPart[] }; program: string }
export interface Measured { casesPerHour: number; palletsPerHour: number; palletCycleS: number; casesPerPallet: number; layers: number }
export interface RouteCase {
  id: string
  file: CaseSceneFile
  oip: { scene: unknown; program: string }   // 传给 OipViewer，引用稳定
  parts: OipPart[]
  keyDeviceIds: string[]
  flows: FlowArrow[]
  steps: string[]
  measured: Measured | null                   // measured.json 中没有该 id 时为 null
  areaM2: number                              // sceneBounds(parts, 1) 的面积，取整到 10
}
export function toOipParts(scene: CaseSceneFile['scene']): OipPart[]
export const ROUTE_CASES: Record<string, RouteCase>
```

**导入脚本**（`node scripts/import-oip-cases.mjs`）
- 文件对应关系：`docs/A_*.oip → food-cell-a`，B、C 同理。
- 用 `execFileSync('unzip', ['-p', file, entry])` 读取 `project.json`。
- 再按其中的 `scene` 和 `program[0]` 读取场景与程序。
- 写入 `{ source: 文件名, name: project.name, scene, program }`，JSON 缩进 1 个空格。

**`toOipParts` 规则**
- 参数只保留 number、string、boolean。
- 皮带机没有 `length`、但有 `segments` 时，`length` 取各段第 1 个元素之和。
- `rotationY` 缺省为 0，`name` 缺省为空字符串。
- 标注零件原样保留 `type: 'annotation'`，由 Plan2D 跳过。

**三个案例的公共配置**
- `keyDeviceIds`：`['infeed_cv_01', 'pick_pos_01', 'pal_robot_01', 'pallet_cv_01', 'pallet_stack_01', 'wrapper_01']`。
- `steps`：`['纸箱来料输送', '视觉定位取料', '机器人单箱码垛', '空托盘供给', '转盘缠膜', '输送出垛']`。
- `flows`：「来料」「出垛」两个箭头。坐标由实施者按各方案的 `cin_01` 起点、最后一段 `pout_*` 的终点确定。

- [ ] **Step 1: 运行导入脚本，生成三份场景 JSON**

运行：`node scripts/import-oip-cases.mjs`
预期：输出三行「✓ food-cell-x ← X_…oip（N 个零件）」，零件数分别为 67 / 6x / 7x。

- [ ] **Step 2: 写失败测试** `src/data/routeCases.test.ts`：

```ts
test('toOipParts 只保留基本类型参数，皮带机长度取 segments 之和', () => {
  const [p] = toOipParts({ version: 4, parts: [{ id: 'b', type: 'part', packageId: 'oip.belt-conveyor', position: [1, 0, 2], params: { segments: [[2, 0], [1.5, 0]], width: 0.75, waypoints: [[1]], runTag: 'FeedRun' } }] })
  expect(p).toEqual({ id: 'b', name: '', type: 'part', packageId: 'oip.belt-conveyor', parentId: undefined, position: [1, 0, 2], rotationY: 0, params: { length: 3.5, width: 0.75, runTag: 'FeedRun' } })
})
test('三个路线案例都有场景、程序与关键设备', () => {
  expect(Object.keys(ROUTE_CASES)).toEqual(['food-cell-a', 'food-cell-b', 'food-cell-c'])
  for (const r of Object.values(ROUTE_CASES)) {
    expect(r.oip.program).toContain('VAR_INPUT')
    for (const id of r.keyDeviceIds) expect(r.parts.some((p) => p.id === id), `${r.id}:${id}`).toBe(true)
    expect(r.areaM2 % 10).toBe(0)
    expect(r.areaM2).toBeGreaterThan(100)
  }
})
test('标注不参与面积计算', () => { /* 在 A 的零件中加一个远处的 annotation 后再算 sceneBounds，面积不变 */ })
```

- [ ] **Step 3: 运行，确认失败**

运行：`npx vitest run src/data/routeCases.test.ts`
预期：失败，原因是 `routeCases` 模块不存在。

- [ ] **Step 4: 实现 `src/data/routeCases.ts`**，并创建 `src/data/cases/measured.json`（内容为 `{}`）。

- [ ] **Step 5: 运行，确认通过**

运行：`npx vitest run src/data/routeCases.test.ts`
预期：全部通过。

---

### Task 3: oipBridge 载入外部场景

**Files:**
- Modify: `src/oip/oipBridge.ts`
- Test: `src/oip/oipBridge.test.ts`

**Interfaces:**
- Produces：`OipBridge.loadScene(scene: unknown, program: string, timeoutMs?: number): Promise<'ready' | 'timeout'>`，`timeoutMs` 默认为 60_000。
- `OipHook` 新增两个字段：
  - `store?: { enterDemoSession(scene: unknown, program: string, opts: { bank: boolean; controller: null }): void }`
  - `assetsBusy?: boolean | (() => boolean)`

**`loadScene` 的步骤**
1. 没有 `store.enterDemoSession` 时，立即返回 `'timeout'`。
2. 仿真正在运行时，先调用 `controller.stop()`。
3. 调用 `enterDemoSession(scene, program, { bank: false, controller: null })`。
4. 等待 300 ms，然后轮询，直到 `ready()` 成立且模型不再加载（`assetsBusy` 为假）。超过 `timeoutMs` 返回 `'timeout'`。
5. 对 `scene.parts` 中 `type !== 'annotation'` 的零件 id 调用 `view.focusOn(ids, { instant: true })`。
6. 把内部的 `startSignal` 设为 null，返回 `'ready'`。

**`play()` 的改动**
- `startSignal === null` 时只调用 `c.run()`，然后返回。
- 否则保持原有逻辑，按下 `'Start'`。

- [ ] **Step 1: 写失败测试。** 先扩展 `fakeFrame`：
  - 新增 `opts.store`（默认 true），提供记录调用的 `enterDemoSession`。
  - 新增可变的 `busy` 标志，作为 `assetsBusy` 函数的返回值。
  - `forcePlcValue` 记录调用 `force(<key>)`。
  - `focusOn` 记录收到的 id。

然后加入以下测试：

```ts
const scene = { version: 4, parts: [{ id: 'r', type: 'part' }, { id: 'n', type: 'annotation' }] }

test('loadScene 以临时会话载入场景，不持久化，并框选非标注零件', async () => {
  // 预期：calls 含 'enterDemoSession(bank:false,controller:null)'；返回 'ready'；focusOn 收到 ['r']
})
test('运行中载入场景先停止仿真', async () => {
  // set({ running: true }) → 'stop' 出现在 'enterDemoSession…' 之前
})
test('模型加载完毕才返回 ready；一直在加载则超时', async () => {
  // busy 保持 true、timeoutMs=600 → 'timeout'
})
test('OIP 没有场景载入接口时返回 timeout', async () => {
  // fakeFrame({ store: false }) → 'timeout'，且耗时 < 200 ms
})
test('载入外部场景后播放只启动仿真，不按 Start', async () => {
  // 先 loadScene，再 play() → calls 含 'run'，不含 'force(Start)'
})
test('内置演示播放仍按 Start', async () => {
  // 不调用 loadScene，直接 play() → calls 含 'force(Start)'
})
```

- [ ] **Step 2: 运行，确认失败**

运行：`npx vitest run src/oip/oipBridge.test.ts`
预期：新增测试失败，原因是 `loadScene is not a function`。

- [ ] **Step 3: 按 Interfaces 实现。**

- [ ] **Step 4: 运行，确认通过**

运行：`npx vitest run src/oip/oipBridge.test.ts`
预期：全部通过，原有 8 个测试不受影响。

---

### Task 4: OipViewer 支持传入场景

**Files:**
- Modify: `src/oip/OipViewer.tsx`
- Test: `src/oip/OipViewer.test.tsx`

**Interfaces:**
- Consumes：Task 3 的 `bridge.loadScene`。
- Produces：OipViewer 新增可选属性 `scene?: { scene: unknown; program: string }`，并把它加入 effect 依赖。

**载入流程**
- `waitReady` 返回 `'ready'` 且传了 `scene` 时：先 `await bridge.loadScene(scene.scene, scene.program)`。
  - 结果为 `'ready'`：调用 `onBridge(bridge, 'ready')`。
  - 结果为 `'timeout'`：状态设为 `'timeout'`，调用 `onBridge(null, 'timeout')`。
- 载入期间保持加载遮罩。

- [ ] **Step 1: 写失败测试**

```ts
const sceneProp = { scene: { parts: [] }, program: 'VAR_INPUT END_VAR' }
test('传入场景时先载入场景再交出控制桥', async () => {
  // fake: waitReady→'ready'，loadScene=vi.fn(async()=>'ready')
  // 预期：loadScene 以 (sceneProp.scene, sceneProp.program) 调用；之后 onBridge 收到 (bridge,'ready')
})
test('场景载入完成前保持加载遮罩，不交出控制桥', async () => {
  // loadScene 永不 resolve → 仍显示「3D 引擎加载中…」；onBridge 只收到 (null,'loading')
})
test('场景载入超时显示超时说明，重试会重新载入场景', async () => {
  // loadScene→'timeout' → 出现「3D 引擎加载超时」；点「重试」后 loadScene 调用次数为 2
})
```

- [ ] **Step 2: 运行，确认失败**

运行：`npx vitest run src/oip/OipViewer.test.tsx`
预期：新增的 3 个测试失败。

- [ ] **Step 3: 实现。**

- [ ] **Step 4: 运行，确认通过**

运行：`npx vitest run src/oip/OipViewer.test.tsx`
预期：全部通过。

---

### Task 5: 案例列表与详情页

**Files:**
- Modify: `src/data/cases.ts`
- Modify: `src/pages/CaseDetail.tsx`
- Test: `src/pages/CaseDetail.test.tsx`（新建）

**Interfaces:**
- Consumes：
  - Task 2 的 `ROUTE_CASES`、`Measured`
  - Task 1 的 Plan2D 属性 `flows`、`keyDeviceIds`
  - Task 4 的 OipViewer 属性 `scene`
- Produces：`DemoCase` 新增 `group?: string`。

**案例顺序**

`CASES` 中三个新案例插在 `layer-palletizing` 之后，最终顺序为：`layer-palletizing`、`food-cell-a`、`food-cell-b`、`food-cell-c`、`single-case-palletizing`、`mixed-sku-palletizing`。

**新案例的公共字段**
- `hasOip: true`，`group: 'food-cell'`。
- `cover: '/portal/cases/<id>.png'`。
- `tags: ['2D 布局', '3D 运行演示', '仿真实测产出']`。
- `areaM2` 取 `ROUTE_CASES[id].areaM2`。
- `capacity`：有实测数据时为 `` `仿真实测 ${casesPerHour} 箱/h` ``，没有时为 `'仿真实测'`。

**三个新案例的文案（照抄）**

| id | title | warehouse | process |
|---|---|---|---|
| food-cell-a | 箱装成品码垛单元 · 路线 A | 食品包装车间 · 南入西进，东出转南 | 纸箱自南侧来料，经皮带线转弯至取料位 → 视觉定位取料 → 四轴机器人单箱码垛（每托 2 层 × 8 箱）→ 空托盘自西侧进线 → 转盘缠膜 → 满垛向东出线，转南至叉车取货区 |
| food-cell-b | 箱装成品码垛单元 · 路线 B | 食品包装车间 · 直进直出，出口转北 | 纸箱直线来料至取料位 → 视觉定位取料 → 四轴机器人单箱码垛（每托 2 层 × 8 箱）→ 空托盘直线进线 → 转盘缠膜 → 满垛直线出线后转北至叉车取货区 |
| food-cell-c | 箱装成品码垛单元 · 路线 C | 食品包装车间 · S 弯来料，南进托盘，三弯出口 | 纸箱经 S 形弯道来料至取料位 → 视觉定位取料 → 四轴机器人单箱码垛（每托 2 层 × 8 箱）→ 空托盘自南侧进线 → 转盘缠膜 → 满垛经三处弯道出线至叉车取货区 |

**CaseDetail 的改动**
- 拆分组件：外层 `CaseDetail` 负责查找案例，内层 `<CaseBody key={c.id} c={c} />` 负责渲染。切换案例时内部状态全部重置。
- 取 `route = ROUTE_CASES[c.id]`。路线案例按以下替换数据：

  | 位置 | 路线案例使用的数据 |
  |---|---|
  | 工序标签 | `route.steps` |
  | 2D | `parts={route.parts}`、`keyDeviceIds={route.keyDeviceIds}`、`flows={route.flows}` |
  | 3D | `scene={route.oip}` |

- 产出卡片：
  - 标题：「产出示例 · 仿真实测」，并带「演示案例」标签。
  - 指标：箱/h、托/h、单托周期（s）、每托 `${casesPerPallet} 箱 · ${layers} 层`。
  - 说明文字：「按 OIP 仿真中相邻两托的完整周期（含换托）折算，节拍以源文件设定为准。」
  - `measured` 为 null 时只显示「实测数据整理中」。
- 右栏在「适用条件」之后加一张卡片「同车间其他路线方案」：
  - 列出同 `group` 的其他案例，每项为 `Link` 到 `/cases/<id>`，显示标题与 warehouse。
  - 没有分组的案例不显示这张卡片。

- [ ] **Step 1: 写失败测试。** 渲染时用 `MemoryRouter initialEntries={['/cases/food-cell-a']}` 包住 `<Routes><Route path="/cases/:id" element={<CaseDetail />} /></Routes>`，外面再套 antd `<App>`。

```ts
test('案例顺序：真实素材在前，素材整理中在后', () => {
  expect(CASES.map((c) => c.id)).toEqual(['layer-palletizing', 'food-cell-a', 'food-cell-b', 'food-cell-c', 'single-case-palletizing', 'mixed-sku-palletizing'])
})
test('路线 A 详情：工序、2D、仿真实测与同车间方案', () => {
  // 页面含「箱装成品码垛单元 · 路线 A」「视觉定位取料」「仿真实测」；
  // svg 的 title 中含「埃斯顿四轴码垛机器人」；
  // 「同车间其他路线方案」下有指向 /cases/food-cell-b 和 /cases/food-cell-c 的链接，没有指向 food-cell-a 的链接
})
test('从路线 A 跳到 B 时页面整体切换，3D 回到未加载状态', async () => {
  // 点击「加载 3D 演示」→ 点击链接「箱装成品码垛单元 · 路线 B」
  // → 标题变为路线 B，且再次出现「加载 3D 演示」按钮
  // （jsdom 中 iframe 不会就绪，只需断言按钮重新出现）
})
test('整层抓取案例不显示同车间方案，工序仍来自设计 Demo', () => {
  // /cases/layer-palletizing → 不含「同车间其他路线方案」；含 DEMO_DESIGN.steps[0].name
})
```

- [ ] **Step 2: 运行，确认失败**

运行：`npx vitest run src/pages/CaseDetail.test.tsx`
预期：失败，原因是缺少新案例与新卡片。

- [ ] **Step 3: 按 Interfaces 实现。**

- [ ] **Step 4: 运行，确认通过，并跑全量测试与类型检查**

运行：`npx vitest run src/pages/CaseDetail.test.tsx && npm test && npm run typecheck`
预期：全部通过，类型检查无错误。

---

### Task 6: 封面截图与仿真实测

**Files:**
- Create: `scripts/capture-case-covers.mjs`
- Generate: `public/cases/food-cell-{a,b,c}.png`、`src/data/cases/measured.json`

**Interfaces:**
- Produces：`measured.json` 的格式为 `{ [id]: Measured }`，由 Task 2 读取。

**每个案例的处理流程**
1. 用无头 Chrome 打开 `${PORTAL_ORIGIN ?? 'http://localhost:5180'}/app/?scene=demo&hook&present=1`，视口 1280×720，提前写入 `oip-web/language=en`。
2. 等待 hook 就绪、`.viewport-cover.ready` 出现，然后调用 `__oip.store.enterDemoSession(scene, program, { bank: false, controller: null })`。
3. 再次等待就绪且 `assetsBusy` 为假，然后对非标注零件调用 `focusOn(ids, { instant: true })`。
4. 包装 `__oip.sim.onFrame`，记录 `simTime`，并检测 `frame.tags[建垛光电零件 id].BuildEye` 从 true 变为 false 的时刻。建垛光电零件是 `params.tag === 'BuildEye'` 的那个零件。
5. 调用 `controller.setTimeScale(8)` 和 `controller.run()`。
6. `simTime ≥ 60` 时截图，保存为 `public/cases/<id>.png`。
7. 收集到两次离开即结束测量；`simTime > 900` 仍不足两次时报错退出。

**实测数值的计算**
- `palletCycleS = round1(t2 − t1)`。
- `casesPerPallet` 和 `layers` 从程序注释中按 `/(\d+) cells over (\d+) layers/` 解析。
- `casesPerHour = round(casesPerPallet × 3600 / palletCycleS)`。
- `palletsPerHour = round1(3600 / palletCycleS)`。

- [ ] **Step 1: 按 Global Constraints 重启开发服务器，然后运行**

运行：`node scripts/capture-case-covers.mjs`
预期：
- 每个案例输出一行 `✓ food-cell-x 单托周期 …s → … 箱/h`。
- 箱/h 在 200 到 600 之间。
- 生成 3 张封面图，`measured.json` 中有 3 项。

- [ ] **Step 2: 用 Read 查看三张封面。** 应能看到整条线，没有大片空地，画面里有纸箱在流动。
  - 画面不合适时调整框选（比如只框选关键设备）或截图时机，然后重跑。
  - 做过的调整在 ledger 里记一条 Ruling。

- [ ] **Step 3: 回归测试。** 有了实测数据后，案例卡片和详情页的数字随之出现。

运行：`npm test`
预期：全部通过。

---

### Task 7: 冒烟与整体验证

**Files:**
- Modify: `scripts/smoke.mjs`

在原有案例页 3D 检查之后、「退出登录拦截」检查之前，插入以下步骤：

1. 打开 `/cases/food-cell-a`，截图 `case-route-a`；断言页面文字含「同车间其他路线方案」和「仿真实测」。
2. 点击「加载 3D 演示」，按现有写法等待播放按钮可用、遮罩消失。
3. 取 `/app/` 子框架，断言 `store.getState().scene.parts` 中有 `pal_robot_01`，且零件数等于 A 的场景零件数（67）。
4. 点击「播放」，用 `waitForSelector('button:has-text("暂")', { timeout: 3000 })` 断言 3 秒内进入运行。这说明播放没有再等 Start 的 5 秒。然后断言 `running` 为真。
5. 等待 8 秒，截图 `case-route-a-3d`。
6. 点击链接「箱装成品码垛单元 · 路线 B」，`waitForURL(/food-cell-b/)`，截图 `case-route-b`。

- [ ] **Step 1: 改好脚本，重启开发服务器，然后运行**

运行：`npm run smoke`
预期：输出「冒烟通过」。

- [ ] **Step 2: 用 Read 查看 3 张新截图**（`out/shots/*case-route*`），确认 2D 弯道、3D 场景和跳转都正确。

- [ ] **Step 3: 全量验证**

运行：`npm test && npm run typecheck && npm run build`
预期：测试全部通过，类型检查无错误，构建成功。
