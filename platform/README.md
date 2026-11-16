# AI 工程科 · Engineering Harness

这是咨询及企业内部服务平台的可运行 Harness：以机械臂码垛改造为起点，将需求、测绘、工艺、控制仿真、展示视频、造价、融资匹配和申请材料组织为可审计的长期任务。它提供持久化 API、队列 Worker、人工审核门、不可变证据、工具适配器，以及轻量中文工作台。

当前版本 **0.2.0** 以现场 CAD 受理、后台计算、客户只读成果和受控变更为默认交付方式。工程底座采用 `web_implementation` 的 Open Industry Project；已有 STEP→GLB 与可信模板控制测试适配器。任意客户 CAD 的自动工艺生成、完整机器人仿真、视频归档及银行环节仍需接入或内部处理。它没有自动操作真实机械臂、自动提交银行申请或自动保证贷款获批的路径。

## V2 使用方式

先读 [业务方案 V2](../outputs/AI工程科_产线升级平台方案_V2.md) 和 [CAD 后台交付与 Web 仿真接入](docs/CAD后台交付与Web仿真接入_V2.md)。旧 IERAgent 不再作为依赖，`IERAGENT_PATH` 已停用；原 JSON/mock 工具仅保留为明确的兼容测试能力。

内部工作台增加“现场 CAD 受理”：选择 STEP/STP、测绘资料和实际轴/单位，提交后冻结基线，后台 Worker 转换几何。转换完成还需内部确认配准、工艺语义和控制配置；不会自动签发工程可行性结论。

客户使用独立 `/customer` 页面及 `customer` 角色账号，仅接收通过精确发布审批的结果。客户账号与内部角色不能混用；普通 `viewer` 是内部只读角色，不应发给客户。示例创建成员请求：`{"user_id":"客户账号ID","roles":["customer"],"clearance":"INTERNAL"}`。

客户修改方案时提交变更申请，由项目负责人审批。已有客户发布的项目重新受理 CAD 时，必须引用一次性批准；新 CAD 会使旧工艺及下游结果失效，旧资产仍保留审计，新结果需重新复核发布。客户门户只展示当前授权有效的版本。

### 新增接口

| 方法与路径（均以 `/api/v1` 为前缀） | 用途 |
|---|---|
| `POST /projects/{pid}/cad-intakes` | 现场 CAD 冻结与后台派单，返回 202 |
| `GET /projects/{pid}/cad-intakes/{id}` | 内部读取受理与后台状态 |
| `GET /customer/projects`、`GET /customer/projects/{pid}` | 客户项目及精简成果视图 |
| `GET /customer/projects/{pid}/publications/{id}` | 客户查看精确版本 |
| `GET /customer/projects/{pid}/publications/{id}/artifacts/{aid}/content` | 经鉴权下载已发布成果 |
| `GET/POST /customer/projects/{pid}/change-requests` | 客户提交与查看自己的变更申请 |
| `GET /projects/{pid}/change-requests` | 内部查看变更申请 |
| `POST /projects/{pid}/change-requests/{id}/decision` | 项目负责人决定变更范围 |

上传文件仍使用既有 `/projects/{pid}/artifacts`。CAD 受理体：

```json
{
  "expected_revision": 1,
  "cad_ref": {"artifact_id": "实际CAD资产ID", "sha256": "实际64位哈希"},
  "survey_ref": {"artifact_id": "实际测绘资产ID", "sha256": "实际64位哈希"},
  "source_up_axis": "Z",
  "declared_length_unit": "mm"
}
```

已发布项目另加 `approved_change_request_id`。调用须带 Bearer token 和 `Idempotency-Key`；不得填虚构哈希或猜测源坐标。新建完整 workflow 省略 `stage_plans` 时默认 T03 转换、T04 可信模板测试；显式 `{}` 仍可创建人工交付流程。缺少已冻结输入或完整工艺配置会停在内部补正关口。

### 配置新工程底座

先在独立目录检出 `web_implementation`，使用 Node >=24 执行 `npm ci --prefix Open-Industry-Project`；然后为 API 和 Worker 显式导出配置（程序不自动加载 `.env`）：

