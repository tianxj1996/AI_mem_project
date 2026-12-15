# 设备清单补全与单价调整 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 两处设备清单都是 34 项、一一对应；单价在「投资与报价」里可改，改后总投资联动。

**Architecture:**
- `QuoteParams.unitPrices` 按 12 位编码存调整价。
- `pricedItems(params)` 把调整价套到报价清单上，`evaluateDemoQuote` 用它计算，所有下游自动一致。
- 「方案设计」清单改由报价清单生成行，并补上场景部件信息。

**Tech Stack:** React 19、antd 6、Vitest + RTL。

**Spec:** docs/superpowers/specs/2026-12-14-equipment-list-pricing-design.md

## Global Constraints

- 只能改单价，不能改数量，不能增删清单项。
- 清空输入等于恢复参考价；允许 0；负数和非有限数忽略，按参考价算。
- 改单价进入测算草稿，点「保存测算」后记入版本记录。
- 方案设计里只读，显示原始参考价；调整过的项标「已调整」。
- 不改 OIP；页面不出现「演示」字样；说明文字用中文。
- 不提交（用户要求时才提交）。

## Review Focus

- 输入的单价正好等于参考价：应视为未调整，不显示「已调整」，也不报「参数已修改」。
- 先调整再恢复：恢复后 `unitPrices` 为空对象，与旧数据（没有该字段）比较时不应报「参数已修改」。
- 键顺序不同（先改 A 再改 B，与保存时顺序不同）：不应误报「参数已修改」。
- 方案设计页显示的「已调整」应跟随投资与报价里未保存的草稿（与页头数字同源）。
- 手机宽度下，方案设计清单列数变多，页面不应横向溢出。

---

### Task 1: 调整价数据层

**Files:** Modify `src/domain/quote.ts`、`src/data/demoQuote.ts`；Test `src/data/demoQuote.test.ts`

**Interfaces:**
- Produces:
  - `QuoteParams.unitPrices?: Record<string, number>`
  - `type PricedItem = QuoteItem & { refPrice: number; adjusted: boolean }`
  - `pricedItems(params: QuoteParams): PricedItem[]`，在 `src/data/demoQuote.ts`
  - `evaluateDemoQuote` 内部改用 `pricedItems(params)`

- [ ] **测试** `adjusted unit price flows into engineering, total investment and sensitivity`：`unitPrices: { '010101010001': 400000 }`。
  - 期望 `r.engineering` 为 1749930，`Math.round(r.totalInvestment)` 为 2086531。
  - 期望敏感性「机器人本体单价 +10%」的总投资减基准总投资为 40000。
- [ ] **测试** `pricedItems: reference vs adjusted`：
  - 无 `unitPrices` 时，34 项全部 `adjusted === false`，且 `unitPrice === refPrice`。
  - `{ '010105030001': 0 }` 时该项 `unitPrice` 为 0、`adjusted` 为 true。
  - `{ x: -1 }` 和 `{ '010105030001': NaN }` 都被忽略。
  - 值等于参考价时 `adjusted === false`。
- [ ] 运行 `npx vitest run src/data/demoQuote.test.ts`，期望 FAIL（`pricedItems` 未定义）。
- [ ] 实现上述接口。
- [ ] 再次运行，期望 PASS，原有用例不变。

### Task 2: 投资与报价 · 单价编辑

**Files:** Modify `src/pages/project/QuoteParts.tsx`（ItemsCard）、`src/pages/project/QuoteTab.tsx`、`src/pages/project/QuoteStats.tsx`、`src/pages/project/ProjectDetail.tsx`（DetailCtx）；Test `src/pages/project/QuoteTab.test.tsx`

**Interfaces:**
- Consumes：Task 1 的 `pricedItems`、`PricedItem`。
- Produces:
  - `ItemsCard` 的 props 变为 `{ items: PricedItem[]; r; selectedId; goTab; onPrice(code: string, price: number | null): void; onResetAll(): void }`
  - `DetailCtx.quoteView?: string`、`DetailCtx.setQuoteView?(v: string): void`
    - QuoteTab 的分屏状态优先用 ctx 里的，没有时用自身状态。
    - Task 3 用它跳到「设备清单」分屏。
  - `QuoteStats` 新增 `onSave(): void`、`saving: boolean`：草稿有改动时，在「参数已修改，尚未保存」旁显示「保存测算」按钮。

- [ ] **测试** `editing a unit price updates total, marks adjusted; restore brings it back`：
  - 把 `aria-label="码垛机器人本体 单价"` 的输入框改为 400000。
  - 期望文字含 `208.65`、`已调整`、`参数已修改，尚未保存`。
  - 点该行 `aria-label="恢复参考价"` 的按钮后，期望含 `199.46`、不含 `已调整`、不含 `参数已修改，尚未保存`。
