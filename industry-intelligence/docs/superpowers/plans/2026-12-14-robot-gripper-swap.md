# 码垛机器人与抓手更换型号 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在「设计方案」里更换码垛机器人本体和整层抓手的型号；价格、节拍、产出、回收期随之变化，3D 中机器人换色、抓手换造型。

**Architecture:**
- 候选型号放在 `src/data/equipmentOptions.ts`，选型存在 `QuoteParams.equipment`。
- `pricedItems` 一处套用选型价，所有下游自动一致。
- `api.saveEquipment` 一次保存选型、节拍和测算记录。
- 3D 在 OIP 内置场景就绪后，读出实时场景和 PLC 程序，加入机器人变体模型包，再用 `enterDemoSession` 换入。

**Tech Stack:** React 19、antd 6、Vitest + RTL、playwright-core（实机验证）。

**Spec:** docs/superpowers/specs/2026-12-14-robot-gripper-swap-design.md

## Global Constraints

- 只有 `010101010001`（码垛机器人本体）和 `010101020001`（整层抓手）可更换。
- 候选数值严格按 spec 的表格：
  - r180：320,000，20 s，180 kg
  - r210：395,000，16 s，210 kg，`#1f6feb`，150 °/s
  - r130：248,000，24 s，130 kg，`#16a34a`，100 °/s
  - gv：60,000，+0 s，70 kg
  - gc：48,000，+2 s，95 kg，`#f5b301`
- 新增候选的价格依据为「估算价」；gc 的备注为「参照南京夹板式 45,000」。
- 原配型号的名称、规格、单价、价格依据、备注与 `DEMO_QUOTE_ITEMS` 完全一致。
- 未更换时所有数字与现在一致，现有测试的期望值不改。
- 不改 OIP；页面不出现「演示」字样；说明文字用中文。
- 手机宽度（≤ 767px）下能完成更换，不横向溢出。
- 不提交（用户要求时才提交）。

**Plan decision**：
- 每个候选有 `name`（清单名称）和 `label`（型号简称）两个字段。
- 机器人各型号的 `name` 都是「码垛机器人本体」，型号体现在 `label` 和 `spec`。
- 抓手的 `name` 随型号变化：「整层真空吸盘抓手」或「整层夹板式抓手」。
- 这样既满足 spec「原配与现有清单一致」，名称也不会出现「码垛机器人本体」与「六轴码垛机器人」混用的情况。
- 说明文字统一为：`更换码垛机器人本体：六轴 180 kg 级 → 高速六轴 210 kg 级`、`更换整层抓手：整层真空吸盘 → 整层夹板式`，多项用「；」连接。

## Review Focus

- 更换后再恢复原配：所有数字回到原值。已保存为 `{ robot: 'r180', gripper: 'gv' }` 的数据，与没有 `equipment` 字段的旧数据比较时，不报「参数已修改」。（测试：Task 1、Task 4）
- 存储里出现未知型号 ID（如 `r999`）：按原配处理，不报错。（测试：Task 1）
- 更换时「投资与报价」有未保存的草稿：草稿里的其他改动保留，只同步型号，并清掉该项调价。（测试：Task 4）
- 最新产出测算属于旧方案版本（「需重算」）时更换：不新增测算记录，「需重算」标记保留。（测试：Task 2）
- 3D 实时场景里找不到六轴机器人包或 `pt_160`（OIP 版本变化）：结果为 `failed`，不报错，3D 保持原样并提示。（测试：Task 5）

---

### Task 1: 候选型号与计价

**Files:**
- Create: `src/data/equipmentOptions.ts`
- Modify: `src/domain/quote.ts`（`QuoteParams`）、`src/data/demoQuote.ts`（`PricedItem`、`pricedItems`）
- Test: `src/data/equipmentOptions.test.ts`（新）、`src/data/demoQuote.test.ts`

