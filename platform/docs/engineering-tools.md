> V2（2026-11-16）：新工程底座采用 `web_implementation/Open-Industry-Project`。新增 `oip.cad_convert`（真实 STEP→GLB）与 `oip.project_test`（可信模板 headless 控制测试），详细输入、配置与证据范围见 [V2 接入规范](CAD后台交付与Web仿真接入_V2.md)。下文 `cad.import`、草稿 IR 和 Mock 为兼容工具，其能力不能推断为 OIP 客户产线已自动接通。

# 工程与视频适配器运行约定

当前实现可执行 JSON 场景校验、确定性候选 IR 构造、显式 Mock 节拍估计、录屏素材引用整理，以及禁用状态起步的 Seedance 任务创建/查询。工程检查与工具成功状态分开。测试通过不代表设备或控制器已验证。

## 能力与边界

| 工具 | 已实现的执行路径 | 尚未接入的路径 |
|---|---|---|
| cad.import | `import_profile=scene-json.v1` / `ieragent-scene-json.v1`：解析已上传 artifact JSON，单位、坐标、ID、父图及有限数验证 | 原生 STEP 转换不运行现有硬编码 CAD 发布脚本，返回 CAPABILITY_UNAVAILABLE |
| cad.export | 明确报告能力缺失 | 需 Windows SOLIDWORKS 授权 worker，不能在本机伪造 STEP/BOM |
| scene.validate | 兼容 JSON 场景的本地纯结构报告；不加载旧平台 | 不计算真实碰撞、可达性或安全结论 |
| program.build | `mode=draft` 构造固定取放循环 IR，所有工程检查 UNKNOWN | `validated_emit` 检查冻结 IR、仿真输入哈希、审批字段和检查状态后，仍拒绝无认证后处理器的生成 |
| simulation.run | `mode=mock,capture_video=false`：单循环指令时间估算、带 provenance 的结果和 instruction timeline | live、replay、capture_video 均返回 CAPABILITY_UNAVAILABLE；不能把 timeline 当关节轨迹 |
| media.prepare | 验证视频容器签名、来源 SHA、时长元数据，输出待复核镜头和素材引用 | 不录屏、不上传/转码、不凭视频长度推导产能 |
| video.create/get | 官方 Ark HTTP 字段、外部任务回执、状态映射及费用未知语义 | 没有运行真实付费任务；不下载和归档输出视频 |

`simulation.run(mode=replay)` 暂不接收 JSON 中自称“已批准”的外部仿真包。待独立证据入库与授权来源验证完成后才能接入。所有不可用路径都返回明确错误，避免成为静默 Mock 回退。

## 最小本地输入

样例位于 `examples/scene.mock.json`、`examples/robot.mock.json`、`examples/process-task.mock.json`，全部是演示假设。上传后以返回的 artifact ID/SHA 绑定 role；工具请求本身不能传任意本地路径。

1. `cad.import`：`cad_source=scene.mock.json`，params 为 `{"import_profile":"scene-json.v1"}`。可选 cad_manifest 的 `source_sha256` 必须等于 cad_source 原始字节 SHA256。场景不读取 `model` 路径、不执行压缩包或脚本、不下载 URL。
2. `scene.validate`：role `scene` 绑定上步产物，params `{"validation_profile":"structural.v1"}`。
3. `program.build`：roles `scene`,`robot_profile`,`process_task`，params `{"mode":"draft","controller_profile":"unverified"}`。所有长度 mm、角度 deg、时间 s。必须显式提供速度、接近/撤离距离、home 关节、tool_ref、逻辑 I/O 映射及夹持超时。四轴机器人不扩展为六轴；不支持的 roll/pitch 拒绝。候选 IR 不具备控制器可执行授权。
4. `simulation.run`：roles `scene`,`robot_profile`,`program_ir`，params `{"mode":"mock","capture_video":false,"max_simulated_cycles":1}`。单循环为测试样例的 5.5 秒，仅由固定 move_j 0.8 秒、set_do 0.05 秒、wait_di 假设 0.2 秒及线性距离/速度组成。没有加速度、真实信号、夹持、换托、停机或缓冲模型。输出明确 `cycle_time_source=mock_estimate`、`approved_capacity_assumption=false`，全部工程检查 UNKNOWN。

工程 JSON 固定版本 `0.1.0`、右手 Z-up、`units={length:mm,angle:deg,mass:kg,time:s}`。姿态接受 `rotation_euler_zyx_deg=[rx,ry,rz]` 或 `quaternion_xyzw=[x,y,z,w]`；欧拉角定义为 Rz·Ry·Rx。world_matrix 若提交，必须标 `matrix_layout=column_major`、正交旋转及齐次最后一行。旧 IERAgent 动态验证已停用。既有 GLB 使用 `legacy_step_z_up_m` 元数据，新标准 GLB 使用 `gltf_y_up_m`；兼容 JSON/mock 工具不执行几何转换；新增 OIP 转换的单位、重定位与配准限制以 V2 契约为准。

`IERAGENT_PATH` 不再生效；兼容配置字段不会触发旧平台导入。新的生产接入方向统一为 OIP。

## 冻结 IR 和媒体来源

`validated_emit` 的额外 roles 为 `program_ir`,`simulation_result`,`approved_ir_review`。simulation_result 和 review 的 `program_ir_sha256` 必须等于 program_ir artifact 原始字节 SHA。仿真还必须绑定同 scene/robot_profile SHA，复核字段 `status=APPROVED,reviewer_id` 有效。核心网关必须进一步核对专业身份、审批范围、当前基线和审批记录；适配器不把 JSON 中一个 status 字段当权限认证。

