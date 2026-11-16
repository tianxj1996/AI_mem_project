# AI 工程科平台 Harness 运行规范

版本：与 `ai-engineering-harness 0.2.0` 代码配套。核对日期：2026-11-16。

V2 的 CAD 受理、后台工艺/控制执行、OIP 适配器、客户只读投影、发布版本与变更状态详见 [CAD 后台交付与 Web 仿真接入](CAD后台交付与Web仿真接入_V2.md)。旧 IERAgent 已停用；此前 V1 档案仅用于追溯。

本规范说明当前可运行的执行核心。业务定位是面向企业产线改造的咨询与内部专业服务平台，最小场景是机械臂码垛；项目依次交给现场、工艺、控制、媒体、造价、融资与银行服务人员。本版本把这条链路落实为有版本、有证据、有权限、有人工复核的任务执行系统。

**当前交付是可运行 Harness 核心与明确范围的工具适配器，不是生产认证、机器人安全验收或银行授信系统。** 文档按实际代码描述；技术方案中尚未接通的能力在末尾单列，不把配置项、Mock 结果或合成演示当成外部能力已验收。

关联文件：

- [经营、融资与文档工具的输入契约](domain-tools.md)
- [工程与视频工具的实际能力](engineering-tools.md)
- [核心服务](../src/engineering_harness/service.py)、[Worker](../src/engineering_harness/worker.py)、[持久化存储](../src/engineering_harness/storage.py)
- [模型提案边界](../src/engineering_harness/planner.py)、[HTTP API](../src/engineering_harness/api.py)、[CLI](../src/engineering_harness/cli.py)
- [可选 Temporal 驱动](../src/engineering_harness/temporal_runtime.py)
- [原始总体技术方案](../../outputs/platform-harness-v1/01-总体架构与实施计划.md)、[原始运行与工作流方案](../../outputs/platform-harness-v1/02-Harness运行与工作流.md)

## 1. 执行体系与责任边界

系统分为 API/内部工作台、可信服务层、持久化队列、工具 Worker、资产存储和审批账本。API 只创建任务、提交工具请求与记录人工操作；耗时工具由独立 Worker 执行。模型可以提出计划，最终权限、版本、预算、可调用工具与审批有效性都由服务端检查。

```text
企业需求 / 现场资料 / 工程师交付 / 银行产品资料
                        │ 上传不可变资产
                        ▼
            项目 → 基线 → 阶段 Task → Run
                        │
        人工计划或外部模型提案 JSON（待人工应用）
                        │
                        ▼
       工具网关：ACL、角色、Schema、基线、预算、精确审批
                        │ 事务提交 invocation / event / outbox
                        ▼
       原生 Worker 或可选 Temporal 驱动 → 同一 Worker 协议
                        │ 租约 / fence / heartbeat
                        ▼
       本地确定性工具、工程适配器、配置后的视频提供商
                        │ ToolResult + 不可变产物 + checks
                        ▼
            缺项补正 / 复核 / 阶段扩展 / 对账
                        │
                        ▼
      当前版本发布清单 / 贷款申请草案 / 人工跟进证据
```

核心约束：

1. 企业数据不是指令。资料文本、检索片段、模型输出都不能创建任意 shell、Python、SQL 或外部 HTTP 调用。
2. 工具执行成功、领域检查通过、人工审批、客户发布、银行批准是不同事实。
3. 工程录屏与 AI 展示片分开。展示片不作为碰撞、可达性、节拍或 ROI 的证明。
4. 任何金额未知必须保留未知。外部服务成功但费用未取得时，仍保留费用预留与待对账状态。
5. 重跑产生新的 Run；既有结果、审批、事件和外部任务归属保留，不能就地覆盖历史。

## 2. 阶段工作流

工作流定义来自 `contracts/workflow.palletizing.v1.json`，服务按定义建立阶段 Run。当前是 T01–T10 顺序推进；每一阶段经人工 APPROVE 后，已批准输出进入新的基线，再创建下一阶段。

| 阶段 | 内部 stage | 核心交付角色 | 当前复核角色 |
|---|---|---|---|
| T01 需求确认 | `requirements` | `requirements` | `project_manager` |
| T02 现场采集 | `survey` | `survey_dataset`,`survey_report` | `field_engineer` 或 `process_engineer` |
| T03 工艺建模 | `process_model` | `scene`,`model_manifest`,`bom`,`process_task` | `process_engineer` |
| T04 控制与仿真 | `control_simulation` | `program_ir`,`simulation_result`,`trajectory`,`simulation_video`,`engineering_review` | `control_engineer` |
| T05 客户可视化 | `visualization` | `approved_video`,`technical_package` | `media_reviewer` |
| T06 造价与经营测算 | `investment` | `cost_result`,`cashflow_result`,`funding_need` | `cost_engineer` |
| T07 融资匹配 | `loan_match` | `loan_match_result`,`loan_terms`,`drawdown_plan` | `finance_engineer` |
| T08 融资后重算 | `finance_recalculation` | `final_cost_result`,`final_cashflow_result`,`debt_schedule` | `finance_engineer` |
| T09 方案与材料发布 | `publication` | `report`,`report_manifest`,`application_package` | `publisher` |
| T10 申请跟进 | `application_followup` | `application_evidence` | `bank_operator` |

T01–T09 每个 Run 最多 12 次工具决策、2 次重新规划；T10 无自动工具，是人工跟进证据阶段。阶段必需输入角色与工具必需输入角色分别校验：例如 T06 的阶段资料齐备，不意味着 `cost.calculate` 所需的 BOM、报价和成本参数自动齐备。

