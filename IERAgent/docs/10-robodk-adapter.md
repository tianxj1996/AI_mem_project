# 10 · RoboDK Adapter 接口设计

## 1. 目标

把 RoboDK API 封装在 `simulator/robodk/` 内，Agent 层**不直接**使用 `robolink`。所有仿真器通过统一抽象接口访问，便于后续替换为 IsaacSim。

```text
simulator/
├── base/      # SimulatorAdapter 抽象接口 + 数据模型
├── robodk/    # RoboDKAdapter 实现
└── isaac/     # IsaacSimAdapter（后续，预留）
```

## 2. 统一抽象接口（base/simulator_adapter.py）

```python
from abc import ABC, abstractmethod

class SimulatorAdapter(ABC):
    """所有仿真器的统一接口。返回值均为标准化数据结构，不含仿真器 SDK 对象。"""

    @abstractmethod
    def connect(self, config: dict) -> None: ...

    @abstractmethod
    def disconnect(self) -> None: ...

    @abstractmethod
    def load_scene(self, scene_spec: dict) -> None:
        """加载 Scene Specification：仓库、传送带、托盘、障碍、安全区等。"""

    @abstractmethod
    def load_robot(self, robot_spec: dict) -> None:
        """加载机器人：型号/基座/TCP/关节限位/工具。"""

    @abstractmethod
    def load_program(self, program_ir: dict) -> None:
        """加载 Program IR（由 Post Processor 转成仿真器可执行程序后加载）。"""

    @abstractmethod
    def run_simulation(self, params: dict | None = None) -> dict:
        """执行仿真，返回统一 Simulation Result（见 docs/08）。"""

    @abstractmethod
    def pause(self) -> None: ...

    @abstractmethod
    def reset(self) -> None:
        """复位仿真状态与机器人到初始位姿。"""

    # ---- 状态查询（统一返回） ----
    @abstractmethod
    def get_robot_state(self) -> dict:
        """返回 { joint_deg: [...], tcp_pose: {...} }。"""

    @abstractmethod
    def get_joint_state(self) -> dict: ...

    @abstractmethod
    def get_tcp_state(self) -> dict: ...

    @abstractmethod
    def get_collision_result(self) -> dict:
        """{ collision: bool, pairs: [...] }。"""

    @abstractmethod
    def get_reachability_result(self) -> dict:
        """{ reachable: bool, failed_targets: [...] }。"""

    @abstractmethod
    def get_cycle_time(self) -> float: ...

    @abstractmethod
    def get_task_result(self) -> dict:
        """抓取/放置等任务级结果。"""

    @abstractmethod
    def export_program(self, target_format: str, output_path: str) -> None:
        """导出具体机器人程序。"""

    @abstractmethod
    def export_trajectory(self, sample_rate_hz: float) -> dict:
        """导出关节/TCP 轨迹（供 Viewer 回放）。"""
```

## 3. RoboDKAdapter 实现要点（Phase 2）

| 能力 | RoboDK 对应 | 说明 |
| --- | --- | --- |
| load_scene | `RDK.AddFrame/AddShape` | 由 Scene Spec 逐个建对象，统一 mm |
| load_robot | `RDK.AddFile(robot_model)` 或 `Item` 参数化 | 需真实机器人 3D 模型 |
| load_program | `RDK.AddProgram` + `MoveJ/MoveL` | 由 IR → RoboDK 指令映射 |
| run_simulation | `program.RunCode()` / `Simulate` | 采集结果 |
| collision | `RDK.Collisions()` | 碰撞对检测 |
| reachability | `robot.SolveFK/SolveIK` 或 `MoveL_Test` | 可达性检查 |
| cycle_time | 仿真计时 / `program.RunCode` 计时 | |
| export_program | `program.MakeProgram(post_processor)` | 需对应控制器 Post Processor |

> ⚠️ 依赖确认项（见 `docs/12`）：RoboDK 中是否已有目标机器人的模型与 Post Processor；机器人型号、控制器、程序语言三者必须匹配。

## 4. 位姿转换约定

- Scene/Robot Spec 使用 `position(mm) + rotation_euler_zyx_deg`。
- Adapter 内部转换为 RoboDK `Pose(x,y,z,rx,ry,rz)`（mm + deg）。
- **Phase 2 集成时需核对 RoboDK 欧拉角顺序**（本设计假设 ZYX 内旋，若不匹配在 Adapter 层做一次性转换，禁止散落在 Agent 中）。

## 5. 错误处理

- 仿真器连接失败、模型缺失、Post Processor 缺失等，Adatper 返回结构化错误（`errors[]`，类型 `PROGRAM_ERROR` / `UNREACHABLE` / …），不抛裸异常给 Agent。
- 任何与真实机器人语义不一致之处，Adapter 必须标注 `source/assumption`，回传 Optimization Agent。

## 6. REST 接口（api/，Phase 2+）

```text
POST /scene/build
POST /program/generate
POST /simulation/run
POST /optimization/run
GET  /simulation/{id}
GET  /optimization/{id}
GET  /scene/{id}
GET  /program/{id}
```

最小闭环入口：`POST /optimization/run`（内部依次调用 scene → program → simulation → optimization）。
