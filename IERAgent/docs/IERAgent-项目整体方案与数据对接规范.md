# IERAgent 项目整体方案与数据对接规范

> 版本：v0.1（Phase 1 之后）
> 适用范围：项目汇报、跨部门沟通、建模组/机器人软件组/工艺组数据对接、后续研发实施
> 依据：以当前仓库实际代码（`src/`）、JSON Schema（`schemas/`）、示例数据（`examples/mock/`、`docs/data-contract-examples/`）和设计文档（`docs/01~12`）为准。

---

## 1. 项目概述与定位

### 1.1 要解决的问题

工业机器人码垛项目从图纸、设备参数、工艺要求到可部署程序，通常依赖大量人工翻译、现场示教与反复调试。IERAgent 的目标是：

> 在一个**与真实仓库坐标、设备位置、机器人参数一致的数字孪生环境**中，由 Agent 辅助完成「场景组织 → 任务规划 → 程序生成 → 仿真验证 → 分析调整 → 输出程序与报告」的闭环，降低人工工作量并减少现场试错。

### 1.2 长期目标 vs 当前状态（务必区分）

| 能力 | 长期目标 | 当前（Phase 1）状态 |
| --- | --- | --- |
| 场景数据标准化 | 支持图纸/图片/CAD 等多种输入 | 仅支持结构化 JSON + Mock 数据；图片/CAD 重建为规划项 |
| 数字孪生场景 | 全要素、真实坐标 | Scene Builder 已实现（世界坐标树 + 校验） |
| 任务规划 | 码垛目标/层结构/顺序自动生成 | Schema 已定义，**规划未实现** |
| 程序生成 | 生成控制器可部署程序 | IR Schema 已定义，**生成/后处理未实现** |
| 仿真验证 | 碰撞/可达/节拍闭环 | **未接入仿真器**；Three.js 仅可视化 |
| 优化迭代 | 节拍/路径/参数自动优化 | **未实现**（Schema 已定义） |
| 知识检索（RAG） | 手册/指令/通信自动检索 | **未实现**（目录预留） |

### 1.3 术语区分（重要）

| 概念 | 说明 |
| --- | --- |
| Agent vs 普通软件模块 | Agent 负责理解/规划/生成/分析/优化；确定性计算（坐标变换、校验、仿真调用、结果解析）由普通程序完成 |
| 数字化场景 vs 真实仿真 | 数字化场景=数据+位姿；真实仿真=运动学/碰撞/节拍计算（Phase 2+） |
| 三维可视化 vs 运动学仿真 | Three.js 只负责渲染展示，**不承担**运动学/碰撞/物理计算 |
| 任务规划 vs 程序生成 | 规划产出目标点与顺序；程序生成产出机器人指令（先 IR 后控制器语言） |
| 通用任务描述 vs 控制器最终程序 | 中间隔着「Program IR + Post Processor」两层 |
| 工艺 Agent vs IERAgent | 工艺 Agent 产出「做什么」（工艺任务）；IERAgent 产出「怎么做成程序」（iER 程序 + 校验 + 待确认）。两者均由机器人软件组负责（见 `docs/13~15`） |
| 机器人模型 vs 机器人运动学参数 | 模型是几何，运动学参数（DH 等）决定法兰位姿计算，二者都需提供 |
| TCP vs 机器人基座坐标系 | TCP 相对法兰，基座坐标系相对世界，需运动学连接 |
| 自动推断 vs 人工确认数据 | 图片/平面图推断= `assumed`，必须人工确认后才能当工程数据 |
| 已实现 vs 规划 | 本文档所有表格均用「已实现 / Schema 已定义 / 规划中 / 待扩展」明确标注 |

---

## 2. 当前实现状态总览

### 2.1 已实现（有代码 + 测试）

