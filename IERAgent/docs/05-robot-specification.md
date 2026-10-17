# 05 · Robot Specification（机器人规格）

## 1. 目标

Robot Specification 描述机器人的**型号、运动学、负载、关节限位、速度、工具、TCP、坐标系、I/O、外部轴**，是 Program Agent 生成与校验程序、Simulation Adapter 建立仿真模型的依据。

## 2. 顶层结构（robot.json）

```json
{
  "schema_version": "0.1.0",
  "id": "robot_01",
  "name": "MOCK Palletizing Robot",
  "manufacturer": "Estun",
  "model": "ER180-4-3200",
  "type": "robot",
  "robot_type": "articulated_6_axis",
  "source": "mock",
  "base_frame": { "parent": "world", "position": [3500, 2000, 0], "rotation": { "rotation_euler_zyx_deg": [0, 0, 0] } },
  "payload_kg": 180.0,
  "reach_mm": 3200.0,
  "repeatability_mm": 0.15,
  "axes": [ /* JointSpec[] */ ],
  "tcp": { /* TcpSpec */ },
  "tool": { "ref": "gripper_01" },
  "io": { /* I/O 定义 */ },
  "external_axes": [ /* 可选 */ ],
  "controller": { "name": "MOCK_CTRL", "post_processor": "TODO_confirm" },
  "knowledge_refs": ["mock_robot_manual.md", "mock_robot_instruction.json"]
}
```

## 3. 关节规格（JointSpec）

```json
{
  "index": 1,
  "name": "J1",
  "type": "revolute",                 // revolute | prismatic
  "limit_min_deg": -180.0,
  "limit_max_deg": 180.0,
  "max_velocity_deg_s": 120.0,
  "max_acceleration_deg_s2": 300.0
}
```

## 4. TCP / 工具

```json
{
  "id": "tcp_01",
  "parent": "robot_flange",
  "position": [0, 0, 250],
  "rotation": { "rotation_euler_zyx_deg": [0, 0, 0] },
  "tool_mass_kg": 35.0,
  "tool_cog": [0, 0, 120],
  "note": "TCP 相对法兰中心的偏移（MOCK，需真实示教确认）"
}
```

## 5. I/O 定义（示例）

```json
"io": {
  "digital_outputs": [
    { "id": "DO_GRIPPER_CLOSE", "address": 1, "default": false },
    { "id": "DO_GRIPPER_OPEN",  "address": 2, "default": false }
  ],
  "digital_inputs": [
    { "id": "DI_GRIPPER_CLOSED", "address": 1 },
    { "id": "DI_PALLET_READY",   "address": 2 }
  ]
}
```

## 6. 附加轴（Phase 5+）

```json
"external_axes": [
  {
    "id": "ext_axis_01",
    "type": "linear_track",            // 或 positioner
    "axis": 7,
    "parent": "world",
    "position": [0,0,0],
    "rotation_euler_zyx_deg": [0,0,0],
    "stroke_mm": 4000,
    "limit_min_mm": 0,
    "limit_max_mm": 4000,
    "source": "mock"
  }
]
```

## 7. 知识引用

`knowledge_refs` 指向 `knowledge/robot/**` 与 `examples/mock/mock_robot_manual.md`、`mock_robot_instruction.json`。Agent 生成程序前必须能检索：指令定义、参数格式、运动指令、I/O、通信、外部轴、工具/TCP、坐标系、速度、加速度、程序结构、错误代码、传送带控制、码垛相关指令（Phase 5 RAG 落地）。

> ⚠️ `manufacturer/model/payload/reach/关节限位` 当前为 **MOCK**，必须等待真实 Estun 型号与手册确认后才能替换为 `source = manual/measured`（见 `docs/12`）。