**Interfaces — Produces:**
```ts
// src/domain/quote.ts
QuoteParams.equipment?: { robot?: string; gripper?: string }
// src/data/equipmentOptions.ts
export const ROBOT_CODE = '010101010001'; export const GRIPPER_CODE = '010101020001'
export type SwapKind = 'robot' | 'gripper'
export const SWAP_TITLE: Record<SwapKind, string>   // { robot: '码垛机器人本体', gripper: '整层抓手' }
interface OptionBase { id: string; name: string; label: string; spec: string; unitPrice: number; basis: PriceBasis; basisNote?: string; original: boolean }
export interface RobotOption extends OptionBase { payloadKg: number; cycleS: number; armColor: string | null; jointSpeed: number }
export interface GripperOption extends OptionBase { weightKg: number; extraCycleS: number; tool: 'vacuum' | 'gripper'; paintColor: string | null }
export const ROBOT_OPTIONS: RobotOption[]     // r180（原配）, r210, r130
export const GRIPPER_OPTIONS: GripperOption[] // gv（原配）, gc
export interface EquipmentChoice { robot: RobotOption; gripper: GripperOption }
export type EquipmentIds = { robot: string; gripper: string }
export function resolveEquipment(e: QuoteParams['equipment']): EquipmentChoice   // 缺省或未知 ID → 原配
export function equipmentIds(c: EquipmentChoice): EquipmentIds
export function isOriginalChoice(c: EquipmentChoice): boolean
export function modelCycleS(c: EquipmentChoice): number                          // robot.cycleS + gripper.extraCycleS
export function payloadCheck(c: EquipmentChoice, casesPerCycle?: number, caseWeightKg?: number): { ok: boolean; neededKg: number; ratedKg: number } // 缺省 5 箱、10 kg
// src/data/demoQuote.ts
export type PricedItem = QuoteItem & { refPrice: number; adjusted: boolean; swap?: { kind: SwapKind; optionId: string; original: boolean } }
```
- 原配的 r180 / gv 字段值直接写死，不从 `demoQuote` 引入，避免循环依赖。一致性由测试保证。
- label：r180「六轴 180 kg 级」、r210「高速六轴 210 kg 级」、r130「经济型六轴 130 kg 级」、gv「整层真空吸盘」、gc「整层夹板式」。
- spec：r210「六轴，210 kg 级，高速型」、r130「六轴，130 kg 级，经济型」、gc「两侧夹板，一次夹一层」。
- r180 / gv 的 spec 沿用清单原值。

- [ ] **测试** `equipmentOptions.test.ts`：
  - `original options match the quote list`：两项的原配 `name/spec/unitPrice/basis/basisNote` 都等于 `DEMO_QUOTE_ITEMS` 中对应编码的值。
  - `new options are estimates`：r210、r130、gc 的 `basis === '估算价'`；gc 的 `basisNote` 含 `45,000`。
  - `resolveEquipment falls back to original`：
    - `undefined` → r180 / gv
    - `{ robot: 'r210' }` → r210 / gv
    - `{ robot: 'r999', gripper: 'gc' }` → r180 / gc
  - `modelCycleS`：r180+gv → 20；r210+gc → 18；r130+gv → 24。
  - `payloadCheck`：
    - r130+gc → `{ ok: false, neededKg: 145, ratedKg: 130 }`
    - r130+gv → `ok: true`，`neededKg: 120`
    - r180+gv 传 `(5, 30)` → `ok: false`，`neededKg: 220`
    - 不传箱数和箱重时，与传 `(5, 10)` 的结果相同
- [ ] **测试** `demoQuote.test.ts` 追加：
  - `equipment choice replaces robot price and flows into totals`：
    - `evaluateDemoQuote({ ...DEFAULT_QUOTE_PARAMS, equipment: { robot: 'r210' } }, calc(20))` 的 `engineering` 为 1744930。
    - 机器人行 `unitPrice === refPrice === 395000`，`adjusted === false`，`basis === '估算价'`。
    - 机器人行 `swap` 为 `{ kind: 'robot', optionId: 'r210', original: false }`。
  - `manual price is relative to the chosen model`：
    - r210 且 `unitPrices[ROBOT_CODE] = 395000` → `adjusted === false`。
    - 改为 400000 → `adjusted === true`，`refPrice === 395000`。
  - `gripper swap changes item name`：`equipment: { gripper: 'gc' }` → 抓手行 `name === '整层夹板式抓手'`，`unitPrice === 48000`；`engineering` 为 1657930。
  - `no equipment keeps today's list`：`pricedItems(DEFAULT_QUOTE_PARAMS)` 机器人行 `swap.original === true`，其余 32 行没有 `swap`；`engineering` 仍为 1669930。