| 模块 | 位置 | 说明 |
| --- | --- | --- |
| JSON Schema | `schemas/` | draft 2020-12；Phase 0/1 原有 9 个 + 第 2 轮新增 3 个（见 §2.2） |
| 坐标变换 | `src/ieragent/scene_builder/transforms.py` | 欧拉角/四元数→矩阵、父子变换、世界↔局部、mm↔m |
| 输入校验 | `src/ieragent/scene_builder/validator.py` | Schema 校验 + 场景一致性校验 |
| Scene Builder | `src/ieragent/scene_builder/builder.py` | 输入片段 → 统一 `scene.json`（世界坐标树） |
| 命令行 | `src/ieragent/scene_builder/cli.py` | 一键构建 + 报告 |
| REST API | `src/ieragent/api/app.py` | `/health` `/api/scene` `/api/scene/report` `/api/scene/objects` |
| Three.js Viewer | `src/ieragent/web/` | Vue3 + Vite + TS，只读三维查看 |
| 自动化测试 | `tests/` | 32 个测试全通过 |
| 示例数据 | `examples/mock/`、`docs/data-contract-examples/` | 有效示例均 `source=mock`（`invalid_scene.example.json` 故意非法、`models_manifest.example.json` 为无 Schema 建议稿除外） |

### 2.2 已定义 Schema、功能未实现

- `program.schema.json`（程序 IR）——生成与后处理未实现（Phase 3）
- `simulation-result.schema.json`（仿真结果）——仿真未接入（Phase 2/4）
- `optimization-result.schema.json`（优化结果）——优化未实现（Phase 4）
- `task.schema.json`（任务规格）——码垛规划未实现
- `process-task.schema.json`（工艺任务，工艺 Agent → IERAgent）——工艺 Agent 未实现
- `ieragent-request.schema.json`（IERAgent 输入）——IERAgent 未实现
- `ieragent-result.schema.json`（IERAgent 输出）——IERAgent 未实现（见 `docs/13~15`）

### 2.3 尚未定义（建议扩展）

- 机器人**运动学参数**（DH/连杆等）——`robot.schema.json` 目前只有关节限位/速度/加速度
- **模型文件清单**（单位/原点/轴向/版本/责任人）——无 Schema，见 `models_manifest.example.json`
- 手册/指令/通信的结构化知识库 Schema（Phase 5）

---

## 3. 系统总体架构

```mermaid
flowchart TB
  subgraph IN["输入层（各部门提供）"]
    A1["结构化 JSON<br/>warehouse/robot/conveyor/pallet/<br/>product/gripper/safety_zone/task"]
    A2["模型文件<br/>STEP/STL/GLB（后续）"]
    A3["机器人手册/指令/通信（后续 RAG）"]
    A4["厂房图纸/图片（后续）"]
  end
  subgraph DATA["标准化数据层（JSON Schema）"]
    B1["Scene Spec"]
    B2["Robot Spec"]
    B3["Task Spec"]
    B4["Program IR"]
    B5["Simulation Result"]
    B6["Optimization Result"]
  end
  subgraph DET["确定性计算层（已实现 Phase 1）"]
    C1["Schema 校验"]
    C2["坐标变换"]
    C3["Scene Builder"]
    C4["Scene Validator"]
  end
  subgraph AGENT["Agent 层（规划中，Phase 3+）"]
    D1["Scene Agent"]
    D2["Robot Agent"]
    D3["Palletizing Planner"]
    D4["Program Agent"]
    D5["Simulation Agent"]
    D6["Optimization Agent"]
  end
  subgraph EXE["执行/服务层"]
    E1["Three.js Viewer（只读，已实现）"]
    E2["REST API（FastAPI，已实现）"]
    E3["Simulator Adapter<br/>RoboDK/Isaac（规划）"]
    E4["RAG 知识库（规划）"]
  end
  IN --> DATA --> DET --> AGENT --> EXE
  classDef impl fill:#e8f5e9,stroke:#2e7d32,stroke-width:1px
  classDef spec fill:#fff8e1,stroke:#f9a825,stroke-width:1px
  classDef plan fill:#f5f5f5,stroke:#9e9e9e,stroke-width:1px
  class A1,B1,B2,C1,C2,C3,C4,E1,E2 impl
  class B3,B4,B5,B6 spec
  class A2,A3,A4,D1,D2,D3,D4,D5,D6,E3,E4 plan
```

图例：绿色 = 已实现（含 Schema 已投入使用的场景/机器人规格）；黄色 = Schema 已定义、功能未实现；灰色 = 规划中。

---

## 4. 模块职责与协作

### 4.1 资料与知识管理

