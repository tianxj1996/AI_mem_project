# 06 · Task Specification（码垛任务规格）

## 1. 目标

Task Specification 描述**一次码垛任务**：产品、托盘、码垛模式、层结构、数量、接近方向、取料/放料位置、工艺参数。它是 Palletizing Planner 的唯一输入。

## 2. 顶层结构（task.json）

```json
{
  "schema_version": "0.1.0",
  "id": "task_palletize_01",
  "name": "Conveyor A → Pallet 码垛",
  "source": "mock",
  "product_ref": "product_box_01",
  "gripper_ref": "gripper_01",
  "pallet_ref": "pallet_01",
  "pick": { /* PickSpec */ },
  "place": { /* PlaceSpec */ },
  "pattern": { /* PatternSpec */ },
  "motion": { /* 运动/工艺参数 */ },
  "io": { /* I/O 动作 */ },
  "constraints": { /* 任务级约束 */ }
}
```

## 3. 取料 / 放料

```json
"pick": {
  "station": "conveyor_a",
  "position": [3000, 4600, 1000],              // 箱子顶面中心，世界坐标
  "rotation": { "rotation_euler_zyx_deg": [180, 0, 0] }, // 工具 Z 向下抓取（MOCK）
  "approach_direction": "top",                 // top | side
  "approach_dist_mm": 100,
  "depart_dist_mm": 100
},
"place": {
  "station": "pallet_01",
  "approach_direction": "top",
  "approach_dist_mm": 100,
  "depart_dist_mm": 100
}
```

## 4. 码垛模式（第一阶段：固定模式）

```json
"pattern": {
  "type": "grid",                        // 第一阶段仅 grid
  "rows": 3,                             // Y 方向（托盘宽）
  "columns": 3,                          // X 方向（托盘长）
  "layers": 5,
  "row_pitch_mm": 300,                   // 箱子 Y 间距
  "column_pitch_mm": 400,                // 箱子 X 间距
  "layer_height_mm": 200,                // 每层高度
  "first_box_offset_mm": [200, 150, 100], // 第一箱中心相对 pallet_frame（左下角上表面）
  "layer_offset_mm": [0, 0, 0],          // 每层偏移（可做交错，Phase 1 为 0）
  "total_boxes": 45
}
```

> 第一阶段仅支持：固定姿态、固定工件、固定托盘、固定码垛模式。交错/混合模式留到后续阶段。

## 5. 运动/工艺参数

```json
"motion": {
  "joint_speed_pct": 50,                 // 关节运动速度百分比
  "linear_speed_mm_s": 800,              // 直线运动速度
  "acceleration_pct": 50,
  "zone_mm": 20,                         // 过渡圆角/转弯半径
  "pick_linear_speed_mm_s": 200,
  "place_linear_speed_mm_s": 200
}
```

## 6. I/O 动作

```json
"io": {
  "grasp":  { "action": "set_do", "signal": "DO_GRIPPER_CLOSE", "value": true  },
  "release":{ "action": "set_do", "signal": "DO_GRIPPER_OPEN",  "value": true  },
  "grasp_confirm": { "action": "wait_di", "signal": "DI_GRIPPER_CLOSED", "value": true }
}
```

## 7. 任务级约束

```json
"constraints": {
  "target_cycle_time_s": 10.0,
  "max_cycle_time_s": 15.0,
  "collision": false,
  "reachability": true,
  "pick_success": true,
  "place_success": true,
  "joint_limit_violation": false,
  "safety_violation": false
}
```

## 8. Palletizing Planner 输出（供 Program Agent 使用）

```json
{
  "pick_targets": [ { "id": "pick_01", "position": [...], "rotation_euler_zyx_deg": [...] } ],
  "place_targets": [ { "id": "place_01", "pallet_slot": [0,0,0], "position": [...], "rotation_euler_zyx_deg": [...] } ],
  "layer_structure": { "layers": 5, "boxes_per_layer": 9, "boxes_total": 45 },
  "sequence": [ { "step": 1, "action": "pick", "target": "pick_01" }, ... ]
}
```

> 注意：place_targets 的坐标由**确定性程序**按 pattern 计算得到，不允许 LLM 直接算坐标（见原则 `docs/01`）。
