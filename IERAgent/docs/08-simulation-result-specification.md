# 08 · Simulation Result Specification（仿真结果规格）

## 1. 目标

所有仿真器（RoboDK / IsaacSim）的输出统一转换为同一种 **Simulation Result** JSON，供 Simulation Agent 与 Optimization Agent 消费。

## 2. 成功示例

```json
{
  "schema_version": "0.1.0",
  "simulation_id": "sim_0001",
  "program_ref": "PALLET_MOCK_MAIN",
  "program_version": 1,
  "scene_ref": "mock_warehouse_scene",
  "success": true,
  "cycle_time_s": 8.72,
  "collision": false,
  "reachable": true,
  "pick_success": true,
  "place_success": true,
  "joint_limit_violation": false,
  "safety_violation": false,
  "path_length_mm": 12345,
  "errors": [],
  "warnings": []
}
```

## 3. 失败示例（结构化错误）

```json
{
  "success": false,
  "cycle_time_s": null,
  "collision": true,
  "reachable": false,
  "errors": [
    {
      "type": "COLLISION",
      "object_a": "robot_01",
      "object_b": "conveyor_a",
      "time_s": 4.52,
      "position": [1200, 3400, 850]
    },
    {
      "type": "UNREACHABLE",
      "target": "place",
      "joint": [160, -45, 120, 0, 60, 0],
      "reason": "joint_2 exceeds limit at target"
    }
  ]
}
```

## 4. 错误类型枚举

```text
COLLISION         碰撞
UNREACHABLE       不可达
JOINT_LIMIT       关节超限
SINGULARITY       奇异点
PICK_FAILED       抓取失败
PLACE_FAILED      放置失败
SAFETY_VIOLATION  安全区违规
CYCLE_TIME_EXCEED 节拍超时
PROGRAM_ERROR     程序执行错误
```

## 5. 字段说明

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `simulation_id` | string | 唯一 ID |
| `program_ref` / `program_version` | string/int | 对应程序版本 |
| `scene_ref` | string | 对应场景 |
| `success` | bool | 全部约束满足 |
| `cycle_time_s` | number | 节拍（s），失败可为 null |
| `collision` | bool | 是否有碰撞 |
| `reachable` | bool | 是否全部可达 |
| `pick_success` / `place_success` | bool | 抓/放成功率 |
| `joint_limit_violation` / `safety_violation` | bool | |
| `path_length_mm` | number | 路径总长 |
| `errors[]` | array | 结构化错误（见上） |
| `warnings[]` | array | 非致命告警 |

## 6. 轨迹数据（simulation/trajectory.json）

供 Three.js Viewer 回放，由仿真器导出、Adapter 统一：

```json
{
  "schema_version": "0.1.0",
  "program_ref": "PALLET_MOCK_MAIN",
  "sample_rate_hz": 50,
  "joint_trajectory": [
    { "t_s": 0.0,  "joint_deg": [0, -30, 90, 0, 60, 0] },
    { "t_s": 0.02, "joint_deg": [0.1, -30.1, 90.0, 0.0, 60.0, 0.0] }
  ],
  "tcp_trajectory": [
    { "t_s": 0.0, "position": [0, 0, 0], "rotation_euler_zyx_deg": [0, 0, 0] }
  ]
}
```

## 7. 与 Adapter 的关系

`SimulatorAdapter.get_*` 返回原始数据，由 Simulation Agent 负责**解析并统一**为上述结构。Agent 不接触仿真器 SDK 细节。