工具输出角色也不一定等于阶段最终交付角色。例如 `documents.parse` 产出 `extracted_document`，不能自动代表“需求已确认”；`cashflow.calculate` 产出 `cashflow_result`，最终融资重算阶段需显式选择/绑定 `final_cashflow_result`。专业人员使用输出绑定完成这种语义交付，所有绑定都保留精确资产版本。

当前顺序工作流不实现自动业务分叉、自动贷款条件协商或跨阶段优化收敛。成本/融资不同情景可以分别建立 Run；业务方决定采用哪个结果。工作流内上游重跑会把下游 Run 标记 STALE、取消尚未完成的本地执行、从工作流活动阶段映射移除旧下游；其历史证据保留。若下游还有已发送但未解决的外部调用，必须先对账才能重跑。`scenario_iteration` 初始为 1，整个工作流最多 3 轮，防止无限返工；这是有界人工迭代，不是自动贷款条件优化器。

## 3. 持久化实体与文件

当前使用 SQLAlchemy。业务聚合统一保存在 `aggregates` 表，字段为 `id,kind,tenant_id,project_id,revision,payload,created_at,updated_at`；`payload` 是 JSON。这里已实现的是统一聚合存储，没有宣称每个领域已经拆成独立规范化关系表。

| kind / 表 | 职责与关键绑定 |
|---|---|
| `tenant`,`user` | 租户、人员、启停状态、令牌哈希；明文令牌不入数据库 |
| `project`,`membership` | 项目、当前基线、预算、角色集合与访问密级 |
| `artifact` | 不可变内容的 ID、SHA256、MIME、大小、分类与服务器来源元数据 |
| `baseline` | 按 role 冻结资产引用；父基线、变更类型、内容指纹 |
| `workflow`,`task`,`run` | 业务工作流、阶段任务与具体尝试；Task 指向当前 active Run |
| `invocation` | 一次工具请求；参数、输入、指纹、重试次数、租约、fence、发送状态、费用预留及结果 |
| `review` | 阶段输出复核或付费输入复核；复核人、精确对象、版本与决定 |
| `proposal` | 外部结构化提案、上下文哈希、校验结果和人工应用记录 |
| `external_job` | 供应商任务与租户、项目、Run、创建 invocation 的归属 |
| `reconciliation`,`budget_entry` | 人工外部结果/费用核对证据、一次性结算流水 |
| `knowledge` | 来源片段、定位、有效期、密级及独立核验人 |
| `publication` | 当前版本的发布资产清单、受众、相关复核和清单哈希 |
| `events`,`outbox`,`inbox` | 事务事件、待交付事件、按消费者去重记录 |
| `idempotency` | 请求作用域、键、规范化指纹和首次结果 |

对象文件使用内容寻址目录：

```text
HARNESS_DATA_DIR/
  objects/<tenant_id>/<project_id>/<sha256>
  jobs/<tenant_id>/<invocation_id>/<fence>/
```

上传时对原始字节计算 SHA256，临时写入、`fsync` 后原子替换；重复内容可共享同一物理文件，但仍有独立资产记录。下载/工具读取时再次验证内容哈希。用户不能通过工具参数指定任意磁盘路径；文件名剥离路径部分。原始文件不被工具原地改写。

数据事务与文件系统不是同一个分布式事务：事务回滚可能留下未引用的内容文件。当前没有自动孤儿文件回收、对象生命周期规则、远端对象存储、KMS 加密或法律留置管理；维护时不能仅按“没有在当前基线出现”就删除文件，还需考虑历史 Run、审批、对账和审计引用。

## 4. 基线、依赖与精确版本

资产引用至少含 `artifact_id,sha256`，服务器补充已知 MIME 与大小。相同 role 只能绑定一个明确版本；引用哈希不匹配返回 `HASH_MISMATCH`，跨项目/租户资产不可绑定。

基线类型：

- `INITIAL`：初始输入集合。
- `STAGE_EXTENSION`：增加阶段交付，不能替换已经存在且不同的 role 引用。
- `REVISION`：有意修改已有输入版本；须重新评估依赖。

Run 初始记录阶段必需输入，实际调用工具时继续把被消费的基线角色加入 `consumed_baseline_refs`。推广新基线时逐一比较这些已消费引用；任何引用改变，Run 标记 `validity=STALE`。纯粹增加下游角色不会让未消费该角色的上游 Run 无故失效。

知识检索调用还冻结 `knowledge_snapshot`（条目 ID、修订号、源 SHA256），并将其记入 Run 的 `consumed_knowledge_refs` 和依赖指纹。排队后新入库的资料不会混入已提交的检索；条目修订、撤回或核验人权限变化会使相关依赖失效。Worker 在读取和结果提交时重新核对。这一版保守地冻结当前可访问的已核验候选集合，尚未使用向量索引快照。

失效状态与执行状态分开。例如外部服务仍在运行时可以是 `WAITING_EXTERNAL + STALE`。迟到产物仍可为审计保存并标记 `stale_on_arrival`，但不能成为新基线的有效批准证据。旧 Run 不通过“改回状态”恢复；修订输入后建立后继 Run。

对话、知识片段或模型提供的 `status=APPROVED` 不能替代服务器复核记录。服务器给人上传资产写入 `origin=HUMAN_UPLOAD,trusted_review=false`；工具产物写入工具、invocation、基线和依赖指纹，不允许适配器自行冒充系统审批。

## 5. 状态语义

### 5.1 Run

