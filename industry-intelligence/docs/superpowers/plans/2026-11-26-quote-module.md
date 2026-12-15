# 方案详情「投资与报价」模块 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在方案详情中新增「投资与报价」页签，内容依次为：
- 总投资和工程经济指标；
- 按南京资料结构列出的 Demo 设备工程量清单；
- 资产与损耗、敏感性分析。

经济参数可调，替代人数跟随产出测算联动。

**Architecture:** 分三层，与现有「节拍与产出」页同构：
- **计算层：** 纯函数 `src/domain/quote.ts`，负责投资链、经济指标、人数推算。
- **数据层：** `src/data/demoQuote.ts`，包含 Demo 清单、固定口径、默认参数，并把它们和测算记录组合起来。
- **页面层：** 新页签 `src/pages/project/QuoteTab.tsx`。

Mock 接口增加报价参数和报价测算记录，读取旧数据时补默认值。

**Tech Stack:** 沿用现有工程：React 19、TypeScript、Ant Design 6、Vitest 4 + jsdom + @testing-library/react、playwright-core 冒烟。

**Spec:** `docs/superpowers/specs/2026-11-26-quote-module-design.md`（已确认）。前置设计见 `docs/superpowers/specs/2026-11-25-portal-demo-design.md`。

## Global Constraints

**范围与依赖**
- 不修改 OIP 任何文件。
- 不新增 npm 依赖，现金流图用 SVG 手绘。
- **不执行 git commit / push，除非用户明确要求。** 本计划因此没有提交步骤，每个任务完成后在 ledger 记录即可。

**口径与格式**
- 价格口径为不含税。含税只在总额层面换算：工程费用 × 1.13。
- 数值格式：

  | 场景 | 格式 |
  |---|---|
  | 明细表金额 | 元，取整，`toLocaleString('zh-CN')` |
  | 顶部指标金额 | 万元，保留 2 位小数 |
  | 回收期 | 保留 2 位小数 + 「年」 |
  | 百分比 | 保留 1 位小数 |

- 页面标签与文案以 spec 为准（「」内为原文）：
  - 页签名：「投资与报价」，URL 参数 `?tab=quote`；
  - 提示条：「参考价 · 待询价 · 不含税。单价参照南京项目《物料报价清单》折算，金融参数为演示假设」；
  - 状态文案：「待金融组确认」「配套项」「已手动设定 · 恢复自动」「无法回收」「超过分析期（10 年）」「待填写」；
  - 替代人数没有可用测算时：「先在『节拍与产出』完成计算，或手动填写替代人数」。

**数据兼容**
- 浏览器 localStorage 里已有的旧版 `ii.projects`（没有 `quoteParams` / `quotes`）必须能正常打开。

**验证**
- 每个任务结束前运行 `npm test`、`npm run typecheck`，全部通过。
- 最后一个任务再运行 `npm run build` 和冒烟。

## Review Focus

1. **清空某个经济参数（如年电费）：** 依赖它的量显示「待填写」，不能出现 NaN 或 Infinity；不依赖它的量照常显示，例如工程费用。→ Task 1 测试 `blank electricity`。
2. **最后一次产出测算不完整：** 例如清空了机器人循环后点了「计算产出」。此时自动替代人数不可用，不回退到更早的记录；只要手动覆盖了，就照常计算。→ Task 2 测试 `incomplete last calc`。
3. **替代人数或班制手动填 0：** 0 是有效的手动值，不能当成「未设定」而回到自动。→ Task 2 测试 `override zero`。
4. **旧版 localStorage 数据：** 打开方案不报错，报价字段补成默认值。→ Task 3 测试 `legacy project`。
5. **在节拍页重算后切回报价页：** 替代人数和回收期立即更新，不需要刷新页面。→ Task 4 测试 `follows new calc`。

---

## File Structure

