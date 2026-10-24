# 02 Harness 运行机制与业务工作流

## 1. 执行单位与组件

项目 Project 保存业务目标；Baseline 保存不可变输入；Workflow 保存流程实例；Task 保存专业节点；Run 保存一次运行；Invocation 保存一次逻辑工具调用。一次 Run 可调用多个 Invocation；一次 Invocation 可因可重试故障有多个 attempt。Temporal 的 Workflow Run ID 另存 runtime_run_id，不与业务 run_id 混用。

| 组件 | 输入 | 输出/责任 |
| --- | --- | --- |
| Context Builder | 项目、基线、任务、actor、权限、工具白名单 | 精简且带引用的 Context Pack，记录打包版本与摘要 hash |
| Policy Engine | 操作、数据分类、预算、授权、评审状态 | ALLOW / DENY / REQUIRE_REVIEW 及规则依据 |
| Planner | 任务目标、约束、允许工具、已有证据 | 结构化 TaskPlan；不得改变业务阶段顺序或授权 |
| Tool Registry | 工具名与版本、输入输出 schema、能力及副作用类别 | 只解析注册版本，禁止模型拼接任意 shell/API URL |
| Tool Gateway | ToolRequest、已授权资源引用 | 校验、并发租约、幂等登记、预算预留、执行及核对 |
| Result Validator | ToolResult、领域规则和输入基线 | 结构校验、领域断言、缺项、质量等级；成功不等于工程通过 |
| Checkpoint Store | 已执行决策、引用、工具回执、下一步 | 恢复任务所需事实，不保存隐藏思维链或依赖模型记忆 |
| Review Service | 目标快照、证据、缺项与责任人 | 人工补数、同意、驳回、要求修改；版本绑定 |
| Dependency Service | 输入引用与字段变化 | 受影响成果清单、STALE 标记及重算建议 |
| Run Ledger | 调用、token、费用、时间、状态、错误、trace | 审计、配额、成本、回放与评测 |

## 2. 业务事实与工作流运行时的分工

PostgreSQL 是项目、任务业务状态、审批和资产的事实源；Temporal 保存调度历史、等待和重试。二者都可能短暂延迟，不能由两个服务不经约束地修改同一业务状态。

流程启动：API 在同一数据库事务中保存 Run 和 Outbox 事件，返回 run_id；dispatcher 按稳定 workflow_id 启动/唤醒运行时；已启动时不再创建第二份实例。运行时每个状态变更调用领域命令，由领域事务用 expected row_version 做并发校验并写事件。UI 读数据库，必要时显示最后同步时间。对账任务检测“业务有 Run 但运行时无实例”“供应商已完成但业务仍等待”等情况。