| 状态 | 意义与下一步 |
|---|---|
| `READY` | 阶段输入齐备，可以排队或继续计划 |
| `RUNNING` | Worker 已领取当前调用 |
| `WAITING_INPUT` | 阶段输入/输出不足、领域缺项、硬检查失败、计划被阻断或人工要求补数 |
| `RETRY_WAIT` | 可安全重试的调用等待持久化退避时间 |
| `WAITING_EXTERNAL` | 已知供应商任务受理，等待查询或人工结果核对 |
| `RECONCILING` | 外部请求结果未知，禁止重新创建，等待对账 |
| `WAITING_REVIEW` | 所需交付角色已齐，可由有权复核人审查 |
| `SUCCEEDED` | 当前 Run 经人工 APPROVE；不等于银行批准或工程现场验收 |
| `FAILED` | 不可继续的执行错误或重试耗尽 |
| `CANCEL_REQUESTED` | 本地要求取消，但外部执行/费用尚未解决 |
| `CANCELLED` | 本地执行终止，或外部待核对事项已有终态 |

另有 `CURRENT/STALE` 有效性及 Task 的 active Run 指针。状态、有效性、是否 active 必须一起判断。

### 5.2 invocation 与 ToolResult

invocation 状态包括 `QUEUED,RUNNING,RETRY_WAIT,ACCEPTED,UNKNOWN,SUCCEEDED,FAILED,CANCELLED`；工具返回的公共结果只允许 `SUCCEEDED,FAILED,ACCEPTED,UNKNOWN`。公共 ToolResult 包含：

```text
request_id / invocation_id
status / execution_mode / evidence_class
output_refs[] / domain_checks[] / missing_fields[]
error / external_job / usage / completed_at
```

`execution_mode` 为 `live/mock/replay`，并不意味着所有工具支持这三种方式；兼容 `simulation.run` 仅支持明确 mock；新 `oip.project_test` 真实执行可信模板，仍返回 `PROVIDED` 并保持通用工程判定 UNKNOWN。`evidence_class` 为 `MOCK,PROVIDED,ENGINEERING_SIMULATION,CONTROLLER_VERIFIED,FIELD_MEASURED`。本地财务计算的 `live+PROVIDED` 表示实际运行确定性程序、使用已提供的输入，不表示输入已由银行或审计师确认。

每项检查必须有 `check_id,status,scope,reason,evidence_refs`。缺项必须有 `field,owner_role,reason`。结果信封经 JSON Schema 验证；工具输出角色必须属于注册表、输出角色和检查 ID 不能重复。领域 `FAIL` 或 `missing_fields` 会阻止进入可批准状态；重新绑定同一份存在缺项的工具产物不能消除该障碍。

## 6. 身份、权限、密级与复核

### 6.1 身份与数据访问

API 使用 Bearer token。最初管理员只能通过本地 CLI 初始化，无 HTTP bootstrap 入口。令牌随机生成、数据库仅存哈希；用户停用或令牌轮换后旧令牌失效。当前未接企业 SSO、OIDC、MFA 或自动到期令牌，部署方不能把这种本地认证形态当成已完成企业身份治理。

客户端不得设置 `tenant_id,actor_id,principal,request_context,context,reviewer_id,operator_id` 或私有下划线字段来伪造上下文。项目成员才能访问项目；跨租户对象按不可访问处理。只读 `viewer` 是内部角色，不能写入；独立 `customer` 账号只能使用客户发布投影和变更申请接口，不能进入内部读取或写入作用域。创建/操作阶段任务与绑定交付要求该阶段专业角色；`project_manager` 可以协调全部阶段。项目负责人管理项目成员和角色；租户管理员管理用户。租户管理员在没有显式项目成员记录时获得服务端管理访问，但 pilot/production 中仍不能绕过专业复核与执行/复核分离。

密级从低到高为 `PUBLIC < INTERNAL < CONFIDENTIAL < RESTRICTED`。上传与读取资产都比较成员 clearance；构建模型上下文时隐藏无法读取的资产角色。工具产物的有效密级至少是所消费输入的最高密级；工具可以提高密级，不能降低。知识检索结果另按命中片段保留受限分类。

工作流详情对无权读取的节点返回 `run=null,restricted=true`，避免绕过独立 Run 的读取权限。演示资产还保存服务器写入的 `demo_only` 标记；输入带有该标记时派生产物继续保留，切换环境变量不会把演示资料升级为正式交付证据。

Run 详情根据已消费输入与输出资产检查密级；Run 列表跳过当前用户不能读取的记录；invocation 详情也核对输入与输出访问权限。模型上下文仅保留可读资产并列出被隐藏的角色。当前仍没有逐字段财务脱敏、审批意见独立分级或全套隐私策略引擎；项目状态、事件及其他元数据界面需要结合企业制度进一步评审，不能把本实现的 RBAC/clearance 说成已经完成企业全部数据分类制度。

### 6.2 阶段复核

请求必须同时提交当前 `expected_revision`、APPROVE/REJECT、非空意见和全部当前输出的精确 ID/SHA。多审批页面并发时旧 revision 返回 `STALE_REVISION`。

pilot/production 要求复核人具有该阶段专业角色，且不同于 Run 发起人。DEMO 环境允许租户管理员作明确 `demo_exception`，用于隔离控制流演示；此例外不能迁移到正式环境，也不能支持客户/银行发布。

复核的持续有效性会重新检查：Run 是否 active、依赖是否 stale、输出指纹是否仍一致、复核人是否启用、专业角色是否仍在、是否仍能访问目标密级。复核人停用、撤角色或降低 clearance 后，旧审批不再支持发布。

正式控制仿真批准还要求结构化仿真证据中必要检查全部 PASS：`reachability,collision,joint_limits,tcp_calibration,payload,io_sequence,cycle_time,controller_compatibility`；必须是 live 结果和可信工具来源的相应工程证据类别。上传一份“全部 PASS”的 JSON 不构成可信仿真；当前 mock 适配器无法通过此门。

### 6.3 付费输入复核与发布