- [ ] **测试** `clearing the input restores the reference price`：改为 400000 后清空，期望含 `199.46`。
- [ ] **测试** `toolbar save sends unitPrices`：
  - 改价后点顶栏的「保存测算」（`.quote-toolbar` 内的按钮）。
  - 期望 `api.saveQuote` 收到 `objectContaining({ unitPrices: { '010101010001': 400000 } })`。
- [ ] **测试** `reset all appears only when adjusted`：
  - 初始时没有「全部恢复参考价」。
  - 改价后出现；点击后回到 `199.46`。
- [ ] **测试** `saved prices in different key order are not dirty`：
  - 项目 `quoteParams.unitPrices` 为 `{ B: 1, A: 2 }`（用两项真实编码）。
  - 渲染后不含 `参数已修改，尚未保存`。
- [ ] 运行 `npx vitest run src/pages/project/QuoteTab.test.tsx`，期望新用例 FAIL。
- [ ] 实现：
  - `setPrice`：值为 null、非法或等于参考价时，从 `unitPrices` 删除该键。
  - `paramsKey` 追加按键排序后的 `unitPrices`；空对象等同于没有该字段。
  - 单价输入框带千分位，`min=0`；行内显示「已调整」标签，悬停显示参考价和价格依据。
- [ ] 再次运行，期望 PASS。

### Task 3: 方案设计 · 设备清单补全

**Files:** Create `src/pages/project/equipmentRows.ts`、`src/pages/project/equipmentRows.test.ts`、`src/pages/project/DesignTab.test.tsx`；Modify `src/pages/project/DesignTab.tsx`、`src/pages/project/QuoteParts.tsx`（抽出分组）

**Interfaces:**
- Consumes：`pricedItems`（Task 1）、`ctx.setQuoteView`（Task 2）。
- Produces:
  - `groupItems<T extends QuoteItem>(items: T[]): { key: string; title: string; code: string; list: T[]; subtotal: number }[]`，从 ItemsCard 抽出，放在 `equipmentRows.ts`，两处共用。
  - `buildEquipmentRows(params: QuoteParams): EquipmentRow[]`，返回结构：
    ```ts
    { item: PricedItem; deviceIds: string; keyDeviceId: string | null; process: string;
      position: string | null; rotation: string | null; modelHint: string }
    ```
  - `item.refPrice` 是参考价，`item.adjusted` / `item.unitPrice` 是本方案的调整情况。

- [ ] **测试** `equipmentRows.test.ts`：
  - 行数为 34；不含 `pt_3`；所有 `KEY_DEVICES` 中除 `pt_3` 外都至少出现在一行的 `keyDeviceId`。
  - 光电传感器行 `deviceIds` 以 ` 等 13 个` 结尾，`position` 为 null。
  - 出站缓存辊道行 `deviceIds` 为 `pt_210`，`process` 为 `—`，`position` 非 null，`modelHint` 为 `模型：oip.roller-conveyor`。
  - 主控柜行 `modelHint` 为 `场景中未建模（配套项）`；安装调试行为 `服务项，无模型`；木托盘行为 `场景中未建模`。
  - `groupItems(DEMO_QUOTE_ITEMS)` 的小计合计为 1669930。
- [ ] **测试** `DesignTab.test.tsx`：
  - 含 `参考价合计` 和 `1,669,930`；不含 `模型` 列头文字（`th` 中没有「模型」）。
  - 鼠标移到「出站缓存辊道」后浮出 `oip.roller-conveyor`。
  - 传入 `quoteDraft.unitPrices: { '010101010001': 400000 }` 时出现 `已调整`。
  - 点「去调整单价」后，调用 `setQuoteView('items')` 和 `goTab('quote')`。
- [ ] 运行这两个测试文件，期望 FAIL。
- [ ] 实现：
  - DesignTab 清单按 `groupItems` 分组（折叠面板，默认全展开），组头显示项数和参考价小计。
  - 列：名称（Tooltip 显示 `modelHint`，规格作为第二行，保留「配套项」）、设备 ID、所属工序、位置 x, z (m)、朝向、数量、参考单价（元）、参考合价（元）。
  - 调整项在参考单价旁显示「已调整」，悬停显示 `投资与报价中为 X 元`；调整价取 `ctx.quoteDraft ?? project.quoteParams`。
  - 只有 `keyDeviceId` 不为空的行可点击，跳到 2D。
  - 底部显示参考价合计、提示文字和「去调整单价」按钮。
  - ItemsCard 改用 `groupItems`。
- [ ] 再次运行，期望 PASS。

### Task 4: 回归

- [ ] `npm test` 全绿；`npm run build` 通过。
- [ ] `node scripts/check-mobile.mjs <截图目录>`（需先启动 dev）：期望「全部通过」，查看 `detail-design` 和 `detail-quote` 截图。
- [ ] 1440 宽截图查看方案设计清单和投资与报价设备清单；`node scripts/capture-pages.mjs` 的指标与上次一致（canvas2d 806、canvas3d 753、fixedTop 95、overflow1280 []）。
