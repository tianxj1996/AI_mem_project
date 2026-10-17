# 14 · IERAgent 数据契约（输入 / 输出 / 交接）

> 版本：v0.1
> 本文档定义 IERAgent 的输入输出数据结构，以及工艺 Agent、建模组、机器人软件组、仿真模块之间的数据交接。
> Schema：`schemas/process-task.schema.json`、`schemas/ieragent-request.schema.json`、`schemas/ieragent-result.schema.json`。
> 示例：`docs/data-contract-examples/process-task.example.json`、`ieragent-request.example.json`、`ieragent-result.example.json`（均已通过 Schema 校验）。
>
> **配套文档**：`docs/IERAgent-data-interface.md` 是全部参数的**需求总表**（含来源/责任/状态/MVP 视图），`docs/IERAgent-parameter-gap-list.md` 是缺口清单，`docs/examples/ieragent-pick-place-example.json` 是完整 Demo。本文档侧重字段定义与 Schema 关系。

---

## 1. 数据结构总览

```text
工艺 Agent ──process-task──┐
建模组/机器人软件组 ──项目+场景+机器人能力──┼──► ieragent-request ──► IERAgent ──► ieragent-result ──► 仿真模块 / 人工审核
                                    │                                                    │
                              （scene 可选，MVP 程序生成阶段可只传引用）                    └─ 程序 + 参数 + 校验 + 待确认
```

| 结构 | Schema | 生产方 | 消费方 |
| --- | --- | --- | --- |
| 工艺任务 | `process-task.schema.json` | 工艺 Agent | IERAgent |
| IERAgent 输入 | `ieragent-request.schema.json` | 项目集成方汇总（工艺 Agent + 机器人软件组 + 建模组） | IERAgent |
| IERAgent 输出 | `ieragent-result.schema.json` | IERAgent | 仿真模块、人工审核、项目集成方 |

统一约定（沿用 `common.schema.json` 与 `docs/03`）：

- 单位：长度 **mm**、角度 **deg**、质量 **kg**、时间 **s**、线速度 mm/s、关节速度 deg/s。
- 坐标系：世界坐标**右手系 Z 向上**（`convention = "right_handed_z_up"`）；`position = [x,y,z]` 相对其 `frame_ref`/`parent`。
- 旋转：`rotation_euler_zyx_deg = [rx,ry,rz]`（内旋 ZYX）或 `rotation_quaternion = [x,y,z,w]`，二选一。
- `source` 枚举：`mock / measured / cad / manual / assumed / confirmed`；`mock` 禁止用于真实工程。
- `schema_version = "0.1.0"`。

---

## 2. 工艺任务（process-task.schema.json）

工艺 Agent → IERAgent。描述「做什么」，机器人无关。

### 2.1 顶层字段

| 字段 | 类型 | 必填 | 含义 | 示例 |
| --- | --- | --- | --- | --- |
| `schema_version` | string | ✅ | 版本 | `"0.1.0"` |
| `id` | string | ✅ | 任务唯一 id | `process_task_conv_a_to_b` |
| `name` | string | ✅ | 任务名 | `传送带 A → 传送带 B 搬运任务` |
| `description` | string | | 说明 | |
| `source` | enum | ✅ | 数据来源标记 | `mock`（示例占位） |
| `project_ref` | string | ✅ | 项目引用 | `PRJ-ER60-001` |
| `robot_ref` | string | ✅ | 目标机器人引用 | `robot_er60` |
| `scene_ref` | string | | 场景引用 | `scene_er60_conv` |
| `tool_ref` | string | | 默认工具引用 | `tool_gripper_01` |
| `tcp_ref` | string | | 默认 TCP 引用 | `tcp_01` |
| `frame_ref` | string | | 默认坐标系（工件/用户坐标系）引用 | `world` |
| `steps[]` | array | ✅ | 工艺步骤（≥1） | 见 §2.2 |
| `constraints` | object | | 节拍/可达/安全等约束 | `target_cycle_time_s` 等 |