- **输入资料类型**：机器人手册、控制器指令、通信手册、附加轴手册、传送带手册（`knowledge/robot/**`）。
- **当前状态**：目录已预留，**RAG 未实现**；`examples/mock/mock_robot_manual.md`、`mock_robot_instruction.json` 为模拟数据。
- **职责（规划）**：文档解析与结构化 → 向量化 → 供 Program Agent / Robot Agent 检索指令定义、参数格式、坐标系约定、错误代码等。
- **已具备**：`robot.schema.json` 提供 `knowledge_refs[]` 字段用于关联知识来源。

### 4.2 场景与设备数据管理

- **数据来源**：建模组提供的结构化 JSON + 模型文件（当前为 `examples/mock/`）。
- **接收与校验**：Scene Builder 按 9 个 Schema 校验 → 转换 → 建立世界坐标树 → 输出 `scene.json` + 报告。
- **关联关系**：每个对象含 `id/type/parent/position/rotation/dimensions/model/source`；通过 `parent` 建立父子坐标系关系；通过 `properties.pallet_frame`、`robot.base_frame`、`robot.tcp` 定义关键坐标系。
- **已实现**：`src/ieragent/scene_builder/builder.py`、`validator.py`。

### 4.3 工艺任务理解与规划

- **输入**：码垛规则（`task.schema.json` 的 `pattern`）、抓取/放置点、接近方向、节拍约束。
- **表达方式**：任务目标 = 抓取点 + 放置点 + 层结构 + 顺序（未来由 Palletizing Planner 输出）。
- **当前状态**：`task.schema.json` 已定义，**码垛规划未实现**；Phase 1 仅用固定 pattern 数据。
- **后续计划**：Phase 1 固定姿态/固定模式 → 逐步支持交错层、多姿态、混合模式。

### 4.4 机器人程序生成

- **所需输入**：Task Spec + Robot Spec + 目标点 + I/O + 机器人知识。
- **分层**：通用任务描述 → **Program IR**（`program.schema.json`，机器人无关）→ 校验 → **Post Processor** → 控制器最终程序。
- **当前实际能力**：IR Schema 已定义（指令 op 枚举：`move_j/move_l/set_do/wait_di/wait_time/call/loop_start/loop_end/set_speed/set_accel` 等），**程序生成与后处理器均未实现**（Phase 3）。
- **扩展方向**：按机器人型号/控制器新增 Post Processor；RAG 提供指令语法。
- **iER 专项目标**：面向埃斯顿 iER 系列（目标 **ER60-2000**），机器人软件组负责的 **IERAgent** 承接本节「程序生成」职责，输入 `ieragent-request`、输出 `ieragent-result`，与工艺 Agent 解耦。详见 `docs/13-ieragent-agent-design.md`、`docs/14-ieragent-data-contract.md`、`docs/15-ieragent-er60-case.md`。

### 4.5 仿真与验证

- **场景/机器人/工件如何进入仿真**：未来由 `SimulatorAdapter`（`simulator/base` 抽象接口 + `robodk`/`isaac` 实现）加载 `scene.json`。
- **验证能力**：可达性、碰撞、轨迹、抓取/放置、节拍——**当前均未实现**。
- **仿真软件**：RoboDK 属**未来计划**（Phase 2），当前未接入；`docs/10-robodk-adapter.md` 已定义统一接口。
- **Three.js 定位**：仅用于场景展示与交互，**不是**运动学/碰撞仿真（见 `docs/11-threejs-viewer.md`）。

### 4.6 优化与迭代

- **调整对象**：运动路径、抓取/放置姿态、速度/加速度、码垛顺序、设备布局约束、节拍。
- **依赖数据**：Program IR + Simulation Result + Task 约束。
- **执行模块**：Optimization Agent（规划中）+ 确定性参数搜索。
- **结果反馈**：形成优化历史 `optimization/history.json`（Schema 已定义）。
- **当前状态**：**未实现**；策略为「规则 + LLM 推理 + 参数搜索」，最大迭代 20 次（见 `docs/01`）。

### 4.7 结果输出与人工确认