```bash
export HARNESS_ENABLE_OIP=true
export HARNESS_OIP_PATH=/absolute/path/AI_mem_project-web/Open-Industry-Project
export HARNESS_OIP_COMMIT=d04b0012bc4eb697b2641d94dd3f7a8f92d6aacb
export HARNESS_OIP_NODE=node
export HARNESS_OIP_TIMEOUT_SECONDS=120
```

安装路径必须是对应干净提交，禁止在执行中修改；项目源码沿用上游 MIT 许可及第三方声明。`oip.cad_convert` 接收 STEP 原文件与冻结 CAD manifest，输出 `model_glb/cad_conversion_report`。原生 SOLIDWORKS 文件需先在授权工具中导出 STEP。转换会重定位原点，必须做现场坐标配准；几何转换不等于控制验证。

`oip.project_test` 只接受 `oip_project={"template_id":"已注册ID","template_sha256":"固定哈希"}`。部署方通过 `HARNESS_OIP_TEMPLATES` 注册 `{ "模板ID": {"path":"绝对目录","sha256":"目录哈希","demo_only":true} }`；目录哈希由 `engineering_harness.tools.open_industry.template_sha256(path)` 生成。该工具拒绝客户上传项目 ZIP 或任意脚本；报告明确 `customer_cad_linked=false`，不会进入完整工程批准。

当前 Docker/Compose 模板仅包含 Python Harness，未安装 Node、OIP 与可信模板。启用真实 CAD Worker 需要单独准备这些依赖及系统层面的进程/网络/文件隔离；不能仅开环境变量就视为容器已具备工程能力。

## 5 分钟开始

