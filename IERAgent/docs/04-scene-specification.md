# 04 · Scene Specification（场景规格）

## 1. 目标

Scene Specification 是**所有真实/虚构场景的统一 JSON 表示**。所有对象具有明确世界坐标，禁止“视觉上差不多”的摆放。

## 2. 顶层结构（scene.json）

```json
{
  "schema_version": "0.1.0",
  "name": "mock_warehouse_scene",
  "description": "Phase 0 虚构码垛场景",
  "source": "mock",
  "units": { "length": "mm", "angle": "deg", "mass": "kg", "time": "s" },
  "world_frame": {
    "id": "world",
    "position": [0, 0, 0],
    "rotation_euler_zyx_deg": [0, 0, 0],
    "convention": "right_handed_z_up"
  },
  "objects": [ /* SceneObject[] */ ],
  "frames": [ /* ReferenceFrame[] */ ],
  "constraints": { /* 可选：安全区/工作空间约束 */ }
}
```

## 3. 场景对象分类

| type | 说明 | 关键 properties |
| --- | --- | --- |
| `warehouse` | 厂房（地板/边界/柱） | 内部尺寸、柱位置 |
| `robot` | 机器人（引用 Robot Specification） | base_frame、轴数、可达半径 |
| `conveyor` | 传送带 | 输送面高度、输送方向、速度 |
| `pallet` | 托盘 | 尺寸、货位坐标系 |
| `product` | 货物/箱子 | 尺寸、质量、抓取面 |
| `gripper` | 夹具/吸盘（工具） | TCP 偏移、开合 I/O |
| `safety_zone` | 安全区 | 几何、是否允许进入 |
| `obstacle` | 障碍物 | 几何、是否与路径冲突 |
| `reference_frame` | 参考坐标系 | 定义 frame id |
| `external_axis` | 附加轴（如变位机/导轨） | 轴类型、限位、行程 |
| `io_point` | I/O 点位 | 端口、类型、默认值 |
| `tcp` | 工具中心点 | 相对法兰的位姿 |

## 4. 关键坐标关系（必须明确）

| 关系 | 字段 |
| --- | --- |
| Robot Base ↔ World | `robot.base_frame`（frame 的 parent=world） |
| Conveyor ↔ World | conveyor 的 `parent` + `position` |
| Pallet ↔ World | pallet 的 `parent` + `position` |
| Workpiece ↔ Pallet | 由 Palletizing Planner 输出 targets，target 挂在 `pallet_frame` |
| Tool/TCP ↔ Robot Flange | gripper/tcp 的 `parent = robot_flange_frame` |
| Flange ↔ Robot Base | 由机器人运动学（确定性程序）计算 |

## 5. 参考坐标系（frames）

```json
{
  "id": "pallet_frame",
  "type": "reference_frame",
  "parent": "world",
  "position": [4500, 1000, 150],
  "rotation": { "rotation_euler_zyx_deg": [0, 0, 0] },
  "properties": { "note": "托盘货位原点：托盘左下角上表面" }
}
```

约定：
- `world` 为根坐标系。
- `robot_base`：机器人安装底座中心，地面。
- `robot_flange`：机器人法兰中心（运动学计算得到，可不在输入中显式给出）。
- `tcp_frame`：工具中心点，parent = `robot_flange`。
- `pallet_frame`：托盘货位原点（用于码垛 pattern 索引，默认在托盘左下角上表面）。

## 6. 完整性要求（Scene Agent）

输入信息不足时，Scene Agent **必须输出 Missing Information**，不得编造关键尺寸。例如：

```json
{
  "missing": [
    { "field": "conveyor.position.z", "reason": "传送带安装高度未提供", "required_for": "放置可达性检查" }
  ]
}
```

对于测试数据可用 mock，但必须标记 `source = "mock"`。

## 7. 约束示例

```json
"constraints": {
  "safety_zones": ["safety_zone_01"],
  "work_envelope": { "center": [3500, 2000, 0], "radius_mm": 3200 },
  "forbidden_regions": ["obstacle_01"]
}
```