```
src/domain/quote.ts            计算：投资链、经济指标、现金流、IRR、折旧、敏感性、人数推算（纯函数）
src/domain/quote.test.ts       含南京复现测试
src/data/demoQuote.ts          Demo 清单（spec 5.3）、固定口径、默认参数、evaluateDemoQuote()
src/data/demoQuote.test.ts     spec 6.1 / 6.3 的数字
src/services/api.ts            Project 扩展、QuoteRecord、saveQuote、旧数据补默认值
src/services/api.test.ts       追加用例
src/data/seed.ts               prj_demo 加一条报价测算记录
src/pages/project/QuoteTab.tsx 新页签（可在同目录拆出子组件）
src/pages/project/QuoteTab.test.tsx
src/pages/project/ProjectDetail.tsx  注册页签
src/pages/project/VersionsTab.tsx    列出报价测算记录
scripts/smoke.mjs              增加报价页断言与截图
```

---

### Task 1: 投资与经济指标计算（含南京复现）

**Files:**
- Create: `src/domain/quote.ts`
- Test: `src/domain/quote.test.ts`

**Interfaces:**
- Produces（后续任务按这些名字和类型使用）:

```ts
export type CostSection = 'equipment' | 'civil' | 'service'
export type EquipmentCategory = '机器人系统' | '输送系统' | '托盘与包装' | '厂内物流' | '检测与电控' | '安全防护'
export const EQUIPMENT_CATEGORIES: EquipmentCategory[]   // 按上面顺序
export type PriceBasis = '南京报价' | '参照南京折算' | '演示估价'
export interface QuoteItem {
  code: string; name: string; spec?: string; section: CostSection
  category?: EquipmentCategory          // section === 'equipment' 时必填
  qty: number; unit: string; unitPrice: number
  basis: PriceBasis; basisNote?: string
  bundled?: boolean                      // 配套项（场景未建模）
  robotBody?: boolean                    // 敏感性「机器人本体单价 ±10%」取这一行
  partIds: string[]                      // Demo 场景 ID，可为空
}
export interface QuoteRates {
  mgmt: number; design: number; supervision: number; insurance: number     // 费率，乘工程费用
  bidding: number; eia: number; safetyEval: number; energyEval: number     // 定额（元）
  prepBasic: number; prepPrice: number
  loanRatio: number; loanRate: number; buildYears: number
  workingCapitalRatio: number; deprecYears: number; residualRate: number; vat: number; analysisYears: number
}
export interface EconomicInput {
  replaced: number | null; laborCostPerYear?: number; maintRate?: number
  electricityPerYear?: number; softwarePerYear?: number; discountRate?: number
}
export interface CostLine { key: string; label: string; amount: number }
export interface DepreciationRow { category: EquipmentCategory | '合计'; original: number; annual: number; accumulated: number; residual: number }
export interface SensitivityRow { label: string; totalInvestment: number | null; netBenefit: number | null; staticPayback: number | null; deltaPayback: number | null }
export interface QuoteResult {
  equipment: number; civil: number; service: number; engineering: number; engineeringWithTax: number
  otherLines: CostLine[]; other: number
  prepBasic: number; prepPrice: number; prep: number; construction: number; interest: number
  maintenance: number | null; electricity: number | null; software: number | null; running: number | null
  workingCapital: number | null; totalInvestment: number | null
  laborSaving: number | null; netBenefit: number | null; roi: number | null
  staticPayback: number | null; dynamicPayback: number | null; npv: number | null; irr: number | null
  cashflows: number[] | null                 // 下标 0..analysisYears，第 0 年为 −总投资，最后一年含期末回收
  cumulative: number | null                  // cashflows 之和（含期末回收）
  cumulativeNanjing: number | null           // N × analysisYears − T
  annualDepreciation: number; depreciation: DepreciationRow[]   // 6 个类别 + 「合计」
  sensitivity: SensitivityRow[]              // 「基准」+ 6 种情景，顺序见 Step 3
}
export function computeQuote(items: QuoteItem[], rates: QuoteRates, econ: EconomicInput): QuoteResult
export function irr(cashflows: number[]): number | null
```