`video.create` 先复核精确 `tool+params+inputs+max_cost`，正式环境需独立 `media_reviewer`。普通镜头 JSON 的 `review_status=APPROVED` 只是输入条件，不替代本系统 `input-reviews`。审批只授权匹配的请求，不能改提示词、素材、任务类型或费用上限后复用；同一次批准不能重复消费。排队后 Worker 领取前再次检查复核是否有效。后续拒绝或撤权会阻止尚未发出的请求。

发布者须有 `publisher`。发布清单中的每个资产必须有当前有效的精确版本复核；客户/银行受众还必须被当前 `publication.authorize` 的精确目标集合覆盖，不能拿项目中无关的发布复核放行其他资料。付费输入复核不属于发布批准。

当前发布创建的是不可变清单与 `READY_FOR_MANUAL_DELIVERY` 状态，**没有自动邮件、客户门户投递、银行递交或签章**。DEMO 只允许 internal 发布。企业授权书、贷款材料真实性与银行实际受理结论仍需人工业务流程确认。

## 7. 幂等、事务、租约与恢复

### 7.1 事务与并发

SQLite 本地部署使用 WAL 和 `BEGIN IMMEDIATE` 串行化写事务；适合单机验证。PostgreSQL 写事务使用统一 advisory lock 维护相同的串行边界。该选择保证预算、租约、幂等与事件状态的简单一致性，但目前是粗粒度锁，不能声称已具备高吞吐多租户隔离性能。

创建 Run、workflow、invocation、publication、proposal 等需要作用域内幂等键；HTTP 键格式为 8–160 位字母数字或 `._:-`。请求使用 RFC 8785 规范化 JSON 指纹。同作用域同键同请求返回首次结果，同键不同请求返回 `IDEMPOTENCY_CONFLICT`。业务操作、幂等记录、事件和 outbox 在同一数据库事务提交。

幂等键不是权限替代物，也不是供应商幂等证明。调用方重试时必须保留同一个键与相同载荷；出现 UNKNOWN 后更换键再次创建不属于安全重试。

### 7.2 Worker

原生 Worker 执行顺序为 `recover_expired → schedule_plans → claim → execute → complete`。排队计划每步都通过普通工具网关，不能由持久化 plan 跳过 ACL、角色或预算。每个 Run 同时只允许一个未解决调用；已受理外部任务的状态查询有专门例外。

领取时核对发起人当前权限、输入资产权限与哈希、active Run、当前基线以及付费审批，随后写入 Worker ID、attempt、递增 fence 和 lease_until。任务在独立 `jobs/.../<fence>` 目录执行。心跳按租约间隔延长租约，超出工具注册的 deadline 后停止正常续约。

完成时核对 Worker ID、fence、状态和租约；旧 Worker、取消后的 Worker 或已被接替的 Worker 的迟到结果被拒收并产生审计事件。这个 fence 比“进程还活着”更可靠：旧进程可能继续运行，但不能覆盖新执行记录。

安全本地工具在租约过期后进入 `RETRY_WAIT`，以 `min(60,2^attempt)` 秒退避，受各工具 maximum_attempts 限制。达到上限进入 FAILED。数据库保存队列与结果，因此 API/Worker 进程重启不会丢失已提交调用。

**当前没有通用 OS 级强制终止沙箱。** 心跳失效不能杀死不配合的 Python 线程，也不能撤销已发出的远端请求。工具适配器必须自己设置网络/子进程超时；实机、CAD 和 GPU worker 的进程隔离与资源配额属于接入验收内容。

### 7.3 事件交付

事件表提供租户/项目隔离、递增游标和查询。`consume_outbox` 与本地 projection 写入、inbox 去重在一个事务中，消费者失败会整体回滚。同一消费者不会重复投影同一 event_id。

这不是对任意外部系统的“恰好一次”承诺。远端消息/搜索索引/通知接入需独立 dispatcher 和接收端 event_id 幂等；当前没有自动 Slack、邮件、短信通知。

## 8. 预算、UNKNOWN 与人工对账

### 8.1 本地费用账本

项目保存 `budget_cents,reserved_cents,spent_cents`。EXTERNAL_PAID 入队前要求正的 `max_cost`，检查预算余额并在同一事务预留。两个并发请求不能分别占用同一余额。无外部费用的本地工具返回 `actual_cost="0.00"`。

实际成本明确时结算：释放该 invocation 的全部预留，记入实际支出并建立唯一结算流水。未知成本用 null，不转为零。供应商视频返回 token usage 不代表已得到人民币费用，因此成功查询后仍可能 `billing_pending=true`、预留继续占用。

`max_cost` 是本系统的预留与人工审批范围，不是已验证的供应商硬计费上限。实际账单高于估算时必须按真实金额入账，再由运营处理超预算；不能为使报表好看把账单截成预留额。当前没有自动价格表更新、供应商账单拉取或异常支出报警，需人工检查。

### 8.2 先记发送意图

付费调用领取时在数据库先写 `send_state=SUBMITTING`，然后才执行网络创建。如果进程恰在记录之后、请求之前崩溃，也保守按 UNKNOWN 对待，因为系统不能凭本地痕迹证明供应商绝未收到。

发送状态主要为 `NOT_SENT → SUBMITTING → ACCEPTED/UNKNOWN → RESOLVED`。创建超时、连接异常、5xx 或缺有效 job ID 的响应按 `UNKNOWN`、`OUTCOME_UNKNOWN`、`retryable=false` 处理；Worker 不自动重发付费 POST，预算也不自动释放。

### 8.3 操作步骤

1. 在 invocation 中确认 `UNKNOWN/ACCEPTED` 或已知终态但费用未结算；不要换幂等键再创建。
2. 由项目负责人或 `finance_engineer` 查供应商任务列表、回执或账单。
3. 上传核对证据，取得不可变 `evidence_ref`，记录说明。
4. 调用 reconcile，提交 invocation 的当前 `expected_revision`、`outcome`、证据引用；已受理需要已知 provider_job_id。
5. 找到任务后以 `ACCEPTED` 绑定既有 job，继续 `video.get` 查询；不得创建替代 POST。
6. 终态明确且实际费用有证据时提交金额；同金额重复核对不会重复扣费，已结算不同金额返回 `SETTLEMENT_CONFLICT`。