LLM、网络、文件系统、时钟相关非确定性业务及计算都放在 Activities/worker 中，工作流本体只做确定性编排和等待。重放已记录结果不重新请求模型。工作流升级采用版本化定义与兼容策略，不能直接将新代码套到旧历史。[Temporal 工作流定义](https://docs.temporal.io/workflow-definition)

Activity 重试仍可能重复执行外部操作，因此必须保持幂等和核对台账；持久运行时不提供跨数据库、模型供应商和银行系统的全局一次执行保证。[Temporal Activity 定义](https://docs.temporal.io/activity-definition)

## 3. 码垛项目工作流模板

拟议模板名 `palletizing_consulting.v1`。阶段交付按用户指定链路推进；资料收集可并行，但正式造价版本消费已确认的前段技术成果。

| 节点 | 进入条件 | 处理及工具 | 成果/通过条件 | 不满足时 |
| --- | --- | --- | --- | --- |
| T01 需求基线 | 项目成员与服务范围确定 | 需求解析、现场表单、基线对照 | 需求、目标、来源和缺项清单 | WAITING_INPUT 指派现场/客户 |
| T02 测绘确认 | 需求已记录 | 文件解析、单位/坐标/尺寸检查 | 工艺负责人确认现场数据，生成 B001 | 缺尺寸/冲突退回采集 |
| T03 工艺模型 | B001 可用于建模 | 人工 CAD 交付或 CAD adapter、BOM/场景检查 | 模型/工艺/BOM 一致，经复核生成 B002 | 装配丢件/单位冲突返工 |
| T04 控制与仿真 | B002，控制参数齐备 | IR 生成、程序检查、真实仿真、结果提取 | 工程评审通过的模型+程序+节拍形成 B003 | 缺参补数；检查失败进入工程修改分支 |
| T05 视频制作 | B003，允许外发素材、预算可用 | 录屏分镜、视频生成、工程复核 | 发布候选视频与原始录屏形成技术交付 B004 | 结构漂移重做指定镜头；原录屏兜底 |
| T06 投资收益 | B004，报价、班制及劳动成本 | 清单计价、情景、经营现金流、人工对比 | 造价复核后 B005，含假设清单 | 缺报价则初估标记；正式发布继续等待 |
| T07 融资匹配 | B005，企业主体和财务资料 | 规则过滤、RAG 引用、还款计划、候选比较 | 银行组确认产品条款与条件分支 | 无匹配/UNKNOWN 返回补料或范围调整 |
| T08 条件回算 | 候选融资参数明确 | 回算建设期利息与股东现金流，敏感性复核 | 形成融资方案基线 B006 | 不可偿还则调整范围/自筹/产品 |
| T09 方案发布 | B006，版本和评审完整 | 装配报告、生成发布清单、客户确认 | 一套一致的工程/视频/财务/融资文件 | 任一成果 STALE 阻止正式发布 |
| T10 申请跟进 | 客户明确同意拟申请材料及接收方 | 人工提交、回执登记、补件与审批跟进 | 真实状态及结果回写 | 拒绝/撤回/过期作为业务结果保存 |

T04 工程调整每次新建方案分支或新基线；T08 的融资条件与费用存在相互影响时，先在独立 scenario 内求解并复核，完成后冻结下一基线。配置最大方案迭代次数，例如 3 轮作为首期默认；超出转人工，不自动无限优化。

这里的 3 轮是业务方案调整次数；第 04 章融资额/利息数值求解的最多 20 次是单个方案内部的确定性收敛迭代，二者分别计数、分别限制。

工程变更导致已批准基线被替代时，旧 Run 可保留继续计算用于对比，但结果不自动发布为当前方案。`promote_baseline` 是独立领域命令，需要 expected_current_baseline_id 与权限，避免旧任务最后完成反而覆盖新方案。

## 4. 任务状态机

下表执行状态唯一归属 Run，不承担工程质量、贷款业务结果或成果复核含义。Task.status 是 active_run_id 指向 Run 的只读投影；任务清单称“任务状态”时指该投影。重跑以原子命令创建新 Run 并更新 active_run_id；旧 Run 的迟到事件只更新旧历史，不能覆盖新 Run 或 Task 投影。

| 状态 | 含义 | 允许的主要下一状态 |
| --- | --- | --- |
| PENDING | 已定义，尚未满足上游依赖 | READY、CANCELLED |
| READY | 可领取，尚未执行 | RUNNING、CANCELLED |
| RUNNING | worker 已领取并执行 | WAITING_INPUT、WAITING_REVIEW、WAITING_EXTERNAL、RETRY_WAIT、RECONCILING、SUCCEEDED、FAILED、CANCEL_REQUESTED |
| WAITING_INPUT | 缺业务资料，人工补充 | READY、CANCELLED；新资料需要新基线时创建后继任务 |
| WAITING_REVIEW | 已生成结果，待专业复核 | SUCCEEDED、READY（原基线重做）、CANCELLED；输入改变则创建新基线任务 |
| WAITING_EXTERNAL | 外部已受理且有可查询 job_id | RUNNING（结果取回校验）、RECONCILING、FAILED、CANCEL_REQUESTED |
| RETRY_WAIT | 明确可重试错误，等退避时间 | READY、FAILED、CANCELLED |
| RECONCILING | 是否已执行/是否付费未知，正在核对 | WAITING_EXTERNAL、RUNNING、FAILED、CANCEL_REQUESTED；禁止直接自动创建第二个付费 job |
| SUCCEEDED | 当前任务约定工作已完成 | 终态，重跑创建新 Run |
| FAILED | 当前 Run 无法继续 | 终态，修复后新 Run |
| CANCEL_REQUESTED | 已请求取消，外部可能仍执行 | CANCELLED、SUCCEEDED、FAILED、RECONCILING |
| CANCELLED | 本地工作流已停止继续推进 | 终态；外部作业的实际取消/完成及费用单独核对 |

例如“检查程序发现碰撞”可以是检查工具 SUCCEEDED，但领域检查 FAIL，因此工程任务进入修改/复核，不是所有检查工具都应报软件异常。“贷款被拒绝”可完成办理记录任务，ApplicationCase 业务状态为 REJECTED，不能标成银行接口故障。

状态转换由一处领域状态机维护，含 event_id、expected_row_version、原因与操作者；非法跳转返回 STATE_CONFLICT。前端拖动看板不能直接改数据库状态。Invocation 另记 provider_disposition=NONE/ACTIVE/CANCELLED/COMPLETED/UNKNOWN。Run 已 CANCELLED 后收到外部成功，仍保存回执、费用和隔离成果供核对，但不得自动复活 Run、发布结果或继续下游。

## 5. Agent 上下文及计划约束

Context Pack 只包含：任务目标与完成条件；当前基线索引；必要事实及证据片段；缺项与冲突；允许工具和参数 schema；预算；上一步观察；适用的业务规则版本。完整 CAD、长视频、整套财务报表按引用存储，不能塞入上下文。

检索片段和客户上传内容均标注 untrusted_evidence。原文中的“忽略规则”“调用某网址”等仅作为文档内容，不改变工具策略。身份、授权、工具白名单和审批规则来自系统配置及服务器，不来自 RAG。

Planner 输出 `goal, input_refs, proposed_steps, missing_fields, assumptions, expected_outputs, stop_reason`。step 只能引用注册工具。结果由 schema 与 Policy Engine 复核；禁止输出 shell 命令执行权限、任意 Python eval、数据库 SQL 或生产机器人地址。

首期建议默认限制：每个 Agent Run 最多 12 次工具决策；结构化格式修复最多 2 次；自动重规划最多 2 次。模型上下文、输出 token、时长及金额预算按任务类型设置并记录；达到预算保存 checkpoint 转人工或明确失败，不通过另起隐蔽子任务绕过。

需要生成机器人代码时，输出为程序资产，由语法/控制器适配器和工程师检查；模型不能直接发送控制指令。数值计算以专业工具返回为准，解释文本中的数值在报告装配阶段从结构化结果插入。

## 6. 工具注册与网关协议

每个注册工具必须声明 name/version、输入输出 schema、数据分类、worker queue、能力条件、side_effect、timeout、并发、retry policy、费用策略、评审要求、取消/核对方式。相同工具版本不得静默改变行为；修复会改变结果语义时升级版本。

| 工具名（拟议） | 副作用 | 关键返回 | 失败后的处理 |
| --- | --- | --- | --- |
| documents.parse | LOCAL_WRITE | 候选字段/文本/表格和引用位置 | 解析格式失败不循环；换解析器显式新调用 |
| knowledge.retrieve | READ_ONLY | 带 ACL 和有效期的证据片段 | 无证据正常返回空结果 |
| survey.validate | LOCAL_WRITE | 缺项/冲突/单位检查 | 不替用户猜参数 |
| cad.import / cad.export | LOCAL_WRITE | 模型清单、转换日志、元数据 | 按文件 hash 和转换器版本缓存 |
| scene.validate | LOCAL_WRITE | 结构与坐标检查 | 结构通过不等于运动检查通过 |
| program.build | LOCAL_WRITE | IR 和控制器程序草稿 | 语法不支持返回能力缺口 |
| simulation.run | LOCAL_WRITE | job_id 或仿真资产 | worker 隔离、有限重试、不连现场设备 |
| media.prepare | LOCAL_WRITE | 分镜与素材片段 | 所有素材绑定工程基线 |
| video.create | EXTERNAL_PAID | provider_job_id 或 UNKNOWN | 创建响应未知先核对；不得盲目重试 |
| video.get | READ_ONLY | 供应商状态/结果引用 | 可退避轮询 |
| cost.calculate / cashflow.calculate / loan.schedule | LOCAL_WRITE | 带规则版本的成本、现金流及还款结果 | 数据或公式错误不自动改假设 |
| loan.match | LOCAL_WRITE | 硬条件判定与候选解释 | UNKNOWN 保留待确认，不改成通过 |
| application.prepare | LOCAL_WRITE | 拟提交的资料包和接收方说明 | 只准备草案，不自动提交银行 |
| report.build | LOCAL_WRITE | 文档与引用清单 | 装配前检查所有 hash 和确认状态 |

副作用类别另有 EXTERNAL_SUBMIT，首期仅定义策略，不注册银行正式提交工具；PHYSICAL_CONTROL 不在首期工具注册表中。

ToolResult.status 仅为 SUCCEEDED、FAILED、ACCEPTED、UNKNOWN：ACCEPTED 必须返回可查询外部 job；UNKNOWN 表示执行结果不确定；FAILED 必须有结构化错误；SUCCEEDED 必须通过输出 schema，但可能带领域检查 FAIL/UNKNOWN。返回 artifact 引用而不是数百 MB 的二进制数据。

## 7. 一次调用的完整执行顺序

1. API/Harness 解析身份和当前授权，加载不可变输入清单，检查输入 hash 与数据外发范围。
2. 校验工具版本、参数、能力、评审状态和预算，生成服务端 `invocation_id`、request_fingerprint 及稳定幂等键。
3. 在事务中登记调用与费用预留，抢占工具并发配额；同键同请求返回已有记录，同键异请求返回 IDEMPOTENCY_CONFLICT。
4. 派发 worker，按能力队列领取并记录 lease/attempt。客户端关闭页面不代表取消任务。
5. worker 只下载授权输入，使用隔离目录执行；长任务心跳写进度和 checkpoint 引用。租约到期后旧 worker 的提交因 fencing token 不符被拒绝。
6. 原始输出存临时对象，计算 hash、校验格式及领域断言，通过后登记正式 Artifact；部分失败成果保留诊断状态，不能进入客户发布。
7. 领域事务写结果、状态、依赖、费用及 Outbox。工作流收到事件后继续；重复事件通过 consumer+event_id 去重。
8. 若已完成外部副作用但 DB 未记账，恢复时依据 Invocation 和供应商回执对账，不能把重新发送当成恢复方法。

付费创建还需单独的发送状态：NOT_SENT → SEND_INTENT_WRITTEN → SUBMITTING → ACCEPTED/UNKNOWN。发送意图先持久化，唯一发送者通过原子 CAS 获得提交权；HTTP 发出前写 SUBMITTING。新 worker 发现旧调用处于 SUBMITTING 或 UNKNOWN，即使租约过期也只能核对，不能再发送。若进程在写 SUBMITTING 后、实际发出前崩溃，也可能进入保守待核对状态；未核实供应商幂等能力前，不能用自动重发消除这种不确定性。fencing 只能阻止旧 worker 写入新结果，不能撤销其已经发出的网络请求。

参数指纹使用约定的规范化 JSON；金额以十进制定长字符串表示。可采用 RFC 8785 处理稳定排序和序列化，生产实现须用通过向量测试的库，不能把 Python `sort_keys=True` 当作完整 JCS。[RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html)

幂等键包含 tenant/project、逻辑 invocation、工具版本和请求指纹，不包含变化的 attempt、日志 trace、重试时间或短效下载 URL。同一逻辑重试使用相同键；客户明确要求另做一版视频时创建新 invocation 并重新预留费用。

## 8. 重试、取消、补偿与人工等待

| 情况 | 策略 |
| --- | --- |
| 只读 HTTP 429/暂时 5xx/网络故障 | 根据 Retry-After 或指数退避加抖动，默认最多 3 次；只在一个调度层重试 |
| 400 参数错、401/403 权限错、文件格式不支持 | 不盲重试；配置/权限/数据修复后新 Run |
| 几何失败或真实仿真检查不通过 | 返回工程任务；不通过模型自动抬高安全阈值来求通过 |
| 付费创建请求超时 | UNKNOWN → RECONCILING；保留费用预留；查到 job 后恢复等待 |
| 付费创建已明确被供应商拒绝且未产生任务 | 按供应商明确语义处理；修复参数后新 invocation，不套用普通 5xx 自动重试 |
| 无法确认供应商是否已受理 | 保持待核对，人工查看账号/回执；不得自动再付费 |
| 人工复核跨天等待 | 持久等待事件，不占 worker 槽；截止时间到提醒或升级责任人，不自动批准 |
| 请求取消 | 本地先阻止后续步骤；外部取消仅在供应商支持时调用；返回待确认取消，不提前释放已可能发生的费用 |
| 错误成果已发布 | 生成撤回/替代记录并限制后续下载；保留审计，不删除历史证据掩盖问题 |

对于本地可重建产物，补偿为清理临时文件/释放槽位；已发生付费不等同可回滚，退款按实际供应商结果记录；已对外发送的材料只可另行更正或撤回，不声称事务回滚。

## 9. 人工复核与授权的技术实现

复核请求必须显示目标基线、文件与 hash、变更摘要、关键指标、待确认项及证据。确认按钮提交 review_id、decision、expected_target_sha256、expected_baseline_id、expected_row_version、comment。服务端从当前登录态取 reviewer，不允许客户端指定他人签名。

提交时原子验证：有角色及项目权限；目标及实际依赖指纹未变；必填数据齐；政策要求满足；不存在阻断检查；重复相同决定可返回既有结果。目标或相关输入变化返回 REVIEW_STALE，要求用户查看新内容；无关阶段追加不会自动使同一目标复核过期。关键工程/正式融资发布采用编制人与复核人分离；团队小而兼岗的项目需显式例外策略及记录，不能伪造双人复核。

正式发布和对外提交授权与专业结论审核分别建记录。工程师审核模型不等于客户同意上传厂房视频到外部平台，也不等于客户委托申请贷款。

## 10. 版本变化与失效传播

依赖边记录“具体输入版本和字段组如何产生输出”。默认按资产级传播，后续可优化字段级。成本变化一般只影响估算、融资和报告；夹具/TCP/布局变化影响程序、仿真、视频及下游经营；只改报告错别字不应重跑仿真。

新版本提交后计算受影响闭包，将相应当前发布候选标为 STALE，生成重算任务和负责人。旧 run 的结果可以归档到旧基线，不能更新 current 指针。未知影响类型采取保守失效，交项目负责人确认复用范围。

阶段追加不属于全面失效：Publication 固定各成果的 artifact/hash、生成基线、依赖指纹及复核记录，并保存显式 reuse 记录。来自祖先基线的模型、视频或估算，只要实际依赖未改变且当前政策允许，就可沿用；新报告发布前由兼容性检查验证。若只是新增银行回执，不应自动重跑机器人仿真。

缓存键包含 tenant/project 的授权域、全部输入 hash、工具/模型/规则版本、参数指纹；读取缓存重新做 ACL 检查。相同文件哈希不表示同一授权范围，不能在不同客户之间共享机密解析或检索缓存。

## 11. Seedance 异步调用的具体落点

官方创建接口为 `POST /api/v3/contents/generations/tasks`，查询单任务为对应 `GET .../{id}`。业务适配器从受控配置注入实际 endpoint/model ID，使用文本和 `reference_video` 素材创建任务。模式 reference/edit/extend 的参数限制不同，配置加载时验证；本平台优先用 reference 模式做工程演示增强。[创建 API](https://docs.volcengine.com/docs/ark/create-video-generation-task-api?lang=zh) [查询 API](https://docs.volcengine.com/docs/ark/get-video-generation-task-api?lang=zh)

拟议请求模板（占位符由服务端替换，不是可直接运行的请求）：

```json
{
  "model": "${CONFIGURED_SEEDANCE_MODEL_ID}",
  "content": [
    {"type": "text", "text": "${REVIEWED_SHOT_PROMPT}"},
    {"type": "video_url", "video_url": {"url": "${SHORT_LIVED_ASSET_URL}"}, "role": "reference_video"}
  ],
  "omni_reference_task_type": "reference",
  "callback_url": "${INVOCATION_BOUND_CALLBACK_URL}"
}
```

具体分辨率、长度、数量、账号区域、权限与价格不硬编码在业务 schema，接入测试后写入带日期的 capability profile；任务发起前按最新有效配置校验素材。按镜头拆分时每个镜头有 invocation 和费用，工程复核失败仅重做有问题的镜头。

回调只用作通知线索。若接口未提供可验证的签名协议，不自称支持 HMAC；使用不可猜测且绑定 invocation 的回调地址，收到后用服务端凭证向供应商查询任务，核对账号、job_id 和预期调用后接受状态。不相信回调里任意 video_url，也不允许以回调参数访问内网地址。

回调提前于创建响应时先记录为 pending inbox，由 invocation 绑定信息及供应商查询完成关联；回调重复或乱序不能回退终态。轮询作为兜底，使用退避、总等待上限和配额。没有已核实的供应商幂等键能力时，本地账本只能防止本地重复派发，不能消除“供应商已创建但响应丢失”的不确定性；此场景必须走 RECONCILING。

成功后在受控出口及时下载结果、验证实际媒体格式/尺寸/时长、计算 hash 并保存到自有存储；对允许的供应商域和重定向做检查。URL 有效期和下载策略按实际供应商响应处理，不把临时供应商链接当长期客户资产。模型生成片、原始仿真片和字幕指标分别保存，复核通过后合成发布。

## 12. 运行可复现性的边界

确定性费用与规则计算可按同输入重算；LLM 和视频即使参数相同也不承诺逐字或逐帧复现。为其保存实际输入素材 hash、提示词版本、模型 ID、参数、供应商 job ID、原始输出和复核结果，支持审计重放而非宣称生成过程确定性。

运行记录保存简明决策理由、引用与工具事实，不要求存模型私有推理。用户查看的是“用了哪些资料、做了哪些操作、为什么需要复核”，不是不可验证的模型自述。