- [ ] **Step 1: Write the failing tests** `src/domain/quote.test.ts`

  测试文件内自带两份夹具：
  - **南京夹具：** 19 项清单。设备 14 项合计 825,450；土建 3 项（基础 8,000、木托盘 11 × 180、线缆 30,000）；服务 2 项（45,000、15,000）。机器人本体 280,000 标 `robotBody: true`。数据取自 `docs/投资估算框架-公式版.xlsx`「参数表」。
  - **口径 `RATES`：**

    ```ts
    { mgmt: .015, design: .02, supervision: .012, insurance: .003, bidding: 8000, eia: 15000, safetyEval: 12000, energyEval: 8000,
      prepBasic: .06, prepPrice: .02, loanRatio: .5, loanRate: .045, buildYears: .5,
      workingCapitalRatio: .3, deprecYears: 10, residualRate: .05, vat: .13, analysisYears: 10 }
    ```

  用例：

  ```ts
  test('reproduces Nanjing estimate', () => {
    const r = computeQuote(NANJING_ITEMS, RATES, { replaced: 12, laborCostPerYear: 100000, maintRate: .03, electricityPerYear: 35000, softwarePerYear: 12000, discountRate: .08 })
    expect(r.engineering).toBe(925430)
    expect(Math.round(r.other)).toBe(89272)
    expect(Math.round(r.prep)).toBe(81176)
    expect(Math.round(r.interest)).toBe(6164)
    expect(Math.round(r.workingCapital!)).toBe(21529)
    expect(Math.round(r.totalInvestment!)).toBe(1123571)
    expect(Math.round(r.netBenefit!)).toBe(1128237)
    expect(r.staticPayback!).toBeCloseTo(1.0, 2)
    expect(Math.round(r.annualDepreciation)).toBe(78418)
    expect(Math.round(r.engineeringWithTax)).toBe(1045736)
  })
  test('cash flow: year 0 is −T, last year adds residual + working capital', ...)
  //   cashflows.length === 11；cashflows[10] ≈ N + 825450 × .05 + W；cumulative ≈ Σ cashflows；cumulativeNanjing ≈ N × 10 − T
  test('irr solves npv = 0', () => { expect(irr([-100, ...Array(10).fill(30)])!).toBeCloseTo(0.2732, 3) })
  test('irr returns null when no sign change', () => { expect(irr([100, 10, 10])).toBeNull() })
  test('discount rate 0 → dynamic payback equals static', ...)
  //   用南京夹具、discountRate 0：dynamicPayback ≈ staticPayback（2 位小数）
  test('net benefit ≤ 0 → paybacks null, npv/irr still computed', ...)
  //   南京夹具、laborCostPerYear 1000：netBenefit < 0，staticPayback/dynamicPayback 为 null，npv 为有限负数，irr 是数或 null 但不是 NaN
  test('blank electricity → dependent values null, others intact', ...)
  //   electricityPerYear: undefined：running/workingCapital/totalInvestment/netBenefit/npv 为 null，engineering 仍为 925430，结果中没有 NaN
  test('depreciation rows: 6 categories + 合计, total annual = equipment × .95 / 10', ...)
  test('sensitivity: base + 6 rows in spec order', ...)
  //   顺序：基准、机器人本体单价 +10%、机器人本体单价 −10%、替代人数 +20%、替代人数 −20%、人均人工成本 +10%、人均人工成本 −10%
  //   南京夹具：机器人 +10% 的 totalInvestment ≈ T + 28000；替代人数 +20% 的 netBenefit ≈ 1,200,000 × 1.2 − 71,763.5；基准行 deltaPayback 为 0
  ```

- [ ] **Step 2: Run** `npx vitest run src/domain/quote.test.ts`。Expected：FAIL，提示模块不存在。

- [ ] **Step 3: Implement** `computeQuote` 和 `irr`。
  - 公式完全按 spec 5.2、5.6、5.7、5.8。
  - 「缺失」= `undefined`、`null`、非有限数或负数；0 有效。
  - 动态回收期在年内线性插值；N > 0 但 10 年内累计折现净现金流未转正时返回 `null`，页面据此显示「超过分析期」。
  - `irr` 在 [−0.99, 10] 区间二分 200 次；两端 NPV 同号时返回 `null`。
  - 敏感性各行复用同一套「T、N → 回收期」计算：机器人行只改 T（± 本体合价 × 10%）；人数行和人工成本行改 L（× 1.2 / 0.8 / 1.1 / 0.9）后重算 N。