- **最终可能输出**：场景数据、任务规划结果、机器人程序、仿真结果、优化记录、技术报告。
- **安全边界**：Agent 是**辅助设计/生成/验证工具**，不直接控制现场机器人；程序部署、现场调试、安全确认必须走项目授权与验证流程。
- **需人工确认的关键参数**：TCP、机器人安装位姿、真实工艺约束、节拍验收口径（见 `docs/12`）。

---

## 5. 数据流与 Agent 协作流程

```mermaid
flowchart TD
  S0["各部门准备并提交数据"] --> S1["IERAgent 接收数据"]
  S1 --> S2["数据解析与 Schema 校验<br/>(已实现)"]
  S2 --> S2b{"缺失/冲突?"}
  S2b -->|是| H1["人工确认 / 补充数据<br/>(人工节点)"]
  H1 --> S1
  S2b -->|否| S3["场景与机器人知识准备<br/>(Scene Builder 已实现 / RAG 规划)"]
  S3 --> S4["工艺任务形成<br/>(规划中)"]
  S4 --> S5["机器人程序生成<br/>(IR, 规划中)"]
  S5 --> S6["仿真验证<br/>(规划中)"]
  S6 --> S7{"满足约束?"}
  S7 -->|是| S8["输出程序 + 分析报告<br/>(部分已实现)"]
  S7 -->|否| S9["诊断分析 + 调整程序/参数<br/>(规划中)"]
  S9 --> S6
  S8 --> H2["人工审核 → 现场验证 → 部署<br/>(人工节点)"]
  classDef impl fill:#e8f5e9,stroke:#2e7d32
  classDef plan fill:#f5f5f5,stroke:#9e9e9e
  classDef hum fill:#fff3e0,stroke:#e65100
  class S2,S3 impl
  class S4,S5,S6,S9 plan
  class H1,H2 hum
```

> 说明：普通程序模块（校验、Scene Builder、坐标变换）与 Agent（规划、生成、分析、优化）分层协作；外部仿真工具通过 Adapter 调用；关键环节设置人工确认节点。

### 仿真反馈闭环（规划）

```mermaid
flowchart LR
  G["生成程序"] --> S["仿真验证"]
  S --> E["评估结果"]
  E -->|"满足约束"| F["完成输出"]
  E -->|"不满足"| D["诊断分析"]
  D --> M["修改程序/参数"]
  M --> S
```

---

## 6. 部门数据对接关系

```mermaid
flowchart LR
  MG["建模组"] -->|"场景JSON + 模型 + 元数据"| AIP["IERAgent"]
  RG["机器人软件组"] -->|"机器人参数 + 手册 + 指令 + 后处理"| AIP
  PG["工艺组"] -->|"工艺任务 + 码垛规则"| AIP
  AIP -->|"校验报告 / 场景 / 程序 / 仿真结果"| MG
  AIP -->|"程序生成需求 / 后处理确认"| RG
  AIP -->|"任务规划 / 节拍报告"| PG
```

详细字段映射见 **《IERAgent-部门数据对接清单.md》**（同目录）与 `docs/data-contract-examples/`。

### 6.1 建模组 → IERAgent（要点）

- 厂房尺寸/原点、机器人安装位姿、传送带/托盘/工件/夹具/安全区（均有 Schema）。
- **模型文件必须附带**：单位、原点、局部坐标系、安装位姿、轴向、版本、来源、责任人。
- 只有模型文件**不够**；图片推断的尺寸必须标 `assumed`，不得当精确数据。

### 6.2 机器人软件组 → IERAgent（要点）

- 型号/控制器版本、关节数/限位/负载/臂展、TCP、I/O（已有 Schema）。
- 运动学参数、指令语言/语法、后处理器——**当前无 Schema 或未接入**，需确认。
- 四类数据（手册 / 结构化参数 / 仿真模型 / 控制器指令）用途不同，勿混用。

### 6.3 工艺组 → IERAgent（要点）

- 工艺流程、抓取/放置点、箱体/托盘尺寸、码垛模式/层规则/顺序/间距、节拍（`task.schema.json`）。
- 部分字段如「码垛顺序」「其他工艺限制」目前靠 `constraints` 扩展，建议补充定义。

### 6.4 IERAgent → 各部门（分层次）