已确定 SUCCEEDED/FAILED 的执行结果不能通过费用核对改写。任务号不能替换既有绑定，不能绑定其他调用已经占用的同账户任务号。当前部署只支持服务端配置的 `default` 视频账户，不接受客户端任意账户凭据。

本地取消不等于供应商取消。已发送请求进入 `CANCEL_REQUESTED`，保留预算，完成外部结果与费用核对后才能落为 CANCELLED。当前没有供应商远端取消适配器；操作员须按供应商实际能力处理。

## 9. 知识与 RAG 的证据链

当前实现的是授权范围内的**已核验文本证据检索**，没有远程 embedding、向量数据库或自动生成有保证的银行答复。

入库必须引用当前用户可读的资产；提交的 text 必须真实出现在 UTF-8 来源字节中。无法解码的 PDF/Office 需先由可靠提取器产生文本资产，不能只填写“来源文件名”。入库状态固定 PROVIDED，客户端传入 VERIFIED 不会得到自我核验权。

核验由 `project_manager / finance_engineer / process_engineer` 记录 APPROVE/REJECT；非 demo 环境录入人与核验人必须不同。服务端检索候选只包括当前仍有效的核验：核验人启用、角色仍在、仍可访问来源。撤权后旧条目会退出候选。

工具还检查有效日期、归档状态、来源 ID/SHA、定位与相关性。英语按词项、中文按单字/双字词项匹配；分数是词项重叠数，不能解释成可信度或批准概率。没有符合条件的资料返回空证据和 `INSUFFICIENT`，由银行组补库。

原文定位由资料提供者/核验人声明，当前服务只证明文本出现于来源，并不自动校验“第几页第几段”的语义位置。来源真实性、产品适用地区、更新时效与银行口径仍属于核验职责。检索文本保持 `UNTRUSTED_SOURCE_DATA`，不因“内部知识库”身份取得指令权限。

## 10. 模型提案接口

当前通过 `Planner(harness).context / record / apply` 接收外部生成的提案 JSON；模型可以是外部系统或人工编辑器。**模块不主动调用远端 LLM，不在 Worker 中循环让模型自由决定下一步，也没有已验证的 LLM token 费用结算。** `HARNESS_LLM_*` 配置字段目前是接入预留，存在配置不等于发生模型调用。

`context()` 返回用户可访问的运行上下文、`context_hash` 和响应 Schema。外部生成者必须携带此哈希提交；运行版本、可见输入或预算等上下文已变化时，旧提案返回 `STALE_MODEL_CONTEXT`。

合法响应示例：

```json
{
  "decision":"CALL_TOOLS",
  "reason":"先提取需求来源，交项目负责人确认。",
  "steps":[{"tool":"documents.parse","params":{"parser_profile":"utf8-structured-v1"}}],
  "missing_fields":[]
}
```

decision 仅有三种：

| 值 | 行为 |
|---|---|
| `CALL_TOOLS` | 至少一步已注册且当前阶段允许的工具；应用后进入普通队列 |
| `ASK_HUMAN` | 不允许附带工具步骤；设置 WAITING_INPUT，记录具体缺项 |
| `READY_FOR_REVIEW` | 不允许附带工具步骤；仍需检查阶段输入与交付是否齐备，不会自动批准 |

`record()` 校验有限 JSON、Schema、工具注册、参数结构、剩余决策数以及显式输入访问权限。通过时只保存 `VALIDATED` 提案，不执行工具。非法提案保存 REJECTED 记录；初次失败加两次格式修复最多容纳三次非法录入，此后转人工处理或重跑。

人工 `apply()` 再检查 Run revision、提案归属、尚无未解决调用，应用后标 APPLIED。已有计划的替换最多两次；已经消耗的工具决策不会因为换计划清零。工具网关在真正入队时继续检查输入是否属于冻结基线/本 Run 输出、角色是否齐备、付费审批与预算，记录通过不代表执行已获授权。

提案 `source_label` 只是未核验的外部标签，不能作为“某型号模型已调用”的证明。生产接入 LLM 还需实现模型凭据隔离、请求/响应脱敏、供应商调用幂等、token 与账单证据、费用预留、超时、重试策略和专门评测；这些未被当前本地模型提案测试覆盖。

## 11. HTTP 与操作入口

默认服务监听 `127.0.0.1:8765`，根路径提供内部工作台。health 和工作台静态壳可匿名读取；业务 API 都要求 Bearer token。API 返回 trace_id，JSON 请求最大 2 MiB，上传默认最大 256 MiB，并对分块传输实际接收体积设限。禁止未知请求字段与身份覆盖；JSON 不接受非有限值。

下载统一作为 attachment 与 `application/octet-stream`，避免把上传 HTML 当页面执行。响应设置 no-store、nosniff、CSP 和禁止 iframe 嵌入；工作台不把 token 写入 localStorage/sessionStorage。这些浏览器保护不能替代部署 TLS、网关限流与服务器文件权限。

主要 API，路径统一以 `/api/v1` 开头：