- [ ] **Step 4: Run** `npx vitest run src/domain/quote.test.ts`。Expected：全部 PASS。随后运行 `npm test` 和 `npm run typecheck`，全部通过。

---

### Task 2: Demo 报价清单、默认参数与替代人数推算

**Files:**
- Modify: `src/domain/quote.ts`（追加人数推算）
- Create: `src/data/demoQuote.ts`
- Test: `src/data/demoQuote.test.ts`，以及在 `src/domain/quote.test.ts` 追加用例

**Interfaces:**
- Consumes：Task 1 的全部类型与 `computeQuote`；`src/data/devices.ts` 的 `partById`；`src/domain/throughput.ts` 的 `TaktInput`、`ThroughputResult`。
- Produces：

```ts
// src/domain/quote.ts
export interface QuoteParams {
  laborCostPerYear?: number; manualCasesPerHour?: number; extraRolesPerShift?: number
  shiftsOverride?: number | null; replacedOverride?: number | null
  maintRate?: number; electricityPerYear?: number; softwarePerYear?: number; discountRate?: number
}
export interface StaffingInput {
  casesPerHour: number | null; calcShifts?: number
  manualCasesPerHour?: number; extraRolesPerShift?: number; shiftsOverride?: number | null; replacedOverride?: number | null
}
export interface Staffing {
  casesPerHour: number | null; shifts: number; shiftsSource: 'manual' | 'calc' | 'default'
  palletizersPerShift: number | null; extraPerShift: number | null
  auto: number | null; replaced: number | null; manual: boolean
}
export function resolveStaffing(s: StaffingInput): Staffing

// src/data/demoQuote.ts
export const DEMO_QUOTE_ITEMS: QuoteItem[]      // spec 5.3：设备 28 项 + 土建 4 项 + 服务 2 项
export const QUOTE_RATES: QuoteRates            // 与 Task 1 测试中的 RATES 相同
export const DEFAULT_QUOTE_PARAMS: QuoteParams  // { laborCostPerYear: 100000, manualCasesPerHour: 170, extraRolesPerShift: 1, shiftsOverride: null, replacedOverride: null, maintRate: .03, electricityPerYear: 80000, softwarePerYear: 20000, discountRate: .08 }
export interface CalcLike { id: string; input: TaktInput; result: ThroughputResult }
export function evaluateDemoQuote(params: QuoteParams, lastCalc: CalcLike | undefined): { staffing: Staffing; result: QuoteResult; calcId?: string }
```