| 层次 | 输出 |
| --- | --- |
| 已实现 | 场景校验报告、统一 `scene.json`、只读 Viewer、缺失项/告警清单 |
| 近期计划 | 任务规划结果、程序生成结果、仿真验证结果 |
| 长期规划 | 碰撞/可达/节拍分析、优化记录、部署技术包 |

---

## 7. 统一数据对接规范

### 7.1 数据组织原则

- 场景与模型通过 `model` 字段引用资产 id/路径；设备数据与模型通过同一 `id` 关联。
- 一个场景多设备：`scene.json` 的 `objects[]` 数组 + `frames[]` 坐标系数组。
- 引用关系：`task.product_ref/gripper_ref/pallet_ref`、`robot.tool.ref`、`gripper.properties.tcp_ref`。
- 文件路径组织、数据版本、来源与确认状态：使用现有 `source` 枚举（`mock/measured/cad/manual/assumed/confirmed`）；`schema_version="0.1.0"`。
- **不另建一套 ID/版本体系**，统一沿用现有字段。

### 7.2 JSON 数据结构（以 Schema 为准）

| 数据对象 | Schema | 必填字段 | 关键可选/枚举 | 关联 |
| --- | --- | --- | --- | --- |
| 厂房 | `warehouse.schema.json` | `schema_version,id,type,parent,position,rotation,dimensions,source` | `properties.floor_z_mm/ceiling_z_mm` | `parent=world` |
| 机器人 | `robot.schema.json` | `schema_version,id,type,manufacturer,model,base_frame,payload_kg,reach_mm,axes,tcp,source` | `axes[]`、`tcp`、`io`、`controller`、`knowledge_refs` | `base_frame.parent`、`tool.ref` |
| 传送带/托盘/工件/夹具/安全区/障碍物 | `scene-object.schema.json` | `schema_version,id,type,parent,position,rotation,source` | `scale,dimensions,model,coordinate_frame,properties` | `parent` |
| 任务 | `task.schema.json` | `schema_version,id,name,source,product_ref,gripper_ref,pallet_ref,pick,place,pattern,motion` | `pattern.type=const "grid"`（当前仅 grid）、`pick.approach_direction=top/side` | 引用对象 id |
| 统一场景 | `scene.schema.json` | `schema_version,name,source,world_frame,objects` | `units,description,frames,constraints` | `objects[]`、`frames[]` |
| 程序 IR | `program.schema.json` | `schema_version,program_name,version,robot_ref,modules,targets` | `op` 枚举（11 种指令） | `robot_ref` |
| 仿真结果 | `simulation-result.schema.json` | `schema_version,simulation_id,program_ref,program_version,scene_ref,success,collision,reachable,errors` | `errors[].type` 枚举 | `program_ref/scene_ref` |
| 优化结果 | `optimization-result.schema.json` | `schema_version,optimization_id,program_ref,max_iterations,iterations` | `iterations[].parameter_change` | `program_ref` |

- `source` 枚举：`mock / measured / cad / manual / assumed / confirmed`。
- `type` 枚举（`common.schema.json`）：`warehouse/robot/conveyor/pallet/product/gripper/safety_zone/obstacle/reference_frame/external_axis/io_point/tcp`。
- 每个 Schema 均已有示例：`examples/mock/` 与 `docs/data-contract-examples/`（后者已通过校验）。

### 7.3 坐标系与单位规范（重点）

#### 单位

| 量 | 单位 |
| --- | --- |
| 长度/坐标/尺寸 | **mm** |
| 角度（JSON 欧拉角） | **deg** |
| 质量 | kg |
| 时间/节拍 | s |
| 线速度/加速度 | mm/s · mm/s² |
| 关节速度/加速度 | deg/s · deg/s² |

#### 坐标系

| 坐标系 | 定义 | 说明 |
| --- | --- | --- |
| 世界坐标系 `world` | 右手系，Z 向上 | 根坐标系，`convention=right_handed_z_up` |
| 机器人基座 `robot_base` | 底座中心，地面 | 由 `robot.base_frame` 定义 |
| 机器人法兰 `robot_flange` | 法兰中心 | **需运动学求解（当前未定义参数，待扩展）** |
| TCP `tcp_frame` | 工具中心点 | 相对法兰，`parent=robot_flange` |
| 托盘坐标系 `pallet_frame` | 托盘左下角上表面 | 供码垛 pattern 索引 |
| 传送带/工件/设备局部坐标系 | 各对象自身 | 由 `position/rotation` 定义，盒状对象原点=包围盒中心 |