media.prepare 的 simulation_video 必须是已上传 MP4/MOV 字节、带 `duration_s` 和 `simulation_result_sha256` 元数据。仅校验容器签名并不等于全面解码检验。可选 `public_url` 必须由受控存储层生成，缺失则 reference_media 标 `media_upload_required=true`。原始工程录屏与 AI 展示片分开保存。默认镜头 `review_status=PENDING`，不会直接触发付费调用。

## Seedance 2.5 接口

官方依据检索与核对日期：2026-10-24。以下链接仅支持请求字段及状态语义的核验，不代表此账号已开通模型、已有配额或已完成真实调用。模型版本、区域可用性、权限、配额和价格需部署现场重新验证；模型 ID 仅从部署配置读取，代码不硬编码型号。

- [创建视频任务](https://console.volcengine.com/ark/region:cn-beijing/docs/create-video-generation-task-api)：`POST /api/v3/contents/generations/tasks`，服务器固定为 `https://ark.cn-beijing.volces.com/api/v3`。
- [查询视频任务](https://console.volcengine.com/ark/region:cn-beijing/docs/get-video-generation-task-api)：`GET /api/v3/contents/generations/tasks/{id}`。

部署同时配置 `HARNESS_ENABLE_SEEDANCE`、`ARK_API_KEY`、`HARNESS_SEEDANCE_MODEL`、`HARNESS_MEDIA_HOSTS` 才能启用。profile 固定 `seedance-2.5.v1`。凭据仅用于请求 Authorization，不进入模型 body、artifact、异常或日志。使用唯一 server-side default 账户；核心网关必须按租户、项目、run 验证 provider_job_id 归属，客户端不能自行绑定别人的 job。

shot_plan 格式：

```json
{"shots":[{"shot_id":"overview","prompt":"参考工程录屏展示码垛，画面标注 AI 效果展示。","duration":6,"ratio":"16:9","resolution":"720p","review_status":"APPROVED"}]}
```

reference_media 格式（URL 必须改为已允许的实际受控媒体域名）：

```json
{"items":[{"shot_id":"overview","type":"video_url","role":"reference_video","url":"https://media.example.com/simulation.mp4","duration_s":6}]}
```

video.create 参数 `{"shot_id":"overview","capability_profile":"seedance-2.5.v1","task_type":"reference"}`。支持 reference/edit/extend 的参数约束，但只开放视频参考素材。edit 必须 adaptive/-1 且参考片 4–30 秒；extend 必须 adaptive；每组最多 10 段、合计 30 秒。素材 URL 限 HTTPS、精确主机白名单及公网 DNS，拒绝用户密码、非 443 端口、私网/loopback/link-local。受控存储必须禁止向非批准地址重定向；本进程不抓取这些 URL，无法替代存储/供应商的出口网络控制。

创建超时、连接异常、5xx、返回无有效 job ID 都按 UNKNOWN/OUTCOME_UNKNOWN/retryable=false 处理，由核心账本核对，不能立即再次提交。明确 HTTP 4xx 拒绝为永久错误（408 保守 UNKNOWN）。查询可在 transient 失败后重试。queued/running 返回 ACCEPTED，succeeded 返回 SUCCEEDED receipt；failed/cancelled/expired 返回 FAILED。provider_job 的公共字段严格为 provider/job_id/provider_status；内部账户上下文通过 metadata 提供。

成功 receipt 仍标 `media_archived=false`，包含临时 provider video_url，分类 CONFIDENTIAL。不把 URL 回执冒充 binary artifact。需后续受控下载/转存及哈希入库；按查询文档，临时 URL 应及时归档。费用 `actual_cost=null`，token usage 单独保存；没有凭 token 数臆造人民币成本。AI 展示片始终只用于客户理解，不用于碰撞、节拍或贷款收益证明。

## 验证

运行 `python -m pytest tests/test_engineering_tools.py tests/test_video_tools.py -q`。视频测试全部使用 `httpx.MockTransport` 和模拟 DNS，不连接真实提供商、不计费。覆盖创建超时不重发、400 拒绝、状态映射、错误文本不泄漏、私网 URL 阻断、四轴约束、冻结 IR 不匹配、Mock 不通过工程检查和能力缺失明确失败。

## Optional Temporal 状态

`temporal_runtime.py` 使用真实 Temporal Python SDK，提供 workflow、activity、start/wake 与 worker 启动入口。Workflow 只保存作用域 ID、调用 Activity、等待 wake/30 秒计时器，并在 200 次迭代后 continue-as-new；数据库和工具执行位于 Activity 的 `asyncio.to_thread`，以 5 秒心跳报告存活。Worker 的计划、领取和过期恢复均按业务 workflow_id 过滤。

已验证 SDK 1.34.0 的 ActivityEnvironment 执行与真实 workflow sandbox preparation，以及跨租户/项目和不同 workflow 的隔离。**尚未连接或运行 Temporal Server，未下载服务端，不声称完成服务端重放、故障转移或部署验收。** CLI 仅在显式执行 temporal-worker/start/wake 时连接配置服务。服务端地址、namespace、task queue、网络和生产鉴权须由部署方配置与验证。Temporal 的取消只影响该驱动；业务取消和外部付费任务对账仍通过 Harness 的权威状态机处理。

SDK 依据：[Temporal Python SDK 官方仓库](https://github.com/temporalio/sdk-python)、[工作流消息与等待条件官方文档源](https://github.com/temporalio/documentation/blob/main/docs/develop/python/workflows/message-passing.mdx)，检索日期 2026-10-24。