- [ ] **Step 1: Write the failing tests**

  在 `src/domain/quote.test.ts` 追加 `resolveStaffing` 的用例：

  | 用例 | 输入 | 期望 |
  |---|---|---|
  | 默认班制 | Q 600、单产 170、extra 1，无班制信息 | `palletizersPerShift` 4，`auto` 10，`shiftsSource` 'default'，`replaced` 10，`manual` false |
  | 产能 720 | Q 720 | `auto` 12 |
  | 跟随测算班制 | `calcShifts: 3` | `auto` 15，`shiftsSource` 'calc' |
  | 手动班制 | `shiftsOverride: 1` | `auto` 5，`shiftsSource` 'manual' |
  | `override zero` | `replacedOverride: 0` | `replaced` 0，`manual` true，`auto` 仍为 10 |
  | 班制填 0 | `shiftsOverride: 0` | 视为无效（班制必须 > 0），回到测算或默认班制 |
  | 无产能 | `casesPerHour: null` | `auto` 为 null，`replaced` 为 null |
  | 无产能 + 手动 | `casesPerHour: null`、`replacedOverride: 7` | `replaced` 7 |

  `src/data/demoQuote.test.ts` 的用例。`calc600` 由 `computeThroughput(OIP_DEMO_TAKT)` 构造，`calc720` 把 `robotCycleS` 改为 15。

  ```ts
  test('demo items: subtotals and shape', ...)
  //   设备 / 土建 / 服务合价分别为 1,502,950 / 66,980 / 100,000；各 28 / 4 / 2 项；code 都是 12 位数字且不重复；设备行都有 category
  test('demo items: every partId exists in the OIP scene snapshot', ...)
  //   对每个 partId，partById(id) 都不为 undefined
  test('defaults with 600 cases/h match spec 6.1', ...)
  //   engineering 1,669,930；engineeringWithTax ≈ 1,887,021；other ≈ 126,497；prep ≈ 143,714；interest ≈ 10,913；workingCapital ≈ 43,527
  //   totalInvestment ≈ 1,994,580；replaced 10；netBenefit ≈ 854,912；roi ≈ .429；staticPayback ≈ 2.33；dynamicPayback ≈ 2.69
  //   npv ≈ 3,796,914；irr ≈ .416；annualDepreciation ≈ 142,780；cumulative ≈ 6,673,209；cumulativeNanjing ≈ 6,554,535
  test('720 cases/h → 12 people, payback 1.89 / 2.14, investment unchanged', ...)
  test('labor cost 10,000 → net −45,089, paybacks null, npv −2,242,159, irr −0.412', ...)
  test('incomplete last calc → no auto staffing, no fallback', ...)
  //   lastCalc 的 result.complete 为 false：replaced 为 null，netBenefit 为 null，totalInvestment 仍约为 1,994,580，calcId 为 undefined
  //   再加 replacedOverride 8：replaced 为 8，netBenefit 不为 null
  test('no calc → calcId undefined; complete calc → calcId is its id', ...)
  ```

- [ ] **Step 2: Run** `npx vitest run src/domain src/data`。Expected：新用例 FAIL。

- [ ] **Step 3: Implement**
  - 在 `src/domain/quote.ts` 实现 `resolveStaffing`，按 spec 5.5 和 5.4 的班制规则。`manualCasesPerHour` 必须 > 0，否则 `palletizersPerShift` 为 null。
  - 在 `src/data/demoQuote.ts` 写入清单数据：
    - 逐项照抄 spec 5.3 的编码、名称、规格要点、数量、单位、单价、依据，以及配套项标记和 partIds。
    - 13 个光电传感器、7 个按钮、11 段围栏的 partIds 从 `SCENE.parts` 按 `packageId` 筛出，分别为 `oip.diffuse-sensor`、`oip.push-button`、`oip.fence`。
    - 机器人本体标 `robotBody: true`。
  - 实现 `evaluateDemoQuote`：
    - 只有 `lastCalc?.result.complete` 为真时，才取 `casesPerHour` 和 `lastCalc.input.shiftsPerDay`；
    - 用 `resolveStaffing` 得到人数，再调 `computeQuote`；
    - 用了自动人数时返回 `calcId`。

- [ ] **Step 4: Run** `npm test` 和 `npm run typecheck`。Expected：全部通过。

---

### Task 3: Mock 接口、旧数据兼容与种子

**Files:**
- Modify: `src/services/api.ts`、`src/data/seed.ts`
- Test: `src/services/api.test.ts`（追加）

**Interfaces:**
- Consumes：Task 2 的 `QuoteParams`、`DEFAULT_QUOTE_PARAMS`、`evaluateDemoQuote`。
- Produces：

```ts
export interface QuoteRecord {
  id: string; at: string; designVersion: number; calcId?: string
  params: QuoteParams; replaced: number | null
  summary: { totalInvestment: number | null; netBenefit: number | null; staticPayback: number | null; dynamicPayback: number | null; npv: number | null; irr: number | null }
}
// Project 新增字段：quoteParams: QuoteParams; quotes: QuoteRecord[]
// Api 新增：saveQuote(id: string, params: QuoteParams): Promise<Project>
```