### 2.2 步骤（steps[]）

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `step_id` | string | ✅ | 步骤唯一 id |
| `name` | string | ✅ | 步骤名 |
| `type` | enum | ✅ | `pick / place / move / io / wait / home` |
| `depends_on[]` | array | | 依赖的前置 `step_id`（决定执行顺序） |
| `station_ref` | string | | 站点（设备）引用 |
| `object_ref` | string | | 工件引用 |
| `tool_ref` / `tcp_ref` / `frame_ref` | string | | 本步骤工具/TCP/坐标系引用（可覆盖顶层默认） |
| `position` | [x,y,z] | | 点位坐标（相对 `frame_ref`），mm |
| `rotation` | 欧拉/四元数 | | 姿态，deg |
| `approach_direction` | enum | | `top / side`（接近方向） |
| `approach_dist_mm` / `depart_dist_mm` | number | | 接近/退离距离，mm |
| `motion` | object | | `move_type(joint/linear)`、`joint_speed_pct`、`linear_speed_mm_s`、`accel_pct`、`zone_mm` |
| `io_actions[]` | array | | `set_do / wait_di / pulse_do`（signal/value/timeout_s） |
| `note` | string | | 说明（占位/待确认等） |

> MVP 建议：`home → pick → place` 三步即可覆盖「传送带 A 抓取 → 传送带 B 放置」；`move/io/wait` 步骤类型留作扩展，不强制使用。

---

## 3. IERAgent 输入（ieragent-request.schema.json）

### 3.1 顶层字段

| 字段 | 必填 | 含义 | 生产方 |
| --- | --- | --- | --- |
| `schema_version` | ✅ | `"0.1.0"` | 项目集成方 |
| `request_id` | ✅ | 本次请求唯一 id | 项目集成方 |
| `project` | ✅ | 项目基础数据 | 项目集成方汇总 |
| `robot` | ✅ | 机器人能力描述 | 机器人软件组 |
| `process_task` | ✅ | 工艺任务 | 工艺 Agent |
| `scene` | | 统一场景（可选） | 建模组 + Scene Builder |
| `options` | | 程序命名/语言等选项 | 项目集成方 |

### 3.2 project（项目基础数据）

| 字段 | 必填 | 含义 |
| --- | --- | --- |
| `project_id` / `name` | ✅ | 项目编号与名称 |
| `robot_ref` | ✅ | 目标机器人引用 |
| `scene_ref` | | 场景引用 |
| `models[]` | | 模型文件清单（`asset_id/file/format/units/origin/local_axis/version/source/owner/status/applies_to`） |
| `note` | | 说明 |

> `models[]` 结构即此前 `models_manifest.example.json` 的**建议结构**，本次作为 IERAgent 输入的可选字段正式化；是否另立独立 Schema 待建模组确认。

### 3.3 robot（RobotCapability，机器人能力描述）

**关键设计**：参数未知时用 `null`，并登记到 `missing_params[]`（含 `owner`），由谁提供、待哪本手册。**不编造数值。**

| 字段 | 必填 | 含义 | 当前状态（ER60-2000） |
| --- | --- | --- | --- |
| `robot_ref` | ✅ | 机器人引用 | 已确定（示例 id） |
| `model` | ✅ | 型号 | **ER60-2000（用户确认）** |
| `manufacturer` | ✅ | 厂商 | **Estun（用户确认）** |
| `controller` | | 控制器型号/软件版本（`name/software_version`，可 null） | 待提供 |
| `axis_count` | | 轴数（可 null） | 待手册 |
| `payload_kg` / `reach_mm` / `repeatability_mm` | | 负载/臂展/重复精度（可 null） | 待手册 |
| `joints[]` | | 关节（限位/速度/加速度，可 null） | 待手册 |
| `kinematics` | | 运动学参数（DH/MDH 等，当前无正式字段定义，可 null） | 待提供 + Schema 待扩展 |
| `tcp` | | TCP（id/parent/position/rotation/tool_mass_kg/tool_cog/trusted） | 位置占位 0，待现场标定 |
| `tool` | | 工具引用（ref/kind） | 待机器人软件组 |
| `io` | | I/O（digital_outputs/digital_inputs） | 信号名占位，地址待 I/O 表 |
| `supported_features` | | 可用功能（传送带/通讯/附加轴） | 待对应手册确认 |
| `completeness` | ✅ | `partial / complete` | 当前 `partial` |
| `missing_params[]` | ✅ | 缺失参数清单（`param/reason/owner`） | 见示例 |
| `source` | ✅ | 来源标记 | `mock`（示例占位） |
| `note` | | 说明（占位声明） | 见示例 |

