# AI 工程科 · 产线升级咨询与企业内部服务平台

以机械臂码垛为最小落地场景，为工厂、快递站提供从现场资料、工程设计、改造测算到融资申请的专业服务。客户提出需求并查看成果，现场与专业人员在内部完成资料采集、后台计算、复核和交付。

**当前方向：上传现场 CAD → 后台工艺与控制仿真 → 审核发布结果 → 受控变更。工程底座统一采用 `web_implementation` 分支的 Open Industry Project，旧 IERAgent 停用并保留历史资料。**

## 阅读入口

| 内容 | 入口 |
|---|---|
| V2 业务方案、交付链路与分工 | [平台方案 V2](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/AI工程科_产线升级平台方案_V2.md) |
| CAD 后台处理、客户只读与新仿真底座技术设计 | [V2 技术与接入规范](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/CAD后台交付与Web仿真接入_V2.md) |
| 当前 Harness 的状态、权限、版本、审批与恢复 | [Harness 运行规范](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/HARNESS.md) |
| 安装、API、工作台与配置 | [Harness 安装说明](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/README.md) |
| 新工程底座的源码、部署与开发 | [Open Industry Project](https://github.com/tianxj1996/AI_mem_project/tree/web_implementation/Open-Industry-Project) · [部署说明](https://github.com/tianxj1996/AI_mem_project/blob/web_implementation/DEPLOYMENT.md) |
| 本次代码和真实工具联调的验证范围 | [v0.2.0 验证记录](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/harness-release-v0.2.0/验证报告.md) |

## 一个项目如何交付

```text
客户需求 → 现场采集并上传 CAD/测绘资料 → 冻结输入版本
  → 后台 CAD 转换、工艺配置、控制程序与仿真 → 内部专业复核
  → 展示视频 → 成本/效率/现金流测算 → 贷款匹配与融资复算
  → 审核发布改造方案与申请材料 → 客户查看成果 → 人工银行跟进

需要调整 → 客户提出变更申请 → 内部评估与审批 → 新版本重算并重新发布
```

| 阶段 | 内部工作 | 客户收到的内容 |
|---|---|---|
| T01–T02 需求与现场 | 确认目标，采集尺寸、物料、设备、节拍和原始 CAD | 需求确认与需补充事项 |
| T03 工艺 | 转换 CAD，确定设备、工艺、BOM 和场地坐标 | 经审核的布局与工艺结果 |
| T04 控制与仿真 | 生成或配置控制逻辑，运行测试、轨迹和节拍验证 | 经审核的运行效果与工程指标 |
| T05 效果展示 | 工程录屏与 AI 展示视频制作、复核 | 有明确用途标识的演示视频 |
| T06–T08 经营与融资 | 成本、现金流、收益、贷款匹配和融资后复算 | 改造投资、预期收益、还款及资金方案 |
| T09–T10 发布与跟进 | 固定交付版本，审核材料，依据授权人工递交和补件 | 改造方案、申请资料及跟进结果 |

“默认后台运行”指内部计算由任务系统执行，客户无需操作仿真编辑器。缺少资料、工程判定未通过或需要专业决定时，任务停在内部补正/复核关口。AI 视频用于效果说明，工程结论取自有来源的工程验证数据。

## 分支和团队职责

| 分支 | 用途 |
|---|---|
| [`main`](https://github.com/tianxj1996/AI_mem_project/tree/main) | 项目总说明与跨分支导航 |
| [`Harness`](https://github.com/tianxj1996/AI_mem_project/tree/Harness) | 平台服务、现场受理、客户交付、后台执行、领域工具、契约、方案与测试 |
| [`web_implementation`](https://github.com/tianxj1996/AI_mem_project/tree/web_implementation) | 当前工程底座：Open Industry Project、三维编辑、物理/PLC 仿真及命令行工具 |
| [`mengxing`](https://github.com/tianxj1996/AI_mem_project/tree/mengxing) | 已停用的 IERAgent 历史源码和资产，不作为新平台依赖 |

Harness 不复制整套工程编辑器。Worker 通过部署方指定、固定提交版本的 OIP 安装调用受控命令。客户页面不链接内部编辑器，也不开放源 CAD、控制代码和协作房间的写权限。

## 当前实现与后续接入

Harness 当前版本为 **0.2.0**，提供持久化队列、幂等、租约、事件审计、不可变基线、角色与密级检查、精确审批、付费预算及外部结果对账；经营工具覆盖明确输入下的成本、月度现金流、贷款摊还与产品匹配。

本次增加：

- 现场 CAD 受理：STEP/STP 与测绘资料冻结为基线，服务端创建后台转换任务。
- OIP STEP→GLB 转换，以及部署方注册、哈希固定的可信模板控制测试。
- 独立客户账号和 `/customer` 成果页，仅查看、下载获准的发布版本。
- 绑定发布哈希的变更申请、项目负责人审批和单次批准消费；新版本不覆盖历史资产。
- 默认工艺/控制后台计划及明确的缺项阻断；旧 IERAgent 动态依赖移除。

**尚未完成的整条自动链路：**从任意客户 CAD 自动识别设备/工艺、生成完整控制程序、把客户布局装配进 OIP 并完成机器人轨迹/碰撞/产能验证，再自动录屏交付。当前可信模板测试明确标记“未关联客户 CAD”；它不能证明客户现场已经验证。现场配准、工程语义、机器人标定和专业审核仍需接入或人工完成。

OIP 转换会重定位几何原点，输出米制 Y-up GLB；需要重新与现场坐标配准。真实 Seedance 付费联调、视频归档、企业知识资料、银行办理、生产隔离部署也按各自验收要求推进。

## 快速开始

仓库为私有仓库，使用已获授权的 GitHub 账号。Harness 需要 Python 3.11 或以上。

```bash
git clone --single-branch --branch Harness https://github.com/tianxj1996/AI_mem_project.git AI_mem_project-harness
cd AI_mem_project-harness/platform
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
engineering-harness demo
```

`demo` 使用合成资料与明确标记的 Mock，验证已有业务执行和复核链路，不代表真实产线完成。自己的项目使用以下命令初始化，并在两个终端分别启动 API 和 Worker：

```bash
engineering-harness init --data-dir .harness
engineering-harness serve --data-dir .harness
```

```bash
engineering-harness worker --data-dir .harness
```

内部工作台：`http://127.0.0.1:8765/`；客户成果入口：`http://127.0.0.1:8765/customer`。两者使用独立角色账号。默认 demo 环境只允许内部演示发布；正式客户交付须配置 pilot/production，配置方式见安装说明。

新工程底座需要 Node.js 24 或以上，在独立目录安装。当前适配器核对版本为 `d04b0012bc4eb697b2641d94dd3f7a8f92d6aacb`：

```bash
git clone --single-branch --branch web_implementation https://github.com/tianxj1996/AI_mem_project.git AI_mem_project-web
cd AI_mem_project-web
git checkout d04b0012bc4eb697b2641d94dd3f7a8f92d6aacb
npm ci --prefix Open-Industry-Project
```

后台 CLI 不需要启动编辑器。需使用内部编辑器时按 [OIP 部署说明](https://github.com/tianxj1996/AI_mem_project/blob/web_implementation/DEPLOYMENT.md) 构建并启动本地服务。Harness 的 OIP 开关、路径、版本和可信模板由部署方配置，见 [V2 接入规范](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/CAD后台交付与Web仿真接入_V2.md)。

## 代码与交付

```text
Harness/platform/
├── src/engineering_harness/   # API、CAD受理、客户投影、权限、队列、工具和页面
├── tests/                    # 执行、权限、版本、经营计算、恢复和OIP适配器回归
├── docs/                     # 当前运行规范及V2技术设计
└── pyproject.toml            # Python包及命令行
Harness/outputs/              # 业务/技术方案、版本交付及验证记录
web_implementation/Open-Industry-Project/  # 工程底座源码、CLI、编辑器与资源
```

团队在对应分支开发，接口与工具变更同步契约、能力说明及验证记录。现场数据以新资产和基线进入流程；已发布版本保持不可变，客户变更经过内部批准后重算。密钥、客户运行数据库、虚拟环境和依赖缓存不提交。

```bash
# Harness：在 platform 目录、激活其虚拟环境后
python -m pytest

# 工程底座：在 Open-Industry-Project 目录
npm run typecheck
npm test
```

[领域计算契约](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/domain-tools.md) · [工程工具契约](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/engineering-tools.md) · [v0.2.0 完整交付包](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/AI工程科_完整Harness_v0.2.0.zip)

原 V1 方案和 v0.1.0 归档保留用于追溯，不作为新工程底座的开发依据。新方案、代码及接入状态以本文链接的 V2 文档和 v0.2.0 验证记录为准。核对日期：**2026-11-16**。
