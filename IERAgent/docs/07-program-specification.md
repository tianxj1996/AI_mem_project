# 07 · Program Specification（程序规格 / IR）

## 1. 目标

Program Specification 是**机器人无关的中间表示（IR）**。Program Agent 生成 IR，经四类校验后再由 Post Processor 转成具体机器人语言（Estun/ABB/KUKA/FANUC…）。

> 设计原则：LLM 不直接写机器人源代码；它只生成结构化 IR。运动学坐标、target 数值由确定性程序计算/校验。

## 2. 顶层结构

```json
{
  "schema_version": "0.1.0",
  "program_name": "PALLET_MOCK_MAIN",
  "version": 1,
  "robot_ref": "robot_01",
  "tool_ref": "tcp_01",
  "frame_ref": "world",
  "modules": [ /* Module[] */ ],
  "targets": [ /* Target[] */ ],
  "io_map": { /* signal → address，来自 Robot Spec */ },
  "metadata": { "generated_by": "program_agent", "source": "mock" }
}
```

## 3. 程序结构（强制分层）

```text
Main Program（main）
   └─ Home
   └─ 循环：
        Pick    →  Move  →  Place   （→ Palletize 计数/换层）
```

```json
"modules": [
  { "name": "Main",     "type": "main",      "instructions": [ ... ] },
  { "name": "Pick",     "type": "subprogram", "instructions": [ ... ] },
  { "name": "Move",     "type": "subprogram", "instructions": [ ... ] },
  { "name": "Place",    "type": "subprogram", "instructions": [ ... ] },
  { "name": "Palletize","type": "subprogram", "instructions": [ ... ] }
]
```

## 4. 指令类型（IR 指令集）

| 指令 | 说明 | 关键参数 |
| --- | --- | --- |
| `move_j` | 关节运动 | `target`, `speed_pct`, `zone_mm` |
| `move_l` | 直线运动 | `target`, `speed_mm_s`, `zone_mm` |
| `set_do` | 置数字输出 | `signal`, `value` |
| `wait_di` | 等待数字输入 | `signal`, `value`, `timeout_s` |
| `wait_time` | 等待时间 | `seconds` |
| `call` | 调用子程序 | `module` |
| `loop_start` / `loop_end` | 循环 | `count` |
| `comment` | 注释 | `text` |
| `set_speed` | 设置速度 | `speed_pct`, `speed_mm_s` |
| `set_accel` | 设置加速度 | `accel_pct` |

示例：

```json
{ "op": "move_j",  "target": "home",        "speed_pct": 50, "zone_mm": 50 },
{ "op": "move_l",  "target": "pick_approach","speed_mm_s": 400 },
{ "op": "move_l",  "target": "pick",        "speed_mm_s": 200 },
{ "op": "set_do",  "signal": "DO_GRIPPER_CLOSE", "value": true },
{ "op": "wait_di", "signal": "DI_GRIPPER_CLOSED", "value": true, "timeout_s": 2.0 },
{ "op": "move_l",  "target": "pick_depart", "speed_mm_s": 400 },
{ "op": "move_j",  "target": "place_approach", "speed_pct": 60, "zone_mm": 30 },
{ "op": "move_l",  "target": "place",       "speed_mm_s": 200 },
{ "op": "set_do",  "signal": "DO_GRIPPER_OPEN", "value": true },
{ "op": "call",    "module": "Palletize" }
```

## 5. Target 定义

```json
"targets": [
  {
    "id": "home",
    "type": "joint",
    "joint_deg": [0, -30, 90, 0, 60, 0]
  },
  {
    "id": "pick_approach",
    "type": "cartesian",
    "frame": "world",
    "position": [3000, 4600, 1100],
    "rotation_euler_zyx_deg": [180, 0, 0],
    "config": "auto"
  },
  {
    "id": "place",
    "type": "cartesian",
    "frame": "world",
    "position": [5100, 1500, 350],
    "rotation_euler_zyx_deg": [180, 0, 0],
    "config": "auto"
  }
]
```

- `type = joint`：以关节角定义（最可靠，避免逆解歧义）。
- `type = cartesian`：以笛卡尔位姿定义，`config` 用于逆解选择（`auto` / 具体构型）。
- 所有 target 数值由确定性程序计算/校验；LLM 只负责编排指令序列与选型。

## 6. 校验（进入仿真前必须全部通过）

| 校验 | 内容 |
| --- | --- |
| Syntax Validation | IR 结构合法、字段完整、op 存在 |
| Instruction Validation | 指令属于该机器人知识库已确认的指令集 |
| Parameter Validation | 速度/加速度/zone 在机器人能力范围内、target 可达、关节不超限 |
| Safety Validation | 无安全区违规、无碰撞区进入、TCP 载荷/力矩不超限 |

## 7. Post Processor（Phase 3）

- 输入：Program IR + Robot Knowledge（指令格式/语法）。
- 输出：具体机器人语言（`output/program/main.xxx`）。
- 每个机器人型号/控制器对应一个 Post Processor；Phase 0 只定义接口，具体语言待确认（见 `docs/12`）。
