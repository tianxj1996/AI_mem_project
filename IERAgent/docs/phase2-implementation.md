# Phase 2 实施记录（phase2-implementation.md）

> 版本：v0.1（Phase 2 第一阶段）
> 原则：真实数据缺失的项一律 `UNRESOLVED`；RoboDK 缺失标 `BLOCKED BY ENVIRONMENT`；不伪造结果。

## 1. 环境检查结论（事实）

| 项 | 结论 |
| --- | --- |
| ER60-2000 STP/STEP/STL 模型 | ❌ 工作区无模型文件 |
| iER 手册正文（iEPM01V30401-01 等） | ❌ 只有编号引用，无内容 |
| DH / 关节限位 / 负载 / 臂展 / TCP / 控制器 / I/O 表 | ❌ 全部未提供 |
| RoboDK（`robolink`/`robodk`、RoboDK 进程/应用） | ❌ 环境无 |
| 型号 ER60-2000、厂商 Estun、手册编号 | ✅ 用户确认（`docs/15`） |

## 2. 已完成（确定性核心，可运行 + 有测试）

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 运动学 Schema（增补） | `schemas/robot-kinematics.schema.json` | 标准 DH 链 + flange + tcp；不破坏 `robot.schema.json` |
| 机器人数据模型 | `src/ieragent/robot/models.py` | `KinematicLink / RobotKinematics / TcpSpec` |
| 正运动学 FK | `src/ieragent/robot/kinematics.py` | 通用 DH：`forward_kinematics / tcp_pose`，输出 position/rotation/quaternion/world_matrix(列主序)/frames |
| 运动学校验 | `src/ieragent/robot/validator.py` | 关节计数/限位、链结构、TCP 校验 |
| 仿真器抽象接口 | `src/ieragent/simulator/base.py` | `SimulatorAdapter`（connect/load_scene/load_robot/load_program/run_simulation/…） |
| Mock 仿真器 | `src/ieragent/simulator/mock.py` | 确定性运行，返回 `cycle_time_source="mock_estimate"` 的仿真结果（符合 `simulation-result.schema.json`） |
| Pose 转换 | `src/ieragent/simulator/pose.py` | IERAgent ↔ RoboDK `[x,y,z,rx,ry,rz]`（**待实测核对**） |
| RoboDK Adapter 骨架 | `src/ieragent/simulator/robodk/adapter.py` | 完整接口 + `is_available()`，环境缺失时明确抛错 |
| 最小程序 IR | `src/ieragent/program/builder.py` | `Home→Pick→Place→Home`，复用 `program.schema.json`，`syntax_status=mock_template` |
| MOCK 运动学示例 | `examples/robot/er60-2000/robot_kinematics.MOCK.json` | 明确 `source=mock`，真实参数 UNRESOLVED |
| 数据缺口文档 | `docs/phase2-data-gaps.md` | 缺口总表 + 优先级 |

### 测试结果（真实执行）

```
pytest: 54 passed（Phase 1 的 32 个 + Phase 2 新增 22 个）
新增覆盖：DH 变换、FK 零位/单轴/多轴/关节数错误、TCP 变换、
        关节限位/链结构/TCP 校验、Pose 往返、Mock 仿真器、
        simulation-result/program/robot-kinematics 三个 Schema 一致性
```

## 3. 被阻塞项（明确标注，不冒充完成）

| 项 | 状态 | 阻塞原因 | 需要的输入 |
| --- | --- | --- | --- |
| 真实 ER60-2000 FK | `UNRESOLVED` | 无 DH/关节参数 | 官方手册 iEPM01V30401-01 |
| 真实机器人模型（Viewer） | `BLOCKED` | 无 STP/STL | 建模组模型 + 元数据 |
| Viewer 关节滑块联动 | `BLOCKED` | 无真实模型 + 无真实运动学 | 上两项 |
| RoboDK 真实仿真 | `BLOCKED BY ENVIRONMENT` | 无 RoboDK | RoboDK 安装/授权/模型库 |
| 真实 iER 程序语法 | `UNRESOLVED` | 无指令手册正文 | iEPM01V30402-01 |
| 真实 TCP | `UNRESOLVED` | 需现场标定 | 现场标定值 |

## 4. FK 约定（实现时确定）

- 采用 **标准 DH**：`T_link = Rz(θ) · Tz(d) · Tx(a) · Rx(α)`，`θ = θ_offset + q`（转动关节）。
- 结果 `world_matrix` 为 **16 元素列主序**，与 Phase 1 约定一致（Three.js `Matrix4.fromArray()` 直接用）。
- 复用 Phase 1 的 `transforms.py`（欧拉/四元数/矩阵），未重复实现、未改全局约定。
- RoboDK `Pose` 欧拉角顺序**假设与本项目同为内旋 ZYX，待实测核对**；差异只在 `simulator/pose.py` 处理。

## 5. 验收标准对照（§29）

| 验收项 | 状态 |
| --- | --- |
| A 真实机器人数据可识别 | ✅ 型号/厂商已识别，参数 UNRESOLVED |
| B 真实模型替换 MOCK | ❌ BLOCKED（无模型文件） |
| C FK + 自动化测试 | ✅ 框架 + 测试完成（真实参数待替换） |
| D Viewer 关节运动 | ❌ BLOCKED（无真实模型/运动学） |
| E Scene → Base → ER60 → Flange → TCP 关联 | ⚠ 数据结构 + TCP 变换已具备；真实数值待提供 |
| F RoboDK 闭环 | ❌ BLOCKED BY ENVIRONMENT（Adapter + Mock 已完成） |

## 6. 下一步（等真实数据到位后）

1. 用官方手册替换 `robot_kinematics.MOCK.json` → 真实 FK。
2. 建模组提供 STP/STL + 元数据 → 离线转 GLB → Viewer 替换 MOCK 机器人 + 关节树。
3. 安装 RoboDK → 完成 `RoboDKAdapter` 真实实现 + Pose 顺序核对 + 集成测试。
4. 指令手册 iEPM01V30402-01 → 替换 `syntax_status` 为 `manual_confirmed`，接后处理器。