> 与 `robot.schema.json` 的关系：`RobotCapability` 字段与 `robot.schema.json` 对齐；待参数齐全后，机器人软件组可整包落到 `robot.schema.json`（场景侧规范）。二者不冲突。

### 3.4 options

| 字段 | 含义 |
| --- | --- |
| `program_name` | 程序名（默认由 IERAgent 按 `<机器人>_<场景>` 生成） |
| `language` / `language_version` | 目标程序语言及版本（iER，待手册确认） |
| `comment_style` | 注释风格（待手册确认） |

---

## 4. IERAgent 输出（ieragent-result.schema.json）

### 4.1 顶层字段

| 字段 | 必填 | 含义 |
| --- | --- | --- |
| `schema_version` | ✅ | `"0.1.0"` |
| `result_id` | ✅ | 结果唯一 id |
| `request_ref` | ✅ | 对应输入 `request_id` |
| `status` | ✅ | `draft / needs_confirmation / ready_for_simulation / simulation_feedback_applied / released` |
| `program` | ✅ | 生成的程序（见 §4.2） |
| `validation` | ✅ | 程序检查结果（见 §4.3） |
| `simulation_interface` | | 仿真交互数据（见 §4.4） |
| `human_confirmation[]` | ✅ | 待人工确认事项（见 §4.5） |
| `unresolved[]` | ✅ | 未解决问题（见 §4.5） |

### 4.2 program（程序）

| 字段 | 必填 | 含义 |
| --- | --- | --- |
| `name` | ✅ | 程序名 |
| `language` | ✅ | 目标语言（iER） |
| `language_version` | | 语言版本 |
| `syntax_status` | ✅ | `mock_template（占位）/ manual_confirmed（已按手册确认）/ generated（已生成）` |
| `version` | ✅ | 程序版本号（每次修改 +1） |
| `entry_module` | ✅ | 入口模块名（`Main`） |
| `modules[]` | ✅ | 模块（`name/type(main|subprogram)/purpose/instructions[]`） |
| `targets[]` | ✅ | 目标点（`id/type(joint|cartesian)/frame/position/rotation_euler_zyx_deg/joint_deg/source/note`） |
| `parameters` | ✅ | 程序依赖参数（`tool_ref/tcp_ref/frame_ref/io_map/motion_defaults`） |

**参数来源区分（重要）**：

| 参数 | 来源 |
| --- | --- |
| `tool_ref / tcp_ref / frame_ref` | 引用自输入（上游提供）；TCP 数值需**人工标定** |
| `targets[]`（点位/姿态） | **工艺 Agent 提供**，IERAgent 只引用/映射，不计算 |
| `io_map`（信号→地址） | **机器人软件组 I/O 表**提供 |
| `motion_defaults`（默认速度/zone） | IERAgent 建议默认值，**范围以 iER 手册为准** |

### 4.3 validation（程序检查结果）

| 字段 | 含义 |
| --- | --- |
| `input_complete` | 输入是否完整 |
| `instruction_conformance` | 指令符合度：`manual_confirmed / mock_template / not_checked` |
| `parameter_constraints` | 参数是否满足已知约束（能力参数缺失时为 false） |
| `missing_refs[]` | 缺失的工具/坐标系/对象引用 |
| `unresolved_instructions[]` | 无法解析/未确认的指令 |
| `requires_simulation[]` | 需仿真验证的项（碰撞/可达/节拍…） |
| `requires_human_confirmation[]` | 需人工确认的项 |
| `errors[] / warnings[]` | 结构化错误/告警 |

### 4.4 simulation_interface（仿真交互数据，建议接口）

