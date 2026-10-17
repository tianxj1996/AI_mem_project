# 03 · Schema 总览与约定

## 1. 设计目标

- 所有输入/中间/输出数据都用 **JSON**，并由 **JSON Schema（draft 2020-12）** 约束（`schemas/`）。
- 机器人程序先生成**机器人无关的 IR（Program Specification）**，再 Post Process 到具体机器人语言。
- 一个字段只有一种含义；所有物理量带单位或由全局约定确定。

## 2. 单位约定（全局默认）

| 物理量 | 单位 | 说明 |
| --- | --- | --- |
| 长度 / 坐标 / 尺寸 | **mm** | 全局唯一长度单位 |
| 角度（JSON 中的欧拉角） | **deg** | 内部计算可转 rad，但 JSON 一律 deg |
| 质量 | kg | |
| 时间 / 节拍 | s（秒） | 可带小数 |
| 线速度 / 加速度 | mm/s · mm/s² | |
| 关节速度 / 加速度 | deg/s · deg/s² | |
| 力 / 力矩 | N · N·m | |
| 路径长度 | mm | |

## 3. 坐标系约定

- 世界坐标系：**右手系，Z 轴向上**（`convention = "right_handed_z_up"`）。
- 位置 `position = [x, y, z]`（mm），**相对于 parent 坐标系**。
  `position` 是对象局部坐标系的原点。对带 `dimensions` 的盒状对象，**原点 = 包围盒中心**（几何范围为 `±dimensions/2`），`dimensions = [L, W, H]` 为完整尺寸；对点位/坐标系对象（如 `robot_base`、`pallet_frame`、TCP），`position` 即该点的坐标。
- 旋转 `rotation` 支持两种表示（二者等价，只能二选一）：
  1. `rotation_euler_zyx_deg = [rx, ry, rz]`：**内旋 ZYX**，即先绕 Z 转 rz、再绕（新）Y 转 ry、再绕（新）X 转 rx；旋转矩阵 `R = Rz(rz)·Ry(ry)·Rx(rx)`（列向量约定）。
  2. `rotation_quaternion = [x, y, z, w]`。
- 每个对象通过 `parent` 指定参考坐标系 id（`"world"` 或某个 frame id），形成**场景坐标系树（scene graph）**。

> ⚠️ 待确认：RoboDK `Pose(x,y,z,rx,ry,rz)` 的欧拉角顺序需在 Phase 2 集成时与实际 API 核对，若不一致由 Adapter 负责转换（见 `docs/10`、`docs/12`）。

## 4. 命名约定

| 项 | 约定 | 示例 |
| --- | --- | --- |
| 对象 id | `snake_case` + 类型后缀 | `robot_01`、`conveyor_a`、`pallet_01` |
| frame id | 以 `_frame` 结尾 | `world`、`robot_base`、`pallet_frame`、`tcp_frame` |
| 坐标分量 | 小写 `x y z` / `rx ry rz` | |
| 布尔 | 蛇形或标准命名 | `collision`、`is_reachable` |
| 版本 | `schema_version` = `"0.1.0"` | |

## 5. 公共类型（common.schema.json）

### 5.1 Transform（位姿）

```json
{
  "position": [x, y, z],            // mm，相对 parent
  "rotation": {
    "rotation_euler_zyx_deg": [rx, ry, rz]   // 或 rotation_quaternion
  }
}
```

### 5.2 SceneObject 基类（所有场景对象必须满足）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | ✅ | 全局唯一 |
| `type` | enum | ✅ | 见下表 |
| `name` | string | | 显示名 |
| `parent` | string | ✅ | 参考坐标系 id（`world` 或 frame id） |
| `position` | [x,y,z] | ✅ | 相对 parent，mm |
| `rotation` | 欧拉/四元数 | ✅ | 相对 parent，deg |
| `scale` | [x,y,z] | | 缩放（默认 [1,1,1]） |
| `dimensions` | [x,y,z] | | 包围盒尺寸，mm |
| `model` | string | | 3D 资产 id/路径（Phase 1 用 `box`/`cylinder` 等占位原语） |
| `coordinate_frame` | string | | 该对象自身局部坐标系 id（默认 = id） |
| `properties` | object | | 类型特定属性 |
| `source` | enum | ✅ | `mock`/`measured`/`cad`/`manual`/`assumed`/`confirmed` |

### 5.3 `type` 枚举

```text
warehouse | robot | conveyor | pallet | product | gripper |
safety_zone | obstacle | reference_frame | external_axis | io_point | tcp
```

### 5.4 `source` 枚举（数据来源标记，强制）

```text
mock      虚构/测试数据，禁止当作真实参数
measured  实际测量
cad       来自 CAD/STEP/STL 模型
manual    来自手册
assumed   假设值（必须能追溯，且最终需 confirmed）
confirmed 已由人工确认
```

## 6. Schema 文件清单

| 文件 | 用途 | 校验对象 |
| --- | --- | --- |
| `common.schema.json` | 公共类型（Vector3/Transform/SceneObject/…） | 被其它 schema `$ref` |
| `warehouse.schema.json` | 厂房 | `warehouse.json` |
| `robot.schema.json` | 机器人规格 | `robot.json` |
| `scene-object.schema.json` | 通用场景对象（conveyor/pallet/product/gripper/obstacle/safety_zone/reference_frame/external_axis/io_point） | 对应 `*.json` |
| `task.schema.json` | 码垛任务规格 | `task.json` |
| `scene.schema.json` | 统一场景规格（Scene Specification） | `scene.json` |
| `program.schema.json` | 程序规格（IR） | `program/*.json` |
| `simulation-result.schema.json` | 仿真结果 | `simulation/result.json` |
| `optimization-result.schema.json` | 优化结果/历史 | `optimization/*.json` |
| `process-task.schema.json` | 工艺任务（工艺 Agent → IERAgent） | `process-task.json` |
| `ieragent-request.schema.json` | IERAgent 输入（项目 + 机器人能力 + 工艺任务） | `ieragent-request.json` |
| `ieragent-result.schema.json` | IERAgent 输出（程序 + 参数 + 校验 + 待确认） | `ieragent-result.json` |

> 新增说明：`process-task / ieragent-request / ieragent-result` 为面向 iER 系列（目标 ER60-2000）程序生成链路的三个 Schema，与既有 9 个 Schema 共存，详见 `docs/14-ieragent-data-contract.md`。

## 7. 两层数据：输入片段 vs 统一场景

- **输入片段**（`examples/mock/*.json`）：`warehouse / robot / conveyor / pallet / product / gripper / task`，各文件是独立对象/规格，parent 关系显式声明。
- **统一场景**（`scene.json`）：由 Scene Agent/Builder 汇总为一个含 `objects[]` 的 Scene Specification，所有对象均解析到世界坐标树中。

两者由 `scene.schema.json` 与对应对象 schema 分别约束。