#### 位姿与旋转表达

- `position=[x,y,z]`（mm，相对 parent）。
- 旋转二选一（`common.schema.json` 的 `Rotation`）：
  - `rotation_euler_zyx_deg=[rx,ry,rz]`：**内旋 ZYX**，`R = Rz(rz)·Ry(ry)·Rx(rx)`（列向量约定）。
  - `rotation_quaternion=[x,y,z,w]`。
- 变换矩阵：列向量约定，`M_world = T(position)·R·S`；世界矩阵 = 父世界矩阵 × 局部矩阵。
- Three.js 侧消费列主序矩阵（`Matrix4().fromArray(world_matrix)`），**前端不重算欧拉角**。

> 待确认：RoboDK `Pose` 欧拉角顺序需在 Phase 2 集成时核对；若不一致由 Adapter 一次性转换（见 `docs/10`、`docs/12`）。

### 7.4 模型文件规范

| 格式 | 用途 | 精度/特点 | 当前支持 |
| --- | --- | --- | --- |
| STEP | 工程/CAD 交换 | 精确几何，可编辑 | **规划中**（未接入解析/导入） |
| STL | 快速几何/打印 | 三角网格，无颜色/单位约定 | **规划中** |
| OBJ | 通用网格 | 三角/四边形网格 | **规划中** |
| glTF/GLB | Web 三维展示 | 支持材质/动画，适合 Three.js | **前端扩展点已预留**（`factories.ts` 可替换为 GLTFLoader） |

- 当前前端使用**明确标记 MOCK 的占位几何体**（`factories.ts`），不冒充真实模型。
- 模型文件与结构化参数通过 `model` 字段（资产 id/路径）关联；**单位/原点/轴向必须随文件声明**。

### 7.5 数据校验与错误处理

| 校验项 | 当前状态 |
| --- | --- |
| JSON Schema 校验 | ✅ 已实现（`InputValidator`） |
| 必填字段/类型/枚举 | ✅ 已实现 |
| 引用有效性（对象/坐标系 id） | ✅ 已实现 |
| 重复 ID / 父子环 | ✅ 已实现 |
| 坐标/尺寸合法性（有限、3 元素；尺寸非负、缩放为正） | ✅ 已实现 |
| source 标记 / mock 未误标 | ✅ 已实现（告警） |
| 运动学一致性（法兰/TCP） | ⏳ 待 Phase 2/3 |
| 模型文件存在性 / 格式支持 | ⏳ 规划中 |
| 机器人参数约束（负载/限位） | ⏳ 待 Phase 3 |
| 工艺数据完整性 | ⏳ 待 Phase 3 |
| 数据版本一致性 | ⏳ 规划中 |

错误处理机制：结构化 `errors[]`（阻断）+ `warnings[]`（提示）+ 报告 `output/scene_report.json`；缺失数据进入「待确认事项」，不静默忽略。

### 7.6 数据交付目录建议（供建模组等参考）

```text
delivery/
├── scene/                  # 场景描述文件（warehouse/conveyor/pallet/... JSON）
├── robot/                  # 机器人结构化参数 + 手册
├── models/                 # 三维模型（STEP/STL/GLB）按设备分目录
├── process/                # 工艺参数（task.json）
├── examples/               # 示例数据
├── reports/                # 数据校验报告
└── VERSION.md              # 版本说明与变更记录
```

> 目录仅为建议，实际以项目 `examples/mock/` 与 `docs/data-contract-examples/` 组织方式为基准调整。

---

## 8. 关键工程问题

### 8.1 场景模型与坐标系

建模组交付模型时必须同时给出：**单位、原点、局部坐标系、安装位姿、与世界坐标系关系、轴向约定、模型版本**。缺少任一项，模型可能“看起来对”但实际错位/单位错误，直接影响规划、程序生成与仿真精度。

### 8.2 TCP 与抓取位姿

- 能从模型几何推断：工件外形、抓取面大致位置。
- 需夹具结构参数：夹具安装偏移、吸盘/夹爪几何。
- 需机器人安装与标定：法兰相对基座、TCP 相对法兰的真实数值。
- 需人工/现场标定：真实 TCP 最终值。