- [ ] 运行 `npx vitest run src/data/equipmentOptions.test.ts src/data/demoQuote.test.ts`，期望 FAIL（模块不存在）。
- [ ] 实现上述接口。`pricedItems` 先按选型替换 `name/spec/unitPrice/basis/basisNote` 作为参考价，再套 `unitPrices`。
- [ ] 再次运行，期望 PASS；`npm test` 全绿（现有期望值不变）。

### Task 2: 保存接口

**Files:** Modify `src/services/api.ts`；Test `src/services/api.test.ts`

**Interfaces:**
- Consumes：Task 1 的 `resolveEquipment`、`modelCycleS`、`payloadCheck`、`equipmentIds`、`SWAP_TITLE`、`ROBOT_CODE`、`GRIPPER_CODE`。
- Produces:
  - `CalcRecord.note?: string`、`QuoteRecord.note?: string`
  - `makeQuoteRecord(p, params, id, at, note?: string)`
  - `Api.saveEquipment(id: string, next: EquipmentIds): Promise<Project>`
  - `export function usableCalc(p: Pick<Project, 'versions' | 'calcs'>): CalcRecord | undefined`：最新一条属于当前方案版本且结果完整时返回它。Task 3 的预览也用它。

**`saveEquipment` 规则**（对照 spec「规则」一节）：
1. 与当前选型相同：不写任何东西，返回原项目。
2. 负载校验：变化项的新型号不是原配，且新组合的 `payloadCheck(choice, takt.casesPerCycle, 当前版本 input.caseWeightKg)` 不通过时，抛错 `负载不足：需 X kg，额定 Y kg`。
3. 写入 `quoteParams.equipment = next`（存完整 ID），删除变化项的 `unitPrices` 键。
4. 若 `takt.robotCycleS === modelCycleS(旧)`：改为 `modelCycleS(新)`；有 `usableCalc` 时，再追加测算记录（`note` 为说明文字）。
5. 追加报价测算记录（`note` 同上）。

- [ ] **测试**：
  - `saveEquipment r210 on seed`：
    - `quoteParams.equipment` 为 `{ robot: 'r210', gripper: 'gv' }`；`takt.robotCycleS` 为 16。
    - 测算记录 +1：`note === '更换码垛机器人本体：六轴 180 kg 级 → 高速六轴 210 kg 级'`，`result.casesPerHour === 692.31`。
    - 报价测算记录 +1：`note` 同上，`Math.round(summary.totalInvestment) === 2080784`，`replaced === 12`。
  - `manual cycle is kept`：先 `saveTakt` 把 `robotCycleS` 改为 22，再更换为 r210：`takt.robotCycleS === 22`；测算记录数不变；报价测算记录 +1。
  - `clears only the swapped item's manual price`：先 `saveQuote` 保存 `unitPrices: { [ROBOT_CODE]: 400000, '010105030001': 0 }`，更换后只剩 `'010105030001'`。
  - `no usable calc adds no calc record`：`createProject(SAMPLE_INPUT)` 后更换：`takt.robotCycleS === 16`，`calcs.length === 0`，报价测算记录的 `replaced === null`。
  - `stale calc keeps 需重算`：种子数据先 `regenerate`（生成 v2）再更换：`calcs.length` 仍为 1，且最后一条的 `designVersion === 1`。
  - `restore original`：先更换为 r210，再换回 r180 / gv：最后一条报价 `Math.round(totalInvestment) === 1994580`，`takt.robotCycleS === 20`。
  - `same choice is a no-op`：与当前相同时，记录数都不变。
  - `overloaded new option is rejected, original is always allowed`：
    - 当前 r180+gc，更换为 r130 时抛错，错误信息含「负载不足」。
    - 当前版本箱重设为 30（`regenerate`）后，从 r210 换回原配 r180 不抛错。