| 操作 | 入口 |
|---|---|
| 初始化账号 | 本地 `engineering-harness init`；无 HTTP 入口 |
| 创建/查询项目、成员授权 | `/projects`、`/projects/{pid}`、`/projects/{pid}/members` |
| 上传/查看/下载资产 | `/projects/{pid}/artifacts`、`.../{aid}`、`.../{aid}/content` |
| 冻结/推广基线 | `/projects/{pid}/baselines`、`.../{bid}/promote` |
| 创建/查看 Run 与上下文 | `/projects/{pid}/runs`、`.../{rid}`、`.../{rid}/context` |
| 提交工具 | `/projects/{pid}/runs/{rid}/invocations` |
| 查看工具执行 | `/projects/{pid}/invocations/{iid}` |
| 绑定输出/阶段复核 | `/projects/{pid}/runs/{rid}/outputs`、`.../reviews` |
| 付费请求精确输入复核 | `/projects/{pid}/runs/{rid}/input-reviews` |
| 外部结果/费用核对 | `/projects/{pid}/invocations/{iid}/reconcile` |
| 取消/后继重跑 | `/projects/{pid}/runs/{rid}/cancel`、`.../reruns` |
| 工作流 | `/projects/{pid}/workflows`、`.../{wid}` |
| 知识入库/核验 | `/projects/{pid}/knowledge`、`.../{kid}/reviews` |
| 媒体来源登记 | `/projects/{pid}/artifacts/{aid}/media-registrations` |
| 创建发布清单 | `/projects/{pid}/publications` |
| 模型规划上下文 | `/projects/{pid}/runs/{rid}/planner-context` |
| 记录/人工应用提案 | `/projects/{pid}/runs/{rid}/proposals`、`.../{proposal_id}/apply` |
| 事件游标/工具能力 | `/projects/{pid}/events?after=...&limit=...`、`/tools` |

完整请求字段以 `api.py` 的严格 Pydantic 模型、工具注册表与公共 JSON Schema 为准。模型提案同时提供上一节的 Python 边界和表中 HTTP 路由；记录提案需要幂等键，apply 需要最新 `expected_revision`。API 的外部任务查询需要服务端 `external_job_ref`，仅知道供应商 job_id 不能查询别的项目任务。

## 12. 启动、部署与配置

### 12.1 本地开发与隔离演示

