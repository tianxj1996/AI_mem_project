# 数据对接示例（docs/data-contract-examples/）

本目录提供一组**最小、完整、可校验**的 JSON 数据示例，供建模组、机器人软件组、工艺组
参考数据结构。所有“有效示例”均严格遵循 `schemas/` 中的 JSON Schema（draft 2020-12），
并已用项目内校验器实际执行校验。

> 校验工具：`ieragent.scene_builder.validator.InputValidator`
> 校验时间：2026-09-20（以实际运行输出为准，见下方结果）
> 注意：示例中的坐标、尺寸、质量等均为 **MOCK 示例值（source=mock）**，仅用于说明格式，不代表真实工程参数。

## 1. 示例文件清单与 Schema 映射

| 文件 | 用途 | 对应 Schema | 校验结果 |
| --- | --- | --- | --- |
| `warehouse.example.json` | 厂房 | `schemas/warehouse.schema.json` | ✅ PASS |
| `robot.example.json` | 机器人规格 | `schemas/robot.schema.json` | ✅ PASS |
| `conveyor.example.json` | 传送带 | `schemas/scene-object.schema.json` | ✅ PASS |
| `pallet.example.json` | 托盘 | `schemas/scene-object.schema.json` | ✅ PASS |
| `product.example.json` | 工件/纸箱 | `schemas/scene-object.schema.json` | ✅ PASS |
| `gripper.example.json` | 夹具 | `schemas/scene-object.schema.json` | ✅ PASS |
| `safety_zone.example.json` | 安全区 | `schemas/scene-object.schema.json` | ✅ PASS |
| `task.example.json` | 码垛工艺任务 | `schemas/task.schema.json` | ✅ PASS |
| `scene.example.json` | 统一场景规格（最小） | `schemas/scene.schema.json` | ✅ PASS |
| `invalid_scene.example.json` | 错误示例（故意不合法） | `schemas/scene.schema.json` | ❌ FAIL（预期） |
| `process-task.example.json` | 工艺任务（工艺 Agent → IERAgent） | `schemas/process-task.schema.json` | ✅ PASS |
| `ieragent-request.example.json` | IERAgent 输入（ER60-2000 占位示例） | `schemas/ieragent-request.schema.json` | ✅ PASS |
| `ieragent-result.example.json` | IERAgent 输出（程序模板 + 校验） | `schemas/ieragent-result.schema.json` | ✅ PASS |
| `models_manifest.example.json` | 模型文件清单 | **无 Schema（建议扩展）** | 不参与校验 |

## 2. 实际校验结果

```
PASS  warehouse.example.json  vs warehouse.schema.json  (0 errors)
PASS  robot.example.json      vs robot.schema.json      (0 errors)
PASS  conveyor.example.json   vs scene-object.schema.json (0 errors)
PASS  pallet.example.json     vs scene-object.schema.json (0 errors)
PASS  product.example.json    vs scene-object.schema.json (0 errors)
PASS  gripper.example.json    vs scene-object.schema.json (0 errors)
PASS  safety_zone.example.json vs scene-object.schema.json (0 errors)
PASS  task.example.json       vs task.schema.json       (0 errors)
PASS  scene.example.json      vs scene.schema.json      (0 errors)
PASS  process-task.example.json vs process-task.schema.json (0 errors)
PASS  ieragent-request.example.json vs ieragent-request.schema.json (0 errors)
PASS  ieragent-result.example.json vs ieragent-result.schema.json (0 errors)

invalid_scene.example.json（预期失败）：
  - objects[0].id            -> 'id' is a required property
  - objects[0].parent        -> 'parent' is a required property
  - objects[0].rotation      -> 'rotation' is a required property
  - objects[0].source        -> 'source' is a required property
  - objects[0].dimensions    -> '6000x1200x800' is not of type 'array'
  - source                   -> 'unknown_source' is not one of
                                 ['mock','measured','cad','manual','assumed','confirmed']
```

## 3. 数据引用关系

- `task.example.json` 通过 `product_ref / gripper_ref / pallet_ref` 引用 `product_box_01 / gripper_01 / pallet_01`。
- `robot.example.json` 通过 `tool.ref = gripper_01`、`tcp.id = tcp_01` 关联夹具与 TCP。
- 场景对象通过 `parent` 字段挂到 `world` 或某个坐标系 id（如 `robot_flange`、`pallet_frame`）。
- `pallet.example.json` 内嵌 `pallet_frame`（托盘货位原点），供码垛 pattern 索引使用。

## 4. 关键约定（务必遵守）

- 单位：长度 **mm**、角度 **deg**、质量 **kg**、时间 **s**。
- 世界坐标：**右手系，Z 轴向上**；`convention = "right_handed_z_up"`。
- 旋转二选一：`rotation_euler_zyx_deg = [rx, ry, rz]`（内旋 ZYX，`R = Rz·Ry·Rx`）或 `rotation_quaternion = [x, y, z, w]`。
- **盒状对象 `position` = 包围盒中心**（几何 ±`dimensions/2`）；点位/坐标系对象 `position` = 该点坐标。
- `source` 枚举：`mock / measured / cad / manual / assumed / confirmed`（必须填写，禁止把 mock 当真实数据）。
- 每个对象必须含：`id / type / parent / position / rotation / source`。

## 5. 缺失 / 待扩展内容（如实说明）

1. **模型文件清单**：当前无 Schema。`models_manifest.example.json` 仅为**建议结构**（含 asset_id / file / format / units / origin / local_axis / version / source / owner / status / applies_to），需建模组与项目组确认后，再决定是否新增 Schema。
2. **机器人运动学参数（DH 等）**：`robot.schema.json` 目前只有关节限位/速度/加速度，无运动学参数；法兰→基座的位姿计算、TCP 世界位姿在 Phase 2/3 前无法求解（Phase 1 中 `gripper`/`tcp_01` 为 `unresolved_kinematic`）。**建议扩展**机器人 Schema 增加运动学参数字段（待机器人软件组确认）。
3. 图片/平面图推断的尺寸坐标：必须标记 `source=assumed` 或 `source=measured`，不能与 `cad/confirmed` 混用。

## 6. 如何校验自己的数据

```bash
cd IERAgent
python3 - <<'PY'
import json, pathlib
from ieragent.scene_builder.validator import InputValidator
v = InputValidator(pathlib.Path("schemas"))
data = json.loads(pathlib.Path("你的文件.json").read_text(encoding="utf-8"))
for e in v.validate(data, "scene-object.schema.json"):
    print(e["path"], e["message"])
PY
```

或直接用 Scene Builder 整体构建：`python3 -m ieragent.scene_builder.cli`。

## 7. iER 程序生成链路示例（新增）

`process-task / ieragent-request / ieragent-result` 三个示例面向 iER 系列（目标 **ER60-2000**）的程序生成链路，串联「工艺 Agent → IERAgent → 仿真/人工审核」。其中 ER60-2000 型号与厂商由用户确认，其余数值均为**示例占位（source=mock）**，禁止作为真实参数。详见：

- `docs/13-ieragent-agent-design.md`（功能设计）
- `docs/14-ieragent-data-contract.md`（输入输出与交接）
- `docs/15-ieragent-er60-case.md`（ER60-2000 案例）
