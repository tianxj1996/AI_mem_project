# 手机端基础浏览适配 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 390px 宽手机上所有门户页面可正常浏览，电脑端外观不变。

**Architecture:** `global.css` 末尾加 `@media (max-width: 767.98px)` 一节；组件内行内多列布局加通用类名由媒体查询覆盖；antd `Col` 改为响应式 span；顶栏加手机菜单抽屉。

**Tech Stack:** React 19、antd 6、Vitest + RTL、playwright-core（系统 Chrome）。

**Spec:** docs/superpowers/specs/2026-12-04-mobile-browse-design.md

## Global Constraints

- 断点 767.98px；≥ 768px 外观不变。
- 不改 OIP 源码；页面不出现「演示」字样；所有说明文字用中文。
- 不提交（用户要求时才提交）。

## Review Focus

- 768～1024px 的平板 / 窄窗口：`Col xs={24} md={N}` 在 ≥ 768 时与原来一致，需确认没有引入新溢出（检查脚本加 768 宽一轮）。
- 抽屉菜单点击链接后应关闭，否则遮住新页面。
- 3D 页在手机上画面高度不为 0（`split-main` 需显式高度）。
- 方案详情「投资测算 / 融资」里的 ECharts 在窄容器下能重新计算宽度（已有 ResizeObserver）。
- 长方案名在手机页头可换行，不被省略成「苏..」。

---

### Task 1: 手机检查脚本（作为失败的验收测试）

**Files:** Create `scripts/check-mobile.mjs`

- [ ] 写脚本：390×844 与 768×1024 两种视口，访问登录、首页、案例库、案例详情 ×2、我的方案、创建方案、方案详情 7 个页签；`scrollWidth > clientWidth` 的页面列出最外层超出元素；有超出时退出码 1；可选参数输出截图目录。
- [ ] 运行：`node scripts/check-mobile.mjs`，Expected：FAIL，列出约 12 个页面超宽。
- [ ] 改动前保存 1440 宽桌面截图与 `capture-pages.mjs` 指标作为基线。

### Task 2: 顶栏手机菜单

**Files:** Modify `src/layout/PortalLayout.tsx`、`src/global.css`；Test `src/layout/PortalLayout.test.tsx`

- [ ] 测试「手机菜单：点开后显示导航与账号操作，点链接后关闭」：点 `button[name=打开菜单]` → 抽屉内有「首页」「案例库」「我的方案」链接、「创建方案」按钮、「退出登录」；点「案例库」后跳到 `/cases` 且抽屉关闭。
- [ ] 运行确认失败；实现：桌面部分包在 `.nav-desktop`，新增 `.nav-mobile` 按钮 + antd `Drawer`（placement right）。
- [ ] 运行确认通过。

### Task 3: 通用手机样式 + 页头 + 首页 + 案例 + 我的方案 + 创建方案

**Files:** Modify `src/global.css`、`src/pages/Home.tsx`、`src/pages/Cases.tsx`、`src/pages/CaseDetail.tsx`、`src/pages/ProjectNew.tsx`、`src/pages/Projects.tsx`（如需）

- [ ] 媒体查询：`.page` 内边距 16px；页头可换行；`.stat-grid` 两列；`m-*` 工具类；首页首屏改竖排、隐藏浮动卡片；五步区单列、隐藏叠图与读数气泡；平台能力单列；方案卡片竖排。
- [ ] `Col span` → `xs={24} md={N}`。
- [ ] 运行检查脚本：这些页面通过。

### Task 4: 方案详情各页签

**Files:** Modify `ProjectDetail.tsx`（如需）、`DesignTab.tsx`、`Layout2DTab.tsx`、`Viewer3DTab.tsx`、`TaktTab.tsx`、`QuoteTab.tsx`、`QuoteParts.tsx`、`QuoteVisuals.tsx`、`QuoteStats.tsx`、`FinanceTab.tsx`、`FinanceParts.tsx`、`FinanceVisuals.tsx`、`FinanceStats.tsx`、`VersionsTab.tsx`、`src/components/tech.tsx`（如需）

- [ ] 行内多列加 `m-stack` / `m-2col`；表格外包 `.table-scroll`；2D / 3D 用 `split-*` 类并加手机提示。
- [ ] 运行检查脚本：Expected 全部 PASS（退出码 0）；逐页看截图无竖排文字。

### Task 5: 回归

- [ ] `npm test` 全绿；`npm run build` 通过。
- [ ] 1440 截图与基线比对；`capture-pages.mjs` 指标与基线一致。