| 字段 | 含义 |
| --- | --- |
| `program_ref` / `scene_ref` | 送仿真引用 |
| `expected_feedback[]` | 期望反馈项：`collision/reachable/cycle_time_s/pick_success/place_success/joint_limit_violation/safety_violation` |
| `feedback_schema` | 反馈数据结构（`simulation-result.schema.json`） |
| `status` | 接口状态（当前 `待仿真模块接口确认`） |

> 当前无仿真引擎实际接口，本字段为**设计建议**；仿真模块实现后按 `simulation-result.schema.json` 回传反馈。

### 4.5 human_confirmation / unresolved

| 字段 | 含义 |
| --- | --- |
| `human_confirmation[].item/reason/owner/state` | 需人工确认项（owner：`机器人软件组/建模组/现场标定/项目组`） |
| `unresolved[].item/reason/owner` | 当前资料不足、无法推进的未解决问题 |

---

## 5. 团队职责与数据交接表

| 数据 | 生产方 | 消费方 | 交付内容 | 交付格式 | 当前是否已有 | 待确认 |
| --- | --- | --- | --- | --- | --- | --- |
| 机器人/设备三维模型 | 建模组 | 仿真模块、场景构建 | STEP/STL 模型 + 单位/原点/轴向/版本元数据 | STEP/STL + 清单 | ❌ 未提供 | 模型文件与元数据 |
| 设备安装位置/场景坐标系 | 建模组 | 工艺 Agent、IERAgent、仿真 | `scene`（对象位姿、坐标系） | JSON（`scene.schema.json`） | 结构有，内容待提供 | 世界原点、安装位姿 |
| 机器人能力参数 | 机器人软件组 | IERAgent、仿真 | `RobotCapability`（负载/臂展/关节/控制器…） | JSON（`ieragent-request`） | 型号已确认，参数待手册 | 参数来源手册 |
| iER 知识库（指令/结构/参数） | 机器人软件组 | IERAgent | 手册结构化数据（`knowledge/robot/**`） | 结构化 JSON（待定义 Schema） | ❌ 未提供 | 指令语法/范围 |
| 工艺任务 | 工艺 Agent（机器人软件组） | IERAgent | `process-task` | JSON（`process-task.schema.json`） | 结构有，示例占位 | 真实点位/约束 |
| IERAgent 输出（程序+校验） | IERAgent（机器人软件组） | 仿真模块、人工审核 | `ieragent-result` | JSON（`ieragent-result.schema.json`） | 结构有，示例占位 | 语法确认 |
| 仿真反馈 | 仿真模块 | IERAgent | `simulation-result` | JSON（`simulation-result.schema.json`） | ❌ 接口未实现 | 接口定义 |
| 项目/接口版本汇总 | 项目集成方 | 各方 | 接口版本与验收口径 | 文档 | 部分（`docs/`） | 版本管理流程 |

---

## 6. 版本管理

- 每个数据对象带 `schema_version`（当前 `"0.1.0"`）。
- 程序带 `version`（整数，每次修改 +1），与 `optimization-result.schema.json` 的 `program_version` 对齐。
- 模型文件清单带 `version`（建模组提供，人工维护）。
- 建议：后续以 `VERSION.md` 记录 Schema 与接口的破坏性变更；当前**无 Git 版本控制**，建议先 `git init`（见交接说明 §8）。

---

## 7. 与现有 Schema 的关系

| 本次新增 | 与既有 Schema 的关系 |
| --- | --- |
| `process-task.schema.json` | 补充「工艺 Agent → IERAgent」的一般工艺流接口；既有 `task.schema.json` 仍用于码垛场景（pattern 网格），两者并存 |
| `ieragent-request.schema.json` | 汇总 IERAgent 输入；`robot` 用 `RobotCapability`（允许 null + missing_params），与 `robot.schema.json` 字段对齐 |
| `ieragent-result.schema.json` | 定义 IERAgent 输出；`program` 直接承载 iER 程序结构模板；机器人无关 IR（`program.schema.json`）作为后续「IR → Post Processor」两段式实现的内部层 |
