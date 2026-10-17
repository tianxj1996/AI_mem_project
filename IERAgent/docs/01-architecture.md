# 01 · 系统架构

## 1. 总览

IERAgent 采用 **分层 + 多 Agent** 架构。核心原则：

- **Agent 不直接依赖原始文件**（PDF/图片/STEP/STL/CAD/GLB/机器人程序）。
- 所有输入先转换为**标准化数据层**（Document / Asset / Robot Specification / Scene Specification / Task Specification / Program Specification / Simulation Result / Optimization Result）。
- **Agent 负责认知**（理解/规划/生成/分析/优化），**确定性程序负责计算**（坐标变换、运动学、仿真调用、结果解析、约束检查）。
- **Agent 与具体仿真器解耦**：通过统一的 `SimulatorAdapter` 接口访问 RoboDK / IsaacSim。

## 2. 分层架构图

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         输入层 (Input Layer)                          │
│   warehouse.json  robot.json  conveyor.json  pallet.json             │
│   product.json  gripper.json  task.json                              │
│   （预留：PDF / PNG / DXF / STEP / STL / GLB / 机器人手册）             │
└──────────────────────────────────────────────────────────────────────┘
                                   │
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│                      标准化数据层 (Data Layer)                         │
│   Scene Specification · Robot Specification · Task Specification      │
│   Program Specification · Simulation Result · Optimization Result     │
│   （JSON Schema 约束，见 schemas/）                                    │
└──────────────────────────────────────────────────────────────────────┘
                                   │
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│                        Agent 层 (Agent Layer)                         │
│   Scene Agent ──► Palletizing Planner ──► Program Agent              │
│   Robot Agent（知识/参数）  Simulation Agent  Optimization Agent       │
└──────────────┬───────────────────────────────────┬───────────────────┘
               │                                   │
               ▼                                   ▼
┌──────────────────────────────┐   ┌───────────────────────────────────┐
│  确定性计算层 (Deterministic) │   │      执行/服务层 (Execution)        │
│  scene_builder               │   │  Simulator Adapter (RoboDK/Isaac)  │
│  坐标变换 · 运动学 · 约束检查   │   │  Three.js Viewer（只读可视化）      │
│  Post Processor              │   │  REST API                         │
└──────────────────────────────┘   └───────────────────────────────────┘
```

## 3. 模块清单与职责

| 模块 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| **Robot Agent** | 机器人型号识别、参数读取、轴数/限位/负载/速度、TCP、坐标系、指令知识检索 | Robot Spec + Knowledge | Robot Knowledge 视图、指令候选 |
| **Scene Agent** | 厂房/设备/机器人/模型 → 坐标系、设备位姿、尺寸、关系、安全区、可用工作空间；信息不足时报告 Missing Information | 场景输入片段 | Scene Specification |
| **Scene Builder**（确定性） | 将 Scene Specification + 3D Assets 组装为数字孪生场景，统一到世界坐标 | Scene Spec + Assets | Digital Twin Scene |
| **Palletizing Planner** | 由产品/托盘/模式/层/数量/接近方向生成抓取与放置目标 | Task Spec | Pick/Place Targets、层结构、顺序 |
| **Program Agent** | Task Spec + Robot Spec + Targets + I/O + Robot Knowledge → 机器人程序（先 IR） | 上述输入 | Program Specification (IR) |
| **Program Validator**（确定性） | 语法/指令/参数/安全四类校验 | Program IR | 校验结果 |
| **Post Processor**（确定性） | IR → 具体机器人语言 | IR + Robot Knowledge | 机器人源程序 |
| **Simulation Agent** | 程序 + 场景 → 调用仿真器 → 统一 Simulation Result | Program + Scene | Simulation Result |
| **Simulator Adapter** | 统一仿真接口（load_scene/load_robot/run_simulation/…） | 标准调用 | 原始仿真数据 |
| **Optimization Agent** | 读取 Program + Simulation Result + Constraint，诊断失败原因，生成 Program Modification | 上述 | Optimization Result / Program v(n+1) |
| **Three.js Viewer** | 只读渲染 Scene State / Simulation State（轨迹、TCP、坐标系、碰撞区） | Scene/Simulation State | Web 3D 可视化 |
| **RAG**（Phase 5） | 手册/指令/通信/外部轴/传送带知识检索 | 手册文档 | 检索片段 |

## 4. 两个关键边界

### 4.1 Three.js 不是仿真核心
- Three.js 仅负责 **Web 3D Visualization**，是“场景查看器”，读取 `Scene State / Simulation State`。
- 动力学/碰撞/运动学结果一律来自 **RoboDK / IsaacSim**，Viewer 只负责展示。

### 4.2 Agent 不直接控制机器人
- Agent 只产出 **Program Modification**（对 IR 的确定性修改指令），由 Post Processor 生成程序、由 Adapter 送入仿真器。
- LLM 不作为机器人控制器；不直接读写 PDF/图片/CAD。

## 5. 迭代优化闭环（Phase 4）

```text
Generate Program
      │
      ▼
  Simulation ──► Simulation Result
      │
      ▼
   Evaluate ── Success? ──YES──► Finish
      │NO
      ▼
   Diagnose ──► Modify Program ──► Simulation (循环，最大 20 次)