在 `platform` 目录执行：

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -e '.[dev]'
.venv/bin/engineering-harness init --data-dir .harness --environment demo
.venv/bin/engineering-harness serve --data-dir .harness --environment demo
```

在第二个终端启动 Worker，使用相同数据目录、数据库和 environment：

```bash
.venv/bin/engineering-harness worker --data-dir .harness --environment demo
```

初始化会打印一次令牌，数据库只保存哈希；不要把终端输出、令牌或演示状态目录提交到源码仓库。`worker --once` 最多领取执行一项；`--queue finance --queue report` 可限定队列；不会自动创建模型或银行调用。

运行完全隔离的合成演示：

```bash
.venv/bin/engineering-harness demo --output .harness-demo/new-run
```

目录必须为空。演示显式不继承环境中的付费配置，使用独立 SQLite、禁用视频外部调用。它实际执行场景结构/草稿 IR/mock 工具和确定性财务计算，另运行全部十阶段的合成占位人工复核链。输出包含结果信封、资产、数据库、审计记录、`demo_summary.json` 和 `demo_report.md`。

演示中的 JSON 占位 `simulation_video/approved_video` 不是视频文件，审批是 demo_exception；“十阶段控制流成功”不能解释成真实工程全部完成、已有客户授权或银行已受理。

### 12.2 配置项

| 环境变量 | 作用与当前边界 |
|---|---|
| `HARNESS_DATA_DIR` | 资产、作业和默认 SQLite 根目录 |
| `HARNESS_DATABASE_URL` | SQLAlchemy URL；默认根目录中的 SQLite |
| `HARNESS_ENV` | `demo / pilot / production`；正式模式取消演示审批例外 |
| `HARNESS_ENABLE_SEEDANCE` | 默认 false；只有明确启用并完成供应商配置才允许适配器联网 |
| `ARK_API_KEY` | 服务端视频凭据，不进入模型输入/资产/错误文本 |
| `HARNESS_SEEDANCE_MODEL` | 实际获准调用的模型/端点标识；本次未实付费验证 |
| `HARNESS_MEDIA_HOSTS` | 允许给供应商读取的媒体精确域名列表 |
| `HARNESS_ENABLE_OIP` / `HARNESS_OIP_PATH` / `HARNESS_OIP_COMMIT` | OIP 开关、部署审查的安装路径与固定提交 |
| `HARNESS_OIP_TEMPLATES` | 由部署方注册的模板目录和哈希；输入只允许选择模板 |
| `HARNESS_LLM_BASE_URL / HARNESS_LLM_API_KEY / HARNESS_LLM_MODEL` | 预留配置；当前 Planner 不自动使用它们发起远程请求 |
| `TEMPORAL_ADDRESS / TEMPORAL_NAMESPACE` | 可选 Temporal 服务地址/namespace |

租约、最大上传、Worker 轮询间隔、Temporal task queue 等在 `Settings` 有默认值；并非每个字段都已映射为环境变量。CLI 的 `--data-dir` 同时选择该目录 SQLite，除非显式给出 `--database-url`。同一实例 API、Worker 和 Temporal activity 必须指向相同数据库与可共享的资产目录。

PostgreSQL 可安装 `.[postgres]` 并设置数据库 URL；这是代码支持的后端，当前验收重点在本地 SQLite，没有声称完成 PostgreSQL 实例实连、迁移升级、故障切换、负载或容灾验收。当前 schema 使用自动建表，没有完善的版本迁移工具。

### 12.3 可选 Temporal 驱动

可选依赖 `.[temporal]` 提供 `EngineeringHarnessDriver` workflow 和 `engineering_harness.tick` activity。业务状态仍以 Harness 数据库为准，Temporal history 只保存 scope ID 与紧凑状态，文件、凭据、审批和完整工具输入保留在 Harness 存储。

运行需已有 Temporal 服务：

```bash
.venv/bin/python -m pip install -e '.[temporal]'
.venv/bin/engineering-harness temporal-worker --data-dir .harness
.venv/bin/engineering-harness temporal-start --data-dir .harness workflow_example
.venv/bin/engineering-harness temporal-wake --data-dir .harness workflow_example
```

`workflow_example` 须替换成已持久化的真实业务 workflow_id。驱动通过 activity 调用相同 Worker，并限制在该工作流内；审批后可以 wake，空闲时也会按定时检查。workflow 定期 continue-as-new，防止无限增长 history。activity 自身重试仍通过本地账本、租约与 fence，不另开一条无保护的付费发送路径。

本次仅可确认适配器代码、activity 测试与 Temporal sandbox 准备检查；**未实连 Temporal server，未进行 history replay、服务重启或集群恢复验收**。默认可运行后端仍是原生 Worker。若选择 Temporal，先在测试环境验证；不要把两套驱动并发运行的锁安全性当作推荐部署方式。

### 12.4 容器模板

仓库提供 [Dockerfile](../Dockerfile)、[compose.yaml](../compose.yaml) 与 [.env.example](../.env.example)。Compose 分离 API、Worker、PostgreSQL，API 宿主机端口只绑定 127.0.0.1，API 与 Worker 共用业务数据库和对象卷。模板要求显式提供数据库密码及正确编码的数据库 URL；镜像以非 root 用户运行。

**本次没有执行 Docker 镜像构建、Compose 启动或 PostgreSQL 服务实连。** 模板是部署起点，不是生产认证。部署方仍需锁定审核过的镜像/依赖、配置密钥来源与 TLS、验证卷权限与备份恢复、验证多进程租约和实际网络边界。容器 `/health` 仅表明 API 健康入口可响应，不代表 CAD/GPU/视频提供商、账单或银行系统可用。

## 13. 运维与故障处理

### 13.1 日常检查

当前没有完整监控面板或 Prometheus 导出。运维应通过项目、Run、invocation、事件和数据库只读视图检查：

- WAITING_INPUT 的缺项责任人与停留时间；WAITING_REVIEW 的待复核版本。
- RUNNING 租约是否持续更新；RETRY_WAIT 是否耗尽重试；late_result_discarded 是否异常增长。
- UNKNOWN、WAITING_EXTERNAL、billing_pending 和长期未释放预留。
- STALE Run 是否仍被人员误当作现行交付，已撤权审核人的发布是否被阻断。
- 资产哈希失败、不可读文件、对象目录磁盘使用量、SQLite WAL/数据库备份状态。
- 知识有效期与审核状态、当前来源是否已经更新、未找到合格贷款产品的原因。

这些是操作建议与已存在状态字段，不代表已经部署对应自动告警。

### 13.2 故障处理表

| 情况 | 正确处理 |
|---|---|
| API 进程退出 | 重启并复用数据库/资产目录；已提交调用仍在队列 |
| Worker 本地工具崩溃 | 等租约恢复与安全重试；不要手改 invocation 为 SUCCEEDED |
| Worker 在付费发送附近崩溃 | 保留 UNKNOWN 与预留，依据供应商证据核对，不重发 POST |
| 同幂等键返回 409 | 对比原请求；不是通过换键强行绕过旧未知请求 |
| 版本冲突 | 重新读取 revision 与基线，决定继续、重新审批或建立新 Run |
| 已批准资料上游变化 | 新建 REVISION、标记依赖 stale、重新计算与复核 |
| 工具 CAPABILITY_UNAVAILABLE | 补装经过验证的适配器或由专业人员提供独立资料，不能无标识地切到 Mock |
| 产物不能读取/哈希不符 | 停止使用该证据，恢复原始对象与元数据后再检查所有引用 |
| 模型提案反复非法 | 达到修复上限后转人工；不允许模型绕过 Schema 或无限工具循环 |
| 真实账单未取得 | 保留 null 费用与预留，不以供应商“成功”代替结算 |

### 13.3 备份、发布与回滚

必须把数据库和内容对象一起备份，保持可恢复的同一时间边界。SQLite 使用可靠的数据库备份机制或停写快照；活跃 WAL 模式不能仅复制主 DB 文件就宣称备份完成。PostgreSQL 使用部署方的备份与恢复工具，资产目录需要配套版本保留。密钥和令牌不混入普通业务导出。

恢复后核对项目当前基线、active Run、未结算外部调用、资产哈希、事件游标和租约时间；不要把恢复出的 UNKNOWN 当作从未发送。演练应验证旧 Worker 的 fence 不能提交、现行角色仍有效、已结算流水没有再次扣费。

代码升级前运行契约与恢复测试；工具版本变化应保留旧结果的来源与版本。当前无自动数据库迁移/降级框架，不可直接对生产数据库试验破坏性 schema 修改。已有资产不回写，新结果形成新版本。

## 14. 验收方式与证据口径

在 `platform` 目录执行：

```bash
.venv/bin/python -m pytest tests -q
```

测试分别覆盖：

| 测试模块 | 能证明的行为 |
|---|---|
| `test_api.py` | 认证、严格请求、上传/分块限制、下载安全、服务器上下文、真实服务基本生命周期 |
| `test_core_security.py` | 跨租户隔离、受限资产与派生产物不降密、原文锚定、知识核验撤权、精确版本、阶段扩展、上游失效、审批撤权、并发预算、领域缺项不可重绑绕过、发布范围精确绑定 |
| `test_worker_recovery.py` | 幂等只执行一次、服务重启、租约恢复、fence、取消迟到结果、付费 UNKNOWN 不重发、跨项目外部任务隔离、一次结算、人工核对、审批撤回、outbox/inbox |
| `test_domain_tools.py` | Decimal、报价/税/成本树、月度现金流、折现、贷款宽限/尾差、DSCR、规则 DSL、检索过滤、草案与引用；全部使用可复算输入 |
| `test_engineering_tools.py` | 单位/坐标与结构、四轴约束、草稿 IR、mock 来源、冻结 IR 不匹配及未接通能力拒绝 |
| `test_video_tools.py` | MockTransport 下的请求字段、超时 UNKNOWN、状态映射、秘密文本不泄漏、媒体 URL 限制；不实际计费 |
| `test_planner.py` | 结构化提案、未注册工具拒绝、修复次数上限、上下文失效、模型不能跳过输出/人工复核 |
| `test_temporal_runtime.py` | 本地 activity 环境、工作流 sandbox 准备与作用域；不替代 Temporal server 实连验收 |
| `test_workflow.py` | 上游重跑退休旧下游、最多三轮场景迭代、阶段角色隔离、工作流详情密级隔离 |
| `test_cli_demo.py` | CLI 参数、包内资源和完整隔离演示的可运行性 |

合成金融基准：本金 120000、名义年利率 12%、期限 12 月、含 2 月本金宽限，等额本金结果利息总计 9000；零利率分币尾差守恒。示例成本 120000、月度经营现金假设下项目 NPV 24000、股权 NPV 15000、最低项目增量 DSCR 0.9091。它们证明程序在给定假设下的计算，不是任何真实企业的投资收益或授信结论。

正式试点验收至少还需真实现场输入闭环、CAD 工作站、机器人/夹具标定、可信仿真、控制器后处理验证、可靠工程录屏、真实提供商任务/账单核对、实际贷款产品资料复核、企业授权与资料真实性、部署恢复演练。通过当前软件测试不免除这些专业验收。

## 15. 与技术方案的差异和下一步接入

| 方案能力 | 当前实际实现 | 后续可验收接入点 |
|---|---|---|
| 企业项目全链路 | 十阶段状态、CAD后台受理、内部复核、客户只读发布与审批变更 | 真实企业试点、阶段 SLA、客户验收确认 |
| 可恢复 Harness | 持久化队列、幂等、租约/fence、事件、预算、精确审批 | PostgreSQL 实例压测、迁移、监控与灾备 |
| 多 Agent 智能协作 | 有界工具计划、外部 JSON 提案、人工 apply | 远程模型适配器、权限感知内容供应、LLM 费用证据与评测；未实现自治多 Agent 群 |
| Temporal 长事务 | 可选 driver/activity，复用权威服务与 Worker | 实连服务、history replay、重启/超时与运维演练 |
| 测绘与现场建模 | 基础结构、数值单位、来源和 frame 引用检查 | 全量现场 Schema、附件核验、测量精度/校准与现场专业签收 |
| SOLIDWORKS/STEP | OIP STEP→GLB 真实转换与 CAD 后台受理；原生 CAD export 仍不可用 | 原生装配导出、BOM、现场坐标配准与工艺语义 |
| 控制与仿真 | OIP 可信模板的真实 headless 控制逻辑测试；旧草稿 IR/mock 保留兼容测试 | 客户布局与程序装配、机器人运动/碰撞/产能验证、厂商控制器与录屏 |
| 数字孪生展示 | 工程录屏引用/镜头清单、视频创建/查询适配器 | 真实录屏采集、素材存储、正式模型可用性验证、输出视频受控归档 |
| Seedance 2.5 | 默认关闭的 Ark HTTP 集成；MockTransport 验证 | 实际账户/模型权限、真实付费与账单、临时 URL 归档；无自动实付费验收 |
| 经营测算 | 明确输入的 Decimal 成本、月度 NPV/回收期、单次提款贷款与项目 DSCR | 税务分项与抵扣时点、实际日计息/多提款/浮动利率、企业全口径 DSCR、IRR、需求与产能模型审查 |
| 银行知识/RAG | 原文锚定、独立核验、ACL、有效期、词项检索 | 正式产品库更新治理、可靠 PDF/OCR、向量检索对照评测与法规/区域适用复核 |
| 贷款方案与申请 | 三态硬规则筛选、材料清单、确定性草稿 | 银行正式接口、授信/签章/递交/放款回执；当前不自动贷款 |
| 企业安全与运营 | 本地 token、项目 RBAC/密级、审批/审计、浏览器基本安全 | SSO/MFA、密钥管理、TLS/限流、对象加密、留存/删除、监管及企业安全评审 |

每个后续适配器都应通过同一 `ToolContext → ToolOutput` 边界，声明实际能力、输入/输出角色、重试与副作用策略，提供真实验收样例，并让核心继续负责身份、版本、预算与审批。不能为了让演示流程全绿而跳过缺项、用 Mock 冒充 live，或将用户上传的“已批准”字段提升成系统权限。

### V2 运行增量

新增 `intake.py`、`customer.py`、`tools/open_industry.py`。`customer` 为独立外部账号，所有内部服务作用域拒绝其访问；客户页面只读取获准发布的精简投影，每次下载重新校验成员、密级和发布审批。CAD 受理由现场人员或项目负责人提交，由现有项目负责人身份协调后台转换，现场人员不获得通用工艺/控制角色。

CAD 受理事务固定源资料、manifest、基线和默认 Run；替换输入会清除工艺及下游派生成果的当前绑定，并使旧执行失效。已有客户交付时批准必须绑定最新发布哈希，单次消费，消费前再次检查审批人的当前权限；旧成果保留审计但失效后不再出现在客户当前有效成果列表。幂等重放仍检查读取权限。

新增测试包括 `test_cad_intake.py`、`test_customer_delivery.py`、`test_open_industry.py`。OIP CLI 实测与软件回归记录见 [v0.2.0 验证报告](../../outputs/harness-release-v0.2.0/验证报告.md)。