- [ ] 运行 `npx vitest run src/services/api.test.ts`，期望新用例 FAIL。
- [ ] 实现。
- [ ] 再次运行，期望 PASS。

### Task 3: 设计方案 · 更换入口、弹窗与预览

**Files:**
- Create: `src/pages/project/swapPreview.ts`、`src/pages/project/swapPreview.test.ts`、`src/pages/project/SwapModal.tsx`
- Modify: `src/pages/project/DesignTab.tsx`；Test `src/pages/project/DesignTab.test.tsx`

**Interfaces:**
- Consumes：Task 1（选型数据、`PricedItem.swap`）、Task 2（`api.saveEquipment`、`usableCalc`）。
- Produces:
  - `interface SwapSnapshot { totalInvestment: number | null; casesPerHour: number | null; staticPayback: number | null }`
  - `previewSwap(project: Project, base: QuoteParams, next: EquipmentIds): { before: SwapSnapshot; after: SwapSnapshot; cycleFollows: boolean; hasUsableCalc: boolean }`
    - `base` 为 `ctx.quoteDraft ?? { ...DEFAULT_QUOTE_PARAMS, ...project.quoteParams }`，与页头同源。
    - `before`：用 `evaluateDemoQuote(base, 最后一条测算)` 和 `computeThroughput(project.takt)` 计算。
    - `after`：模拟 Task 2 保存后的状态计算。
  - `SwapModal({ ctx, kind, open, onClose })`

- [ ] **测试** `swapPreview.test.ts`（种子项目）：
  - 换 r210：
    - 总投资 `before` 1994580 → `after` 2080784（四舍五入）。
    - 产能 600 → 692.31。
    - 回收期 2.33 → 1.98（保留两位）。
    - `cycleFollows === true`。
  - 节拍抓放周期为 22：`after.casesPerHour === 562.5`，`cycleFollows === false`。
  - 项目没有测算记录：`before` 和 `after` 的 `staticPayback` 都是 null，`hasUsableCalc === false`；产能 600 → 692.31。
  - `base` 带 `unitPrices[ROBOT_CODE] = 400000`：`after.totalInvestment` 仍为 2080784（该项调价被清掉）。
- [ ] **测试** `DesignTab.test.tsx` 追加：
  - `swappable rows show 原配 and a 更换 button`：
    - 有按钮 `更换码垛机器人本体`、`更换整层真空吸盘抓手`（aria-label），各 1 个；文字含「原配」。
    - 「更换」按钮总共只有这 2 个。
  - `swapped project shows 已更换 and the model price`：
    - `quoteParams.equipment = { robot: 'r210' }`。
    - 文字含「已更换」「高速六轴 210 kg 级」「395,000」，参考价合计为 `1,744,930`。
  - `modal previews and saves`：
    - 种子项目点「更换码垛机器人本体」，选「高速六轴 210 kg 级」。
    - 弹窗文字含 `199.46`、`208.08`、`600`、`692`、`2.33`、`1.98`。
    - `vi.spyOn(api, 'saveEquipment').mockResolvedValue(p)`，点「确认更换」后，期望以 `(seed.id, { robot: 'r210', gripper: 'gv' })` 调用，且调用 `ctx.setProject(p)`。
  - `overloaded option is disabled with a reason`：`equipment = { gripper: 'gc' }` 时打开机器人弹窗，「经济型六轴 130 kg 级」不可选，文字含「负载不足：需 145 kg，额定 130 kg」。
  - `original stays selectable when overloaded`：
    - `equipment = { robot: 'r210' }`，最新版本 `caseWeightKg = 30`。
    - 弹窗中原配 r180 可选，同时显示负载不足警告；r130 不可选。
    - 清单的机器人行显示「负载不足」。