```

优化目标：**最小化 Cycle Time**。
硬约束：`Collision=0 · Reachability=100% · Pick=100% · Place=100% · JointLimit=0 · SafetyViolation=0`。

## 6. 技术选型（Phase 0 建议，待确认）

| 层 | 建议技术 | 备注 |
| --- | --- | --- |
| 后端/Agent | Python 3.12+ | RoboDK Python API（robolink）原生支持 |
| API | FastAPI + Uvicorn | 见 `docs/10` |
| 前端 | Three.js + 原生 JS（或 Vite） | 见 `docs/11` |
| 数据 | JSON + JSON Schema（draft 2020-12） | `schemas/` |
| 仿真 | RoboDK（Phase 2 接入） | 后续可加 IsaacSim |
| RAG | 向量库（如 Chroma）+ Embedding | Phase 5 |

> ⚠️ 以上为 Phase 0 建议，实际选型需在进入 Phase 1 前确认（见 `docs/12`）。

## 7. 工艺 Agent 与 IERAgent 的职责边界（机器人软件组）

面向 iER 系列（目标 ER60-2000）的程序生成能力，由机器人软件组拆为两个解耦的 Agent：

| 维度 | 工艺 Agent（机器人软件组） | IERAgent（机器人软件组） |
| --- | --- | --- |
| 回答的问题 | **做什么**：工艺步骤、顺序、点位、姿态、约束 | **怎么做成程序**：程序结构、指令、参数、配置、检查 |
| 输入 | 生产需求 + 工艺流程 + 建模组场景数据 | 工艺任务 + 场景 + 机器人能力 + iER 知识 |
| 输出 | `process-task`（`schemas/process-task.schema.json`） | `ieragent-result`（`schemas/ieragent-result.schema.json`） |
| 是否涉及机器人语言 | 否 | 是（iER） |
| 是否计算坐标 | 可调用确定性程序计算点位 | 不计算坐标，只引用/校验 |
| 是否控制真实机器人 | 否 | 否 |

与本文 §3 既有模块清单的对应关系：

- **工艺 Agent** ≈ `Palletizing Planner` + `Task Specification` 的生产侧（工艺任务层）。
- **IERAgent** ≈ `Robot Agent`（能力/知识）+ `Program Agent`（IR/程序生成）+ `Program Validator`（检查）+ `Post Processor`（iER 语法），聚焦 iER 程序产出。
- **仿真模块** 提供 `Simulation Result` 反馈，IERAgent 据此修改程序（仿真接口当前未实现，先定义数据接口）。

详细设计：`docs/13-ieragent-agent-design.md`（功能）、`docs/14-ieragent-data-contract.md`（输入输出与交接）、`docs/15-ieragent-er60-case.md`（ER60-2000 案例）。

> ⚠️ 约束：iER 指令语法、参数单位/范围、ER60-2000 技术参数在官方手册提供前一律标记 `mock_template / 待确认`，禁止当作可执行程序交付。