- [ ] **Step 1: Write the failing tests**，追加到 `src/services/api.test.ts`：

  ```ts
  test('createProject starts with default quote params and no quotes', ...)
  //   quoteParams 等于 DEFAULT_QUOTE_PARAMS（toEqual），quotes 等于 []
  test('saveQuote appends a record and stores params', ...)
  //   先 saveTakt(OIP_DEMO_TAKT)，再 saveQuote(id, { ...DEFAULT_QUOTE_PARAMS, laborCostPerYear: 90000 })
  //   quotes.length 为 1；quotes[0].calcId === calcs.at(-1).id；replaced 为 10；designVersion 为 1
  //   summary.totalInvestment ≈ 1,994,580；quoteParams.laborCostPerYear 为 90000
  test('legacy project without quote fields opens with defaults', ...)
  //   直接往 memoryKV 写入一个去掉 quoteParams/quotes 的项目数组；getProject 和 listProjects 返回的项目都有 quoteParams（等于默认值）和 quotes: []
  test('seed project has one quote record (static payback ≈ 2.33)', ...)
  ```

- [ ] **Step 2: Run** `npx vitest run src/services`。Expected：新用例 FAIL。

- [ ] **Step 3: Implement**
  - 扩展类型。
  - 在 `load()` 里对每个项目补 `quoteParams ??= { ...DEFAULT_QUOTE_PARAMS }`、`quotes ??= []`。只在读出时补，不必回写。
  - `createProject` 设置默认参数和空记录。
  - `saveQuote` 调用 `evaluateDemoQuote(params, p.calcs.at(-1))`，写入记录（设计版本取当前最新版本），并更新 `quoteParams`。
  - `seed.ts` 为 `prj_demo` 生成一条报价测算记录：时间 `'2026-11-20T10:20:00.000Z'`，`id` 为 `'quote_demo'`，用默认参数和种子测算计算 summary。

- [ ] **Step 4: Run** `npm test` 和 `npm run typecheck`。Expected：全部通过。

---

### Task 4: 「投资与报价」页签、版本记录、联动

**Files:**
- Create: `src/pages/project/QuoteTab.tsx`（可在同目录拆出子组件）
- Modify: `src/pages/project/ProjectDetail.tsx`、`src/pages/project/VersionsTab.tsx`
- Test: `src/pages/project/QuoteTab.test.tsx`

**Interfaces:**
- Consumes：
  - `DetailCtx`：`project`、`setProject`、`selectedId`、`goTab(tab, deviceId?)`；
  - Task 2 的 `evaluateDemoQuote`、`DEMO_QUOTE_ITEMS`、`QUOTE_RATES`、`DEFAULT_QUOTE_PARAMS`、`EQUIPMENT_CATEGORIES`；
  - Task 3 的 `api.saveQuote`、`QuoteRecord`；
  - `KEY_DEVICES`、`keyDeviceById`。
- Produces：
  - `export function QuoteTab({ ctx }: { ctx: DetailCtx })`；
  - `TabKey` 增加 `'quote'`。

- [ ] **Step 1: Write the failing tests** `src/pages/project/QuoteTab.test.tsx`

  做法：用 `seedProjects()[0]` 构造一个最小的 `ctx` 桩，外层包一层 antd `App`。

  ```ts
  test('shows total investment and paybacks for the seed project', ...)
  //   页面包含「199.46」「2.33」「2.69」「10 人」和提示条文案
  test('labor cost 10,000 → 无法回收', ...)
  //   修改 aria-label「人均年人工成本」的输入为 10000：出现「无法回收」，页面没有「NaN」
  test('override replaced headcount, then restore auto', ...)
  //   修改 aria-label「替代人数」为 6：出现「已手动设定」；点「恢复自动」后回到「10 人」
  test('follows new calc', ...)
  //   用一个 calcs 末尾追加了 720 箱/h 测算的项目 rerender：显示「12 人」和「1.89」，不需要重新挂载
  test('saving appends a quote record via api.saveQuote', ...)
  //   点「保存测算」：api.saveQuote 被调用（vi.spyOn），参数为当前表单值；ctx.setProject 收到返回的项目
  ```

- [ ] **Step 2: Run** `npx vitest run src/pages`。Expected：FAIL，提示模块不存在。

