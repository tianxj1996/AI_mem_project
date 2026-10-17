# 09 · Optimization Result Specification（优化结果规格）

## 1. 目标

Optimization Result 记录**每次迭代**的参数变更、仿真结果、节拍与错误，形成可追溯的优化历史；最终产出 `final_result.json`。

## 2. 优化历史（optimization/history.json）

```json
{
  "schema_version": "0.1.0",
  "optimization_id": "opt_0001",
  "program_ref": "PALLET_MOCK_MAIN",
  "max_iterations": 20,
  "iterations": [
    {
      "iteration": 1,
      "program_version": 1,
      "parameter_change": {
        "changed": ["motion.linear_speed_mm_s"],
        "from": { "motion.linear_speed_mm_s": 800 },
        "to":   { "motion.linear_speed_mm_s": 600 },
        "reason": "place 直线段出现碰撞，降低接近速度并增大 zone"
      },
      "simulation_result": { "success": false, "collision": true, "cycle_time_s": null },
      "errors": [ { "type": "COLLISION", "object_a": "robot_01", "object_b": "pallet_01" } ]
    },
    {
      "iteration": 7,
      "program_version": 7,
      "parameter_change": {
        "changed": ["targets"],
        "from": { "targets.place.position": [5100, 1500, 350] },
        "to":   { "targets.place.position": [5100, 1500, 330] },
        "reason": "优化放置高度"
      },
      "simulation_result": {
        "success": true, "collision": false, "reachable": true,
        "pick_success": true, "place_success": true,
        "joint_limit_violation": false, "safety_violation": false,
        "cycle_time_s": 8.72, "path_length_mm": 11000
      },
      "errors": []
    }
  ]
}
```

## 3. 最终结果（optimization/final_result.json）

```json
{
  "schema_version": "0.1.0",
  "optimization_id": "opt_0001",
  "success": true,
  "converged": true,
  "final_iteration": 7,
  "best_program_version": 7,
  "best_cycle_time_s": 8.72,
  "constraint_check": {
    "collision": false,
    "reachability": true,
    "pick_success": true,
    "place_success": true,
    "joint_limit_violation": false,
    "safety_violation": false
  },
  "optimization_strategy_used": ["rule_based", "parameter_search"],
  "summary": "第 7 次迭代满足全部约束，节拍 8.72s"
}
```

## 4. 字段说明

| 字段 | 说明 |
| --- | --- |
| `iteration` | 迭代序号（1-based） |
| `program_version` | 程序版本号（每次修改 +1） |
| `parameter_change.changed` | 修改的字段路径 |
| `parameter_change.from/to` | 修改前后值 |
| `parameter_change.reason` | 修改原因（诊断结论） |
| `simulation_result` | 该版本仿真结果（引用 `docs/08`） |
| `converged` | 是否收敛（满足全部约束） |

## 5. 优化策略（Phase 4）

- 第一阶段：**Rule Based + LLM Reasoning + Parameter Search**，不使用强化学习。
- 可调参数：速度、加速度、过渡点、中间点、运动顺序、抓取点、放置点。
- 目标：`Minimize Cycle Time`；硬约束见 `docs/01 §5`。
- 最大迭代次数：**20**，防止无限循环。