需要 Python 3.11 或以上。从本目录运行：

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
engineering-harness init --data-dir .harness --tenant-name 'AI 工程科' --admin-name '管理员'
```

`init` 只在本次终端输出访问令牌；数据库保存令牌哈希。保存该令牌，勿提交到 Git。HTTP 没有 bootstrap 入口。

分别在两个终端启动 API 和 Worker：

```bash
engineering-harness serve --data-dir .harness
```

```bash
engineering-harness worker --data-dir .harness
```

打开 [本地工作台](http://127.0.0.1:8765)，粘贴刚才的令牌。工作台支持项目选择、文件上传、基线创建、任务/工具请求、上下文检查、精确版本审核、取消和审计事件。令牌只留在页面内存，刷新后重新输入。

API 默认只绑定 `127.0.0.1:8765`。`serve` 仅接收请求和显示状态；工具执行由独立 `worker` 完成。`worker --once` 最多处理一个可领取调用，`worker --queue engineering --queue finance` 可限制消费队列；当前可用队列以工具注册表为准。

## 一键合成演示

```bash
engineering-harness demo
```

每次创建新的 `.harness-demo/<时间-随机值>/`，独立 SQLite 与工件目录，不继承外部数据库、付费模型或银行凭据。也可指定一个空目录：

```bash
engineering-harness demo --output ./my-isolated-demo
```

命令输出一次演示账号令牌和 `serve --data-dir ...` 命令。报告不保存令牌。输出包括：

| 文件或目录 | 内容 |
|---|---|
| `demo_summary.json` | 三个演示项目、真实执行 ID、产物引用、限制及断言结果 |
| `demo_report.md` | 可阅读的演示结果与能力边界 |
| `engineering/` | JSON 场景→结构检查→草稿 IR→MOCK 仿真的公共结果信封和原始产物 |
| `finance/` | 真实确定性财务计算及文档处理结果；每一步使用上一步实际产物 |
| `workflow/` | 十阶段合成占位资料的逐阶段审核链与 internal 发布清单 |
| `state/` | SQLite、内容寻址工件、作业文件及审计记录 |

财务测试的预期结果为投资额 120,000.00 CNY、总利息 9,000.00 CNY、项目 NPV 24,000.00 CNY、股权 NPV 15,000.00 CNY、最小项目增量 DSCR 0.9091。这些值只验证合成输入下的算法，不是客户收益预测或授信意见。

十阶段流程的 `SUCCEEDED` 表示演示控制流通过；所有审核均有 `demo_exception=true`。其中 `simulation_video` 和 `approved_video` 是明确写明“不是视频”的 JSON 占位工件，未生成或伪造 MP4。没有真实工程验收、对外发布、银行提交、贷款批准或放款。

## 实现范围

| 模块 | 已实现 | 需要后续接入或上线验证 |
|---|---|---|
| 工作流 | 10 阶段依赖、Run/Task 分离、版本绑定、人工推进、重跑 | 实际组织与项目流程的角色配置 |
| 证据 | SHA-256 内容寻址、不可变基线、阶段扩展与变更失效、下载鉴权 | 企业对象存储、保留期及备份策略 |
| 权限 | 租户/项目/成员/角色/密级校验，服务端认证上下文 | 企业 SSO、集中身份生命周期 |
| 任务运行 | 数据库队列、租约、fencing、心跳、幂等、outbox/inbox、取消、恢复 | PostgreSQL 与多进程环境的部署验收 |
| 人工审核 | 当前修订、精确输出哈希、依赖指纹、职业角色与职责分离 | 正式业务签署及组织授权流程 |
| 智能规划 | 冻结上下文、结构化 proposal、限额/工具白名单、人工 apply | 已配置 LLM 供应商的部署验收；模型不能绕过网关执行 |
| 工程工具 | 受控 scene JSON、结构校验、确定性草稿 IR、显式 MOCK | SOLIDWORKS 授权 Worker、CAD 转换、真实运动/碰撞仿真及认证控制器后处理 |
| 展示视频 | 素材引用准备，Ark 创建/查询适配器，未知结果核对与预算台账 | 真实付费联调、受控原片托管、生成视频归档、人工视觉审核 |
| 造价与融资 | Decimal 计算、现金流、贷款摊还、三值规则筛选、证据检索与草案 | 真实有效报价、劳动成本、银行产品库、企业财务及授权输入 |
| 银行交付 | 申请资料草案、发布清单、人工跟进的证据工件 | 真实银行授权 API 或人工提交、审批与放款结果回录 |

工具执行成功、领域检查通过、人工审核通过和发布完成是不同状态。工程 MOCK 中的 `UNKNOWN` 检查不能变成真实工况的“通过”；AI 展示视频不能作为碰撞、生产节拍或财务收益的证据。

## API 约定与最小操作

除 `/health` 和 `/api/v1/health` 外，业务 API 使用 `Authorization: Bearer <token>`。工作台入口 `/` 为公开静态资源，里面没有项目数据或令牌。请求不能覆盖 `tenant_id`、`actor_id`、审核人及内部控制字段。JSON 请求实行严格字段类型、有限数值及大小限制。

所有创建 Run、工具调用、重跑、工作流、发布和 proposal 的请求都需要 `Idempotency-Key`：8–160 位字母、数字、点、冒号、下划线或连字符。相同键和相同请求返回原结果；相同键配不同请求返回 409。网络结果未知时先查询已有记录，不要直接生成新键重提付费请求。

以下示例假定 `TOKEN` 已在本地终端安全设置。所有 ID 和 SHA 应从实际 API 返回值取得。

```bash
curl -sS http://127.0.0.1:8765/api/v1/projects \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"码垛改造项目","budget":"0.00"}'
```

上传、基线和任务请求体分别为：

```text
POST /api/v1/projects/{project_id}/artifacts
Content-Type: multipart/form-data
file=<本地文件>; kind=source; classification=INTERNAL
```

```json
{
  "name": "现场证据基线 v1",
  "change_kind": "INITIAL",
  "bindings": [
    {
      "role": "source",
      "artifact": {"artifact_id": "返回的真实 ID", "sha256": "返回的 64 位 SHA-256"}
    }
  ]
}
```

基线路径为 `POST /api/v1/projects/{project_id}/baselines`。创建阶段任务使用：

```text
POST /api/v1/projects/{project_id}/runs
Idempotency-Key: caller-generated-unique-key
```

```json
{
  "stage": "requirements",
  "baseline_id": "返回的真实基线 ID",
  "plan": [
    {"tool": "documents.parse", "params": {"parser_profile": "utf8-structured-v1"}}
  ]
}
```

返回 202 表示请求已持久化。Worker 执行后，用 `GET /api/v1/projects/{project_id}/runs/{run_id}` 查看状态、产物、调用记录与审核；读取 `/context` 查看冻结输入。解析文档得到 `extracted_document` 后，仍需人工整理并绑定阶段所需的 `requirements` 等产物，才能审核。

人工产出使用 `/runs/{run_id}/outputs`：

```json
{
  "expected_revision": 4,
  "bindings": [
    {"role": "requirements", "artifact": {"artifact_id": "真实 ID", "sha256": "真实 SHA-256"}}
  ]
}
```

读取最新 Run 后向 `/runs/{run_id}/reviews` 提交：

```json
{
  "expected_revision": 5,
  "target_refs": [{"artifact_id": "真实 ID", "sha256": "真实 SHA-256"}],
  "decision": "APPROVE",
  "comment": "逐项核对后的复核意见"
}
```

`expected_revision` 必须来自最新服务端状态，`target_refs` 必须覆盖当前全部输出。试点/生产环境还检查复核角色与发起人分离。demo 管理员特例会明确留在审核记录中。

## 主要接口

所有路径以下表 `/api/v1/projects/{project_id}` 为前缀（工具和用户除外）：

| 方法 / 路径 | 用途 |
|---|---|
| `GET /api/v1/tools` | 工具注册、参数契约、队列与实际能力声明 |
| `POST /api/v1/users`、`POST /members` | 租户成员令牌与项目角色管理，仅相应管理角色可用 |
| `GET /artifacts/{id}`、`GET /artifacts/{id}/content` | 工件元数据与鉴权下载 |
| `POST /baselines/{id}/promote` | 以项目 `expected_revision` 切换当前基线并评估下游失效 |
| `POST /runs/{id}/invocations` | 在阶段工具白名单内入队执行 |
| `POST /runs/{id}/input-reviews` | 审核付费工具的精确输入/参数/费用上限；调用携带 `approval_id` |
| `POST /runs/{id}/cancel`、`POST /runs/{id}/reruns` | 取消及新执行实例；不覆盖旧记录 |
| `POST /invocations/{id}/reconcile` | 用有哈希的提供商凭证核对未知外部结果与实际费用 |
| `POST /artifacts/{id}/media-registrations` | 将视频与仿真证据、时长、受控地址绑定 |
| `POST /knowledge`、`POST /knowledge/{id}/reviews` | 入库来源可追溯片段；审核后才可作为已核验检索证据 |
| `POST /workflows`、`GET /workflows/{id}` | 启动/查看 T01–T10 工作流及其实际 Run |
| `GET /events?after=0&limit=100` | 增量持久化审计事件，响应含 `next_cursor` |
| `POST /publications` | 生成精确版本发布清单；不代替实际对外提交 |
| `GET /runs/{id}/planner-context` | 含上下文哈希的规划输入 |
| `POST /runs/{id}/proposals` | 保存模型/人工结构化提案，需要幂等键 |
| `POST /runs/{id}/proposals/{proposal_id}/apply` | 检查最新修订后应用提案，由 Worker 执行 |

错误响应为 `code/message/trace_id/retryable/details`。过期修订、幂等冲突和不可变证据不匹配会返回可识别错误；不要靠 UI 侧假进度或无条件重试掩盖。

## 配置与执行环境

| 环境变量 | 含义 |
|---|---|
| `HARNESS_DATA_DIR` | 本地对象与作业根目录，默认 `.harness` |
| `HARNESS_DATABASE_URL` | 默认 SQLite；可配置 PostgreSQL URL |
| `HARNESS_ENV` | `demo`、`pilot`、`production`，默认 `demo` |
| `HARNESS_ENABLE_OIP` / `HARNESS_OIP_PATH` / `HARNESS_OIP_COMMIT` | 新工程底座开关、安装目录与固定提交 |
| `HARNESS_OIP_NODE` / `HARNESS_OIP_TIMEOUT_SECONDS` / `HARNESS_OIP_TEMPLATES` | Node 执行文件、超时与部署批准的模板 |
| `HARNESS_LLM_BASE_URL` / `HARNESS_LLM_API_KEY` / `HARNESS_LLM_MODEL` | 预留规划模型配置；当前版本不自动调用 LLM，使用外部生成或人工录入的结构化 proposal |
| `HARNESS_ENABLE_SEEDANCE` | 默认为 false，真实付费调用需部署方显式开启 |
| `ARK_API_KEY` / `HARNESS_SEEDANCE_MODEL` | Ark 密钥与当前账号已开通的模型/推理接入点 ID；代码不猜测模型 ID |
| `HARNESS_MEDIA_HOSTS` | 允许供应商读取的精确媒体域名白名单 |
| `TEMPORAL_ADDRESS` / `TEMPORAL_NAMESPACE` | 可选 Temporal 服务地址与命名空间 |

`--data-dir` 会选用该目录的 SQLite，除非同时显式提供 `--database-url`。这样可避免调试目录意外复用环境变量中的生产数据库。

使用 PostgreSQL 和 Temporal 扩展：

```bash
python -m pip install -e '.[dev,postgres,temporal]'
engineering-harness temporal-worker --data-dir .harness
engineering-harness temporal-start --data-dir .harness WORKFLOW_ID
engineering-harness temporal-wake --data-dir .harness WORKFLOW_ID
```

Temporal 需要另行运行服务，上述命令才会连接它；不会下载或自动启动 Temporal。当前本地测试不等于已完成外部 Temporal 集群、PostgreSQL、高可用或真实供应商集成验收。Worker、API 和 Temporal 必须共享同一业务数据库及工件存储。

## 容器部署模板的验证状态

仓库提供 [Dockerfile](Dockerfile)、[compose.yaml](compose.yaml) 和 [.env.example](.env.example)。Compose 将 API、Worker、PostgreSQL 分开运行，API 宿主机端口只绑定 127.0.0.1，API 与 Worker 共用业务数据库及工件卷。数据库密码和 URL 需要部署方填写，密码在数据库 URL 中应正确编码。

**当前尚未执行 Docker 镜像构建、Compose 启动或 PostgreSQL 容器集成验证。** 本地 Python 测试、SQLite 演示与 wheel 构建通过，不代表容器环境、备份恢复或多进程高可用已验收。外部部署前还需锁定已审查的镜像/依赖版本并完成上述检查；不要直接把模板视为已验收的生产部署。

## 验证与代码导航

```bash
python -m pytest -q
```

HTTP 测试覆盖身份校验、可信字段拒绝、严格 JSON、请求大小、附件下载、幂等、版本审核和跨租户隔离。核心及适配器测试覆盖持久化、租约恢复、付费未知结果、工程能力边界、确定性财务与规则筛选。视频适配器测试使用 MockTransport，不发起付费调用。

- [API 与请求模型](src/engineering_harness/api.py)
- [完整 Harness 运行规范与技术方案差异](docs/HARNESS.md)
- [服务端权限/状态/审核边界](src/engineering_harness/service.py)
- [持久化 Worker](src/engineering_harness/worker.py)
- [本地演示](src/engineering_harness/demo.py)
- [领域工具合同与计算口径](docs/domain-tools.md)
- [工程、视频适配器与官方接口依据](docs/engineering-tools.md)
- [工具注册表](src/engineering_harness/contracts/tool-registry.v1.json)
- [十阶段定义](src/engineering_harness/contracts/workflow.palletizing.v1.json)

真实部署前应完成实际模型/控制器适配与认证仿真、企业身份接入、受控媒体存储与生成结果归档、项目数据迁移/备份恢复，以及真实产品知识库和人工银行交付流程。当前代码将这些边界显式保留，不将演示成果自动提升为对客结论。