**不能仅凭工件 CAD 模型声称获得真实 TCP。**

### 8.3 数据完整性与可信度

复用现有 `source` 枚举进行可信度分级：

| source | 含义 | 可信度 |
| --- | --- | --- |
| `confirmed` | 人工确认 | 高 |
| `measured` | 实际测量 | 高 |
| `manual` | 手册 | 高（需版本匹配） |
| `cad` | CAD 模型 | 中（需校验单位/原点） |
| `assumed` | 假设/推断 | 低（需确认） |
| `mock` | 虚构测试 | 禁止用于真实场景 |

> 建议扩展（待确认）：若需更细的版本/责任人追踪，可在对象 `properties` 或新增「模型清单」Schema 中增加 `version/owner/status`（参考 `models_manifest.example.json`）。

### 8.4 MVP 范围控制

- **MVP 必需输入**：厂房、机器人基座/关节限位/TCP、传送带、托盘、工件、夹具、安全区、任务（pattern/点位/节拍）。
- **MVP 最终输出**：统一 `scene.json` + 校验报告 + 可查看的 Viewer（Phase 1 已达）；后续加程序 + 仿真结果。
- **可先固定**：机器人位置、传送带/托盘位置、箱体尺寸、TCP、抓取/放置姿态、码垛模式（固定 grid）。
- **可先人工确认**：TCP、安装位姿、节拍口径。
- **放后续**：真实模型导入、运动学、后处理器、RAG、图纸重建、优化。

---

## 9. 阶段规划对照表

```mermaid
flowchart LR
  P0["Phase 0<br/>架构+Schema+Mock"] --> P1["Phase 1<br/>Scene Builder+Viewer"]
  P1 --> P2["Phase 2<br/>RoboDK Adapter"]
  P2 --> P3["Phase 3<br/>Program Agent"]
  P3 --> P4["Phase 4<br/>仿真+优化闭环"]
  P4 --> P5["Phase 5<br/>RAG 知识库"]
  P5 --> P6["Phase 6<br/>真实场景重建"]
  P6 --> P7["Phase 7<br/>节拍/路径优化"]
  classDef done fill:#e8f5e9,stroke:#2e7d32
  classDef plan fill:#f5f5f5,stroke:#9e9e9e
  class P0,P1 done
  class P2,P3,P4,P5,P6,P7 plan
```

| 阶段 | 实际完成 | 尚未实现 |
| --- | --- | --- |
| Phase 0 | 架构文档、9 个 Schema、Mock 数据、目录骨架 | — |
| Phase 1 | Scene Builder、坐标变换、Scene Validator、Three.js Viewer、FastAPI、32 个测试 | 运动学/法兰求解、真实模型加载 |
| Phase 2+ | —（计划） | RoboDK 接入、程序生成、仿真、优化、RAG、场景重建、部署流程 |

> 不承诺具体开发时间与完成日期；技术选型（RoboDK、目标机器人语言、后处理器）待确认。

---

## 10. 待确认事项清单

1. **目标机器人**：具体型号、控制器、程序语言、后处理器来源（机器人软件组）。
2. **机器人运动学参数**：DH/MDH 或其他表达方式，是否随 Schema 扩展（机器人软件组）。
3. **RoboDK**：是否有该机器人模型、后处理器与授权；`Pose` 欧拉角顺序核对（Phase 2 前）。
4. **真实 TCP**：夹具结构参数 + 现场标定值（机器人软件组/现场）。
5. **坐标语义**：已统一为「盒状对象 position=包围盒中心」（`docs/03` A7），需建模组确认。
6. **模型交付规范**：是否新增「模型文件清单」Schema（单位/原点/轴向/版本/责任人）。
7. **真实布局**：传送带/托盘/箱子的实测尺寸、位置、码垛模式（建模组/工艺组）。
8. **节拍验收口径**：目标节拍与硬性指标（工艺组）。
9. **附加轴/传送带控制**：是否纳入 MVP（机器人软件组/工艺组）。
10. **安全边界**：仿真结果与真实部署之间的授权/验证流程（项目组）。

> 相关原始依据：`docs/12-assumptions-and-open-questions.md`。