- [ ] 运行这两个测试文件，期望 FAIL。
- [ ] 实现：
  - 负载校验一律用 `payloadCheck(choice, project.takt.casesPerCycle, 最新版本 input.caseWeightKg)`，与 Task 2 同源。
  - 清单两行：名称旁显示「原配」或「已更换」标签，以及「更换」按钮。当前组合负载不足时显示「负载不足」标签，悬停可见原因。
  - 弹窗：
    - 候选列表：label、spec、负载或自重、周期、单价、与当前的差价、3D 颜色色块（`null` 显示「原色」）、「原配」「当前」标签。
    - 底部预览。没有可用测算时，回收期显示「—」，并提示「先在节拍与产出中计算产出」。
    - 「确认更换」：选中当前型号时禁用。保存后 `ctx.setProject`，提示 `已更换为「label」：项目总投资 a → b 万元`。`cycleFollows` 为 false 时，追加「；抓放周期为手动值 X s，未随型号更新」。
  - 手机宽度下弹窗内容单列，不横向溢出。
- [ ] 再次运行，期望 PASS。

### Task 4: 投资与报价、节拍与产出、版本记录

**Files:**
- Modify: `src/pages/project/QuoteTab.tsx`、`src/pages/project/QuoteParts.tsx`、`src/pages/project/TaktTab.tsx`、`src/pages/project/VersionsTab.tsx`
- Test: `src/pages/project/QuoteTab.test.tsx`、`src/pages/project/TaktTab.test.tsx`（新）、`src/pages/project/VersionsTab.test.tsx`（新）

**Interfaces:** Consumes Task 1–2。Produces 无新接口。

- [ ] **测试** `QuoteTab.test.tsx` 追加：
  - `swapped model shows in items and totals`：`quoteParams.equipment = { robot: 'r210' }`，`quoteView: 'items'`；文字含 `208.08`、`395,000`、`型号在设计方案中更换`。
  - `restored original is not dirty against old data`：
    - 先渲染没有 `equipment` 的种子项目。
    - 再 `rerender` 同 id 的项目，`quoteParams.equipment = { robot: 'r180', gripper: 'gv' }`。
    - 不含「参数已修改，尚未保存」。
  - `swap keeps other draft edits and drops the swapped item override`：
    - 先把「人均年人工成本」改为 120000，「码垛机器人本体 单价」改为 400000。
    - 再 `rerender` 项目，`quoteParams = { ...seed.quoteParams, equipment: { robot: 'r210', gripper: 'gv' } }`。
    - 人工成本输入框仍为 120000。
    - 机器人单价输入框显示 `395,000`，该行没有「已调整」。
    - 仍显示「参数已修改，尚未保存」。
- [ ] **测试** `TaktTab.test.tsx`：
  - `original project keeps 默认值`：种子项目抓放周期旁为「默认值」，没有「按所选型号」。
  - `swapped project shows 按所选型号 with breakdown`：
    - `equipment = { robot: 'r210' }`，`takt.robotCycleS = 16`，标签为「按所选型号」。
    - 悬停浮出 `高速六轴 210 kg 级 16 s + 整层真空吸盘 0 s`。
  - `manual cycle shows the model value`：`robotCycleS = 22` 且为 r210 时，文字含「用户填写」和「型号值 16 s」。
  - `restore defaults uses the model cycle`：r210 且周期为 22 时，点「恢复默认值」，周期输入框为 16。
  - `saved takt change syncs the form`：
    - 未修改表单时，`rerender` 让 `takt.robotCycleS` 变为 16，输入框显示 16。
    - 表单里改过「每托箱数」且周期仍为 20 时，`rerender`（r180→r210，`takt.robotCycleS` 16）后，周期为 16，「每托箱数」保留修改值。
- [ ] **测试** `VersionsTab.test.tsx`：测算记录和报价测算记录带 `note` 时，文字含该说明；没有 `note` 时不多出内容。
- [ ] 运行这三个文件，期望 FAIL。
- [ ] 实现：
  - **QuoteTab**：
    - `paramsKey` 纳入 `equipmentIds(resolveEquipment(p.equipment))`。
    - `project.quoteParams.equipment` 变化时（不含首次渲染），把草稿的 `equipment` 同步为已保存的值，并删除变化项的 `unitPrices` 键。
  - **ItemsCard**：`swap` 行在名称下加小字「型号在设计方案中更换」。
  - **TaktTab**：
    - 来源标签按 spec 规则显示。
    - 「恢复默认值」用 `{ ...OIP_DEMO_TAKT, robotCycleS: modelCycleS(choice) }`。
    - `project.takt` 变化时：表单未修改，则同步为已保存值；表单已修改，只在表单周期等于旧型号值时替换为新型号值。
  - **VersionsTab**：在测算时间后显示 `note` 标签。