- [ ] **Step 3: Implement**

  **`QuoteTab` 页面结构**，按 spec 5.1，从上到下：
  1. 提示条。
  2. 8 个指标卡：项目总投资、工程费用含税、年净收益、静态回收期、动态回收期、投资收益率、NPV、IRR。
  3. 主体区（左）：
     - ① 投资构成：横向堆叠条，加 5 项金额与占比表；
     - ② 工程经济指标：指标表，加 10 年累计现金流 SVG（柱为累计净现金流，负红正绿；折线为累计折现净现金流；在动态回收期处画竖线）；
     - ③ 设备与工程量清单：按费用段和设备类别分组，可折叠；列为编码、名称、规格、数量、单位、单价、合价、依据标签；配套项另加「配套项」标签；关键设备行有「2D」「3D」按钮，调用 `ctx.goTab`；
     - ④ 资产与折旧；
     - ⑤ 年运行成本；
     - ⑥ 敏感性分析。
  4. 右侧固定的「经济参数」栏：
     - 各 `InputNumber` 的 `aria-label` 等于参数名；
     - 替代人数和班制旁边显示推算过程、来源，以及「已手动设定 · 恢复自动」；
     - 没有可用测算时，显示 spec 5.5 的空状态文案和跳转到节拍页的链接；
     - 栏底是「保存测算」按钮，旁边显示上次保存时间，以及参数是否已修改。
     - 指标卡上的总投资、年净收益、静态回收期，与 `project.quotes.at(-1).summary` 比较：有差异时显示升降箭头和差值，做法同节拍页的 `delta`。
  5. 页面底部是「计算口径」折叠区，只读展示 `QUOTE_RATES`。金融三项旁边加「待金融组确认」标签。

  **各状态的显示规则：**

  | 条件 | 显示 |
  |---|---|
  | 依赖的参数缺失 | 「待填写」 |
  | `netBenefit ≤ 0` | 两个回收期都显示「无法回收」 |
  | `netBenefit > 0` 且 `dynamicPayback === null` | 「超过分析期（10 年）」 |
  | `irr === null` | 「—」 |

  **数据与联动：**
  - 计算结果按当前表单参数和 `project.calcs.at(-1)` 用 `useMemo` 即时得出。`project` 变化时只更新推算值，不重置用户正在编辑的表单。
  - `selectedId` 是关键设备时，高亮包含它的清单行，并在页面顶部显示「正在查看『设备名』的报价项」。

  **`ProjectDetail` 和 `VersionsTab`：**
  - `ProjectDetail`：在 TABS 中「节拍与产出」之后插入 `{ key: 'quote', label: '投资与报价' }`，并注册对应的 pane。
  - `VersionsTab`：每个设计版本卡片内，在产出测算表下方追加该版本的报价测算表，列为测算时间、项目总投资（万元）、年净收益、静态回收期、动态回收期。没有记录时不显示。

- [ ] **Step 4: Run** `npm test` 和 `npm run typecheck`。Expected：全部通过，控制台没有 antd 弃用警告。

---

### Task 5: 冒烟与整体验证

**Files:**
- Modify: `scripts/smoke.mjs`

- [ ] **Step 1: 扩展冒烟流程**
  - 插入位置：在「把机器人循环改为 15 并重算」之后、进入版本记录之前。
  - 步骤：
    1. 点击页签「投资与报价」；
    2. 断言页面出现「199.46」和「1.89」；
    3. 截图命名为 `quote`；
    4. 点第一个关键设备行的「3D」按钮，断言 URL 带 `tab=3d`；
    5. 回到报价页。
  - 版本记录页的断言保持不变。

- [ ] **Step 2: Run**
  - 确认 `npm run dev` 已在运行；如果内网服务还开着，它就在 5180 端口，可以直接复用。
  - 依次执行 `npm test`、`npm run typecheck`、`npm run build`、`npm run smoke`。
  - Expected：全部通过；冒烟输出中出现 quote 截图，并且没有 `/portal/` 的控制台报错。

- [ ] **Step 3: 人工查看截图** `out/shots/*quote*.png`
  - 指标卡在一屏内可见；
  - 提示条可见；
  - 现金流图的正负颜色正确。
