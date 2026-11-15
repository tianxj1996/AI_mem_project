# AI 工程科 · 产线升级咨询与企业内部服务平台

AI+工程科，八个小 AI 人。以机械臂码垛为最小落地场景，连接工厂、快递站的产线升级需求与现场、工艺、控制、媒体、造价、融资、银行服务及项目统筹团队，形成从现场资料到改造方案、贷款申请材料和后续跟进的交付流程。

项目按分支组织：**Harness 执行与服务平台**负责组织专业任务、资料、计算、复核和交付；**IERAgent 工程模块**提供 CAD 静态数字孪生、三维场景查看及机器人程序与仿真的基础框架；**web_implementation** 引入 Open Industry Project，提供浏览器端工业自动化仿真和内置 PLC。当前已有可运行代码、技术方案和合成演示，真实工程与金融服务能力按接入计划逐步验收。

## 从这里开始

| 你要做的事 | 入口 |
|---|---|
| 理解平台业务、交付链路与团队分工 | [平台业务方案](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/AI工程科_产线升级咨询与内部服务平台方案_V1.md) |
| 阅读总体架构、工程工具链、经营融资与数据契约 | [技术方案目录](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/platform-harness-v1/README.md) |
| 开发平台、工具网关与任务执行系统 | [Harness 安装说明](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/README.md) · [完整运行规范](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/HARNESS.md) |
| 查看 CAD 工作站、研究建模与机器人基础能力 | [IERAgent 工程说明](https://github.com/tianxj1996/AI_mem_project/blob/mengxing/IERAgent/README.md) |
| 复核已有交付与验证范围 | [Harness 验证报告](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/harness-release-v0.1.0/验证报告.md) |
| 运行浏览器端工业仿真与 PLC 编辑器 | [Open Industry Project 本地部署](DEPLOYMENT.md)（`web_implementation` 分支） |

## 平台如何交付一个项目

以工厂或快递站提出码垛产线升级需求为例：

```text
需求确认 → 现场测绘 → 工艺建模 → 控制程序与仿真 → 客户效果展示
                                                  ↓
申请跟进 ← 方案与申请材料发布 ← 融资后复算 ← 贷款产品匹配 ← 造价与收益测算
```

| 阶段 | 主要工作 | 关键交付与参与人员 |
|---|---|---|
| T01 需求确认 | 整理现状、改造目标、约束与验收口径 | 需求说明；项目统筹与客户 |
| T02 现场测绘 | 收集场地、设备、物料、坐标、照片及生产资料 | 测绘数据与校验报告；现场人员 |
| T03 工艺建模 | 使用 SOLIDWORKS 等工具设计布局、设备和工艺 | 场景模型、BOM、工艺任务；工艺师 |
| T04 控制与仿真 | 根据模型编制机械臂轨迹、I/O 和节拍逻辑，验证程序 | 控制 IR、仿真结果、轨迹与工程录屏；控制算法工程师 |
| T05 效果展示 | 以工程录屏为参考准备镜头与媒体，调用视频模型并复核展示效果 | 经审核的展示视频与技术包；媒体与算法团队 |
| T06 投资测算 | 结合设备、实施、当地人工与经营假设测算成本及增量现金流 | 成本、收益、回收期和资金需求；造价组 |
| T07 融资匹配 | 根据借款主体、资金需求与有效产品资料筛选贷款方案 | 适配结果、贷款条件和提款计划；融资与银行服务组 |
| T08 融资复算 | 将融资条件带回改造方案，核对偿债与项目现金流 | 最终成本、现金流及还款计划；造价与融资人员 |
| T09 方案发布 | 汇总工程、视频、经营及融资内容，审核精确交付版本 | 改造方案、发布清单与贷款申请材料；项目统筹与发布人员 |
| T10 申请跟进 | 依据客户授权完成人工递交、补件与结果回录 | 授权、申请及跟进凭证；银行服务人员 |

工程指标以可追溯的工程数据和验证结果为依据；AI 展示视频用于帮助客户理解改造效果。专业人员在各阶段复核资料，系统记录所采用的版本、证据和决定。

## 分支与模块

| 分支 | 当前用途 | 主要内容 |
|---|---|---|
| [`main`](https://github.com/tianxj1996/AI_mem_project/tree/main) | 整个项目的总入口与导航 | 本 README |
| [`Harness`](https://github.com/tianxj1996/AI_mem_project/tree/Harness) | 咨询及内部服务平台的执行核心 | `platform/` 源码、工作台、工具、测试；`outputs/` 方案与交付包 |
| [`mengxing`](https://github.com/tianxj1996/AI_mem_project/tree/mengxing) | 工程数字孪生与机器人基础模块 | `IERAgent/` 源码、CAD/模型资源、三维查看器和工程文档 |
| [`web_implementation`](https://github.com/tianxj1996/AI_mem_project/tree/web_implementation) | 浏览器端工业自动化仿真 | `Open-Industry-Project/` 完整源码与资源；[本地部署说明](DEPLOYMENT.md) |

`main` 目前提供跨分支导航。平台与工程模块需要分别检出对应分支；下文的目录树描述各分支中的内容。

### Harness：专业服务的执行核心

当前版本为 `ai-engineering-harness 0.1.0`，提供：

- 十阶段工作流与独立 Run，支持人工交付、阶段复核、重跑及依赖失效。
- 租户、项目、角色和资料密级检查；资料以 SHA-256、基线和精确版本引用追溯。
- 持久化工具队列、幂等请求、租约、心跳、旧 Worker 结果隔离和重启恢复。
- 付费请求审批、预算预留、外部结果未知时的人工对账与一次性结算。
- 文本解析、经核验知识检索、测绘结构检查、Decimal 成本与现金流计算、贷款摊还、三态规则匹配和申请草案。
- 受控 JSON 场景、草稿控制 IR、显式 Mock 仿真，以及默认关闭的 Ark 视频创建/查询适配器。
- FastAPI、中文内部工作台、命令行及可选 Temporal 驱动。

模型或人工可以提交结构化计划，应用后仍经工具网关与人工复核执行。当前版本没有自动远程 LLM 调用。

```text
Harness 分支
├── platform/
│   ├── src/engineering_harness/   # API、服务、Worker、规划边界、适配器与工作台
│   ├── tests/                    # 自动化回归测试
│   ├── docs/                     # 运行规范与工具契约
│   ├── examples/、fixtures/      # 明确标识的示例与合成输入
│   ├── pyproject.toml            # Python 依赖与命令行入口
│   └── Dockerfile、compose.yaml  # 部署模板
└── outputs/
    ├── platform-harness-v1/       # 技术方案、Schema、示例与契约验证器
    └── harness-release-v0.1.0/    # wheel、演示、测试记录与校验清单
```

### IERAgent：CAD 静态孪生与工程基础

当前活动场景来自建模组工作站总装 STEP，包含九个子装配的 GLB、源资料清单、装配位姿和结构校验结果。Vue / Three.js 查看器支持设备选择、来源查看、多视角和布局位置导出；后端使用 FastAPI。

工程代码还包含坐标变换、Schema 校验、正运动学、草稿程序 IR、MockSimulator 和 RoboDK 适配器骨架。真实运动学参数、控制器、碰撞仿真及现场设备仍需逐项接入；查看器的结构校验对应场景与资源完整性。

```text
mengxing 分支
└── IERAgent/
    ├── src/ieragent/             # 场景、API、Vue/Three.js、机器人与仿真代码
    ├── Robot/                    # CAD、模型与机器人资料
    ├── data/modeling_doc_twin/    # 当前工作站的来源与模型清单
    ├── schemas/、examples/       # 数据约定与研发示例
    ├── docs/、tests/             # 工程记录与测试
    └── tools/                    # CAD 转换、源文件恢复及场景构建
```

Harness 与 IERAgent 当前可分别运行，后续通过经过验证的工程适配器和不可变资料引用衔接。具体输入、单位、坐标、输出和证据要求见 [工程工具契约](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/engineering-tools.md)。

## 快速开始

仓库为私有仓库，克隆时使用具有访问权限的 GitHub 账号。以下命令分别检出到两个目录，适合同时开展平台与工程工作。

### 1. 运行 Harness 合成演示

需要 Python 3.11 或以上。macOS / Linux：

```bash
git clone --single-branch --branch Harness https://github.com/tianxj1996/AI_mem_project.git AI_mem_project-harness
cd AI_mem_project-harness/platform
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
engineering-harness demo
```

演示在新的 `.harness-demo/` 子目录内建立独立数据，实际执行 JSON 场景、草稿 IR、Mock 仿真与确定性经营测算，并验证十阶段人工审核控制流及内部发布。命令输出一次访问令牌和对应的工作台启动命令。模拟视频环节使用标明用途的 JSON 占位资料。

Windows 可使用 `py -3 -m venv .venv`、`.venv\Scripts\Activate.ps1`，其余 Python 命令相同。具体环境要求以 [Harness 安装说明](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/README.md) 为准。

### 2. 启动自己的平台项目

在已安装依赖的 `AI_mem_project-harness/platform` 目录中初始化：

```bash
engineering-harness init --data-dir .harness --tenant-name 'AI 工程科' --admin-name '管理员'
```

保存本次终端输出的访问令牌，然后在两个终端中分别启动 API 和 Worker。两个终端均需进入相同目录并激活同一个虚拟环境。

```bash
# 终端 A：API 与中文工作台
engineering-harness serve --data-dir .harness
```

```bash
# 终端 B：持久化工具执行
engineering-harness worker --data-dir .harness
```

访问 **http://127.0.0.1:8765**，输入令牌后创建项目、上传资料、冻结基线并提交任务。API 接收请求，独立 Worker 处理工具调用。项目负责人通过成员接口分配人员、专业角色和密级；配置与接口示例见 [操作说明](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/README.md#主要接口)。

### 3. 运行 IERAgent 工作站查看器

需要 Python 3.11 或以上、Node.js 18 或以上及 npm。在另一个目录执行：

```bash
git clone --single-branch --branch mengxing https://github.com/tianxj1996/AI_mem_project.git AI_mem_project-ieragent
cd AI_mem_project-ieragent/IERAgent
python3 -m venv .venv
./.venv/bin/python -m pip install -e '.[api,dev]'
npm ci --prefix src/ieragent/web
npm run build --prefix src/ieragent/web
./.venv/bin/python -m uvicorn ieragent.api.local:app --host 127.0.0.1 --port 5173
```

访问 **http://127.0.0.1:5173**。查看已提交的 GLB 场景无需安装 CAD 转换环境。恢复大体积源文件、重新转换 STEP、调整布局和本地服务管理，请按 [IERAgent README](https://github.com/tianxj1996/AI_mem_project/blob/mengxing/IERAgent/README.md) 操作。

## 技术组成与验证范围

| 层次 | 当前采用的技术或机制 |
|---|---|
| 平台服务 | Python、FastAPI、Pydantic、SQLAlchemy、JSON Schema |
| 任务执行 | 数据库持久化队列、事务事件、outbox/inbox、租约与结果隔离；可选 Temporal |
| 数据与资料 | SQLite 本地运行；SHA-256 内容寻址文件；不可变基线和精确版本审批 |
| 经营工具 | Decimal、月度现金流、贷款计划、受限规则 DSL、词项检索与原文引用 |
| 工程查看器 | Vue 3、TypeScript、Vite、Three.js、FastAPI |
| 工程输入 | STEP / GLB / JSON 场景、设备与坐标资料、机器人配置和程序 IR |
| 视频适配 | Ark HTTP 创建/查询、受控媒体地址、预算与人工对账 |

**2026-10-24 的 Harness v0.1.0 交付记录为 153 项测试通过**，并实际执行了 4 项工程工具调用、9 项领域工具调用及十阶段合成审核演示。测试结果与明确的验证范围保存在 [交付验证报告](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/harness-release-v0.1.0/验证报告.md)。

以下内容仍属于接入或部署验收范围：

- SOLIDWORKS 授权工作站、真实 CAD 转换、运动/碰撞仿真、认证控制器输出与现场机械臂。
- Seedance 真实账户与模型的付费联调、工程录屏托管、生成视频归档和视觉审核。
- 真实报价、企业经营资料、有效银行产品库、客户授权、银行递交与审批结果回录。
- 自动远程 LLM 调用、企业身份接入，以及 PostgreSQL、Temporal Server、Docker/Compose 的实际部署验收。

Mock 执行、结构检查、专业复核、客户发布和银行批准分别记录。详细实现状态以 [Harness 运行规范](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/HARNESS.md) 和各工程文档为准。

## 项目组协作

1. **先确认工作分支。** 平台与经营融资开发进入 `Harness`；CAD、查看器和机器人基础工作进入 `mengxing`；项目级导航与总说明维护在 `main`。
2. **先读契约再改接口。** 新工具通过既定 `ToolContext → ToolOutput` 边界接入，声明输入/输出、能力、费用与重试策略，并补充能验证实际行为的测试。
3. **保持资料可追溯。** 新模型、报价、贷款产品或专业成果以新资产和基线进入流程，保留来源、版本、有效期和复核；现场与客户资料按项目权限处理。
4. **提交代码与说明。** 从对应分支建立功能分支，通过 Pull Request 评审；将验证命令、结果和需要外部联调的范围写入说明。
5. **本地状态留在本地。** 密钥、访问令牌、`.env`、运行数据库、虚拟环境和依赖缓存不进入代码提交。

在各自模块根目录完成相应检查：

```bash
# Harness：platform/ 目录，已激活其虚拟环境
python -m pytest

# IERAgent：IERAgent/ 目录，使用其自己的虚拟环境
./.venv/bin/python -m pytest
npm run build --prefix src/ieragent/web
```

金融计算输入、公式和已支持范围见 [领域工具契约](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/domain-tools.md)；工程与视频接入要求见 [工程工具契约](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/docs/engineering-tools.md)。

## 文档与交付下载

- [平台业务方案](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/AI工程科_产线升级咨询与内部服务平台方案_V1.md)
- [完整技术方案与 Harness 开发基线](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/platform-harness-v1/平台技术方案_Harness开发基线_V1.md)
- [工具注册表](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/src/engineering_harness/contracts/tool-registry.v1.json) · [十阶段工作流定义](https://github.com/tianxj1996/AI_mem_project/blob/Harness/platform/src/engineering_harness/contracts/workflow.palletizing.v1.json)
- [完整 Harness 交付 ZIP](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/AI工程科_完整Harness_v0.1.0.zip)
- [技术方案与契约 ZIP](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/AI工程科_Harness技术方案与契约_V1.zip)
- [Python wheel](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/harness-release-v0.1.0/ai_engineering_harness-0.1.0-py3-none-any.whl) · [下载校验值](https://github.com/tianxj1996/AI_mem_project/blob/Harness/outputs/harness-release-v0.1.0/SHA256SUMS.txt)

本页核对日期：**2026-11-15**。项目级导航在 `main` 更新，各模块的安装细节与能力说明随对应代码分支维护。