- [ ] 再次运行，期望 PASS；`npm test` 全绿。

### Task 5: 3D 机器人变体

**Files:**
- Create: `src/oip/robotVariant.ts`、`src/oip/robotVariant.test.ts`
- Modify: `src/oip/oipBridge.ts`、`src/oip/OipViewer.tsx`、`src/pages/project/Viewer3DTab.tsx`
- Test: `src/oip/oipBridge.test.ts`、`src/oip/OipViewer.test.tsx`

**Interfaces:**
- Consumes：Task 1 的 `EquipmentChoice`、`isOriginalChoice`、`resolveEquipment`、`equipmentIds`。
- Produces:
  - `OipBridge.currentScene(): { scene: unknown; program: string } | null`：深拷贝实时 store 的 `scene`（含 `packages`）和 `stProgram`；没有钩子或程序时返回 null。
  - `loadScene(scene, program, opts?: { focusIds?; timeoutMs?; keepStart?: boolean; keepCamera?: boolean })`：
    - `keepStart` 为 true 时，换入后播放仍按 Start。
    - `keepCamera` 为 true 时不调用 `focusOn`。
  - `srgbToLinear(hex: string): [number, number, number]`
  - `buildRobotVariantScene(scene: unknown, choice: EquipmentChoice): { scene: unknown; packageId: string } | null`
    - 场景里缺 `oip.six-axis-robot` 包或 `pt_160` 时返回 null。
    - 不修改入参。
  - `applyEquipment3D(bridge: OipBridge, choice: EquipmentChoice): Promise<'skipped' | 'applied' | 'failed'>`
  - `OipViewer` 新增 `prepare?: (bridge: OipBridge) => Promise<void>`：就绪后、交出控制桥前执行，期间保持加载遮罩；抛错不影响就绪。
    - `prepare` 加入加载 effect 的依赖，「完整编辑器」切换和「恢复默认」重新加载时都会再执行一次。

**变体规则**：
- 包 ID 为 `ii.six-axis-robot.${robot}-${gripper}`。
- 机械臂材质（原 ID `sixaxis`）换成新 ID `sixaxis-${robot}`，并同步改 `geometry.links[].shape.material`：
  - `armColor` 为 null：保留 `albedo/orm`。
  - 否则为 `{ color: srgbToLinear(armColor), metalness: 0.2, roughness: 0.45 }`。
- `paintColor` 不为 null 时，`eoatPaint.color` 改为 `srgbToLinear(paintColor)`。
- `pt_160`：`packageId` 改为变体包；`params.tool` 按抓手设置；`params.speed` 按 `jointSpeed` 设置；其余参数保留。
- `applyEquipment3D` 的流程：
  1. 原配直接返回 `skipped`。
  2. 调 `currentScene` 并生成变体，任一为 null 返回 `failed`。
  3. 调 `loadScene(…, { keepStart: true, keepCamera: true })`，不是 `'ready'` 返回 `failed`。
  4. 再读 `currentScene`，确认 `pt_160.packageId` 是变体包，否则返回 `failed`。
  5. 返回 `applied`。

