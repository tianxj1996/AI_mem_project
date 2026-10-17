# 02 · 数据流与模块关系

## 1. 端到端数据流

```text
真实数据 / Mock 数据
        │
        ▼
  数据标准化 (Data Standardization)
  warehouse.json robot.json conveyor.json pallet.json product.json gripper.json task.json
        │
        ▼
  Scene Specification  ──Scene Builder──►  Digital Twin Scene
        │                                        │
        ▼                                        │
  Robot Specification ◄────────────── Robot Agent（参数/知识检索）
        │
        ▼
  Task Specification ──Palletizing Planner──►  Pick/Place Targets + Layer + Sequence
        │                                        │
        ▼                                        ▼
  Program Agent ──► Program Specification (IR) ──► Program Validation
                                                          │
                                                          ▼
                                                  Post Processor ──► 机器人程序
                                                          │
                                                          ▼
  Simulator Adapter (RoboDK) ◄── load_scene/load_robot/load_program
        │
        ▼
  run_simulation ──► Simulation Result (统一 JSON)
        │
        ▼
  Optimization Agent：Diagnose ──► Program Modification
        │                                        │
        └──────────── 再次仿真 ◄──────────────────┘   （≤ 20 次）
                          │
                    满足约束（或达到上限）
                          │
                          ▼
  Final Program + Scene + Parameters + Report
```

## 2. 核心数据结构流转

```text
┌───────────────┐   ┌──────────────────┐   ┌──────────────────┐
│ 场景输入片段    │──►│ Scene            │──►│ Digital Twin     │
│ (scene inputs) │   │ Specification    │   │ Scene (世界坐标)   │
└───────────────┘   └──────────────────┘   └──────────────────┘
                            ▲                        │
┌───────────────┐           │                        │
│ Robot Spec    │───────────┘                        │
└───────────────┘                                    │
┌───────────────┐   ┌──────────────────┐             │
│ Task Spec     │──►│ Program          │◄────────────┘
└───────────────┘   │ Specification(IR)│
                    └────────┬─────────┘
                             │ 运行
                             ▼
                    ┌──────────────────┐   ┌──────────────────┐
                    │ Simulation       │──►│ Optimization     │
                    │ Result           │   │ Result/History   │
                    └──────────────────┘   └──────────────────┘
```

## 3. 各阶段的输入 → 输出

| 阶段 | 输入 | 处理 | 输出 |
| --- | --- | --- | --- |
| 数据标准化 | 原始文件/JSON 片段 | Schema 校验、单位/坐标系统一 | 标准 JSON（Scene/Robot/Task 输入） |
| 场景构建 | Scene Spec + Assets | scene_builder 坐标装配 | Digital Twin Scene（世界坐标） |
| 任务规划 | Task Spec | Palletizing Planner 确定性计算 | Targets / Layer / Sequence |
| 程序生成 | Task + Robot + Targets + Knowledge | Program Agent | Program Specification (IR) |
| 程序校验 | Program IR | Validator | 通过/失败 + 原因 |
| 仿真 | Program + Scene | Simulator Adapter | Simulation Result |
| 优化 | Program + Result + Constraint | Optimization Agent | Program Modification |
| 输出 | 最终各产物 | 汇总 | output/ 目录（见下） |

## 4. 最终输出目录（一次完整任务）

```text
output/
├── scene.json              # 最终数字孪生场景
├── robot.json              # 机器人规格
├── task.json               # 任务规格
├── program/
│   ├── main.xxx            # 主程序（具体机器人语言，Phase 3+）
│   └── subprogram.xxx      # 子程序（Pick/Move/Place/Palletize）
├── simulation/
│   ├── result.json         # 最终仿真结果
│   └── trajectory.json     # 轨迹数据
├── optimization/
│   ├── history.json        # 优化历史（iteration/program_version/…）
│   └── final_result.json
└── report/
    └── report.md           # 最终报告
```

## 5. 模块依赖（关键约束）

- `agents/*` 只依赖**标准化数据结构**，不 import 仿真器 SDK、不解析 CAD。
- `simulator/base` 定义 `SimulatorAdapter` 抽象接口，`robodk/`、`isaac/` 各自实现。
- `scene_builder`、`post_processor`、`validator`、坐标/运动学工具为**纯确定性代码**，供 Agent 调用。
- `viewer` 只读 `Scene State / Simulation State`，不反向写入仿真器。
- Agent 与 Agent 之间通过**标准化数据结构**传递，不通过函数直连（便于替换与测试）。