- [ ] **测试** `robotVariant.test.ts`：
  - **夹具**：
    - 最小场景：`packages` 里有 `oip.six-axis-robot`，材质为 `sixaxis`（albedo/orm）、`eoatPaint`；`geometry.links` 两段引用 `sixaxis`，一段为 frame。另有一个 `oip.shape` 包。
    - `parts` 里有 `pt_160`（`params: { tool: 'vacuum', speed: 120, scale: 1.7 }`）和 `pt_161`。
  - `srgbToLinear`：`#ffffff` → `[1,1,1]`；`#000000` → `[0,0,0]`；`#1f6feb` 各分量约为 `[0.0137, 0.159, 0.831]`（`toBeCloseTo(…, 3)`）。
  - `r210 + gv`：
    - 新包 ID 为 `ii.six-axis-robot.r210-gv`，原包不变。
    - 两段 link 引用 `sixaxis-r210`，该材质有 `color`、没有 `albedo`。
    - `eoatPaint` 颜色不变。
    - `pt_160` 的 `packageId` 为变体包，`speed` 为 150，`tool` 为 vacuum，`scale` 为 1.7。
    - 入参场景未被修改（深相等于原夹具）。
  - `r180 + gc`：机械臂材质 ID 为 `sixaxis-r180`，保留 `albedo/orm`；`eoatPaint.color` 为 `srgbToLinear('#f5b301')`；`tool` 为 gripper。
  - `missing robot package or pt_160 → null`。
  - `applyEquipment3D`（fake bridge）：
    - 原配 → `skipped`，且 `loadScene` 未调用。
    - 正常 → `applied`，`loadScene` 收到 `keepStart: true`、`keepCamera: true`。
    - `currentScene` 返回 null → `failed`。
    - `loadScene` 返回 `'timeout'` → `failed`。
    - 换入后 `pt_160` 仍是原包 → `failed`。
- [ ] **测试** `oipBridge.test.ts` 追加：
  - `currentScene returns a deep copy of scene and program`：修改返回值不影响 fake store。
  - 没有 `stProgram` 时返回 null。
  - `loadScene keepStart keeps pressing Start`：载入后 `play()` 仍调用 `forcePlcValue('Start', 'TRUE')`。
  - `keepCamera skips focusOn`。
- [ ] **测试** `OipViewer.test.tsx` 追加：
  - `prepare runs after ready and before handing over the bridge`：`prepare` 未 resolve 时仍显示加载遮罩，`onBridge` 未收到 ready。
  - `prepare failure still hands over the bridge`：`prepare` reject 后，`onBridge` 收到 `(bridge, 'ready')`。
- [ ] 运行这三个文件，期望 FAIL。
- [ ] 实现上述接口，并接入 Viewer3DTab：
  - `OipViewer` 加 `key={选型键}`，选型变化时重新加载内置场景。
  - `prepare` 用 `useCallback` 依赖选型键，内部调用 `applyEquipment3D` 并记录结果。
  - 结果为 `failed` 时，在状态旁显示「3D 未能体现所选型号」。
  - 结果为 `applied` 时，底部说明改为「动作节拍按所选型号近似播放」。
  - 选中 `pt_160` 的信息卡增加一行「型号」：`${robot.label} · ${gripper.label}`。
- [ ] 再次运行，期望 PASS；`npm test` 全绿。

### Task 6: 回归与实机验证

- [ ] `npm test` 全绿；`npm run build` 通过。
- [ ] `node scripts/check-mobile.mjs <截图目录>`：期望「全部通过」。平板宽度的两条提示（投资与报价 808、融资与贷款 854）原本就有。
- [ ] `node scripts/capture-pages.mjs <截图目录>`：期望指标不变（canvas2d 798、canvas3d 745、fixedTop 103、overflow1280 []）。
- [ ] 临时 playwright 脚本（放在 `scripts/zz_tmp_*.mjs`，用完删除）：
  1. 登录后进入 `prj_demo` 的设计方案，点「更换码垛机器人本体」，选「高速六轴 210 kg 级」，确认。页头总投资变为 208.08 万元。
  2. 切到 3D，等就绪：
     - iframe 内 `__oip.controller.store.getState().scene.parts` 中 `pt_160` 的 `packageId` 为 `ii.six-axis-robot.r210-gv`。
     - 页面含「动作节拍按所选型号近似播放」。
  3. 点「播放」，30 s 后 `running === true`，截图确认机器人为蓝色并在码垛。
  4. 换回原配后，3D 中 `pt_160.packageId` 为 `oip.six-axis-robot`，总投资回到 199.46 万元。
  5. 弹窗在 1440 和 390 宽度下各截一张图，查看布局。
- [ ] 截图人工查看；结束后用「重置数据」或脚本恢复种子数据。
