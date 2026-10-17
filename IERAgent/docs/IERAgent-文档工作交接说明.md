# IERAgent 文档工作交接说明

> 本文件是新对话的**唯一入口**。新对话请先读本文件，再按需读取指定文档，**不要**扫描和重新总结整个项目。
> 生成背景（三轮）：
> - 第 1 轮：完成 IERAgent 项目整体方案、部门数据对接清单、数据对接示例与 PPT 的编制，并对项目做了 `AIPALLET → IERAgent` 重命名。
> - 第 2 轮：面向 iER 系列（目标 ER60-2000）细化 IERAgent 功能设计、输入输出数据契约、ER60-2000 案例，新增 3 个 Schema 与 3 个示例。
> - 第 3 轮（本轮）：根据 **Phase 2 实际开发状态**反向整理全部数据参数，形成参数需求总表、缺口清单、数据模板、建模组/机器人软件组交付模板与完整 Demo 示例。

---

## 1. 项目背景与目标

**IERAgent** 面向工业机器人码垛/搬运场景，在「与真实设备布局、机器人参数一致的数字孪生环境」中，由 Agent 辅助完成 `场景组织 → 任务规划 → 程序生成 → 仿真验证 → 分析调整 → 输出程序与报告` 的闭环。

- **目标机型**：埃斯顿 iER 系列 **ER60-2000-PL**（**4 轴码垛机器人 J1~J4**，负载 60kg、臂展 2000mm、重复定位 ±0.03mm——已从官方手册确认，见 `docs/phase2-robot-data-extracted.md` §0）。
- **当前工作范围**：文档与数据契约整理 + Phase 2 确定性核心（FK / 程序 IR / 仿真器抽象 / iER emitter）；**不接入真实 RoboDK、不修改 Phase 1 业务约定**。

---

## 2. 当前项目状态

### 2.1 已实现（有代码 + 测试，可运行）

| 阶段 | 内容 |
| --- | --- |
| Phase 0 | 12 篇设计文档（`docs/01~12`）、JSON Schema、Mock 数据、目录骨架 |
| Phase 1 | Scene Builder（`transforms/validator/builder/cli`）、Three.js 只读 Viewer（Vue3+Vite+TS）、FastAPI（`/health` `/api/scene` `/api/scene/report` `/api/scene/objects`） |
| **Phase 2（部分）** | `src/ieragent/program/`（IR builder + `ier_emitter.py` 真实 MovJ/MovL 语法）、`src/ieragent/robot/`（DH 正运动学 `kinematics.py` + `models.py` + `validator.py`）、`src/ieragent/simulator/`（`base.py` 抽象接口 + `mock.py` 估算仿真 + `pose.py` Pose 转换 + `robodk/adapter.py` 骨架，标注 `BLOCKED BY ENVIRONMENT`） |

- **测试：55 个 pytest 全部通过**（Phase 1 的 32 个 + Phase 2 新增 23 个）。
- 真实数据：`examples/robot/er60-2000/robot.json`（官方规格）+ `robot_kinematics.MOCK.json`（DH 占位）；`output/scene.json` 已替换为 ER60-2000-PL 真实布局（`REAL_CAD` 机器人/控制柜 GLB + `REAL_LAYOUT` 设备）。
- 运行入口同前：`python3 -m ieragent.scene_builder.cli`；后端 `uvicorn ieragent.api.app:app`；前端 `cd src/ieragent/web && npm run dev`。

### 2.2 Schema 与功能状态

- **Schema 共 13 个**：原有 9 个 + 第 2 轮新增 `process-task / ieragent-request / ieragent-result` + 第 3 轮已存在 `robot-kinematics.schema.json`（标准 DH + flange + tcp）。
- 已实现功能：场景构建/校验、坐标变换、DH 正运动学（真实参数待替换）、程序 IR 生成、iER 文本 emitter（MovJ/MovL 语法已确认，其余待手册）、Mock 仿真估算、Pose 转换（待实测核对）。
- 未实现：真实 RoboDK 仿真、程序后处理器（完整 iER 语法）、RAG、传送带/通讯/附加轴、码垛 PALLET 规划。

### 2.3 文档工作状态（三轮）

**第 1 轮**：整体方案 + 部门清单 + 示例 + PPT；`AIPALLET → IERAgent` 重命名。

**第 2 轮**：`docs/13/14/15`（IERAgent 功能设计 / 数据契约 / ER60-2000 案例）+ 3 Schema + 3 示例；修订既有文档。

**第 3 轮（本轮）**：反向整理参数，新增：

- `docs/IERAgent-data-interface.md` —— **参数需求总表**（10 域 60+ 参数：来源/责任/状态/MVP/示例）+ 来源视图 + 状态系统 + 关系图 + 一致性检查。
- `docs/IERAgent-parameter-gap-list.md` —— 缺口清单（P0~P3）。
- `docs/IERAgent-data-template.json` —— 12 分区数据模板。
- `docs/templates/modeling-team-input-template.json`、`docs/templates/robot-software-team-input-template.json`。
- `docs/examples/ieragent-pick-place-example.json` —— 完整 Demo（**已通过 `ieragent-request.schema.json` 校验，0 errors**）。

团队侧已存在的 Phase 2 文档（本轮仅引用，未改写）：`docs/phase2-data-gaps.md`、`docs/phase2-implementation.md`、`docs/phase2-robot-data-extracted.md`。

### 2.4 已确认 vs 待确认

**已确认（官方手册 iEBM08101 表3.1 / 指令手册 iEPM01V30402-01）**：
- ER60-2000-PL 为 4 轴（J1~J4，不是 6 轴）；负载 60kg、臂展 2000mm、重复定位 ±0.03mm、机器人质量 500kg、J4 转动惯量 6.5 kg·m²。
- J1~J4 限位（±180 / -35~90 / -10~110 / ±360）与最大速度（170/148/185/285 °/s）。
- 搬运姿态（J1 0° / J2 -33° / J3 65° / J4 0°）、工作包络 R2010mm。
- iER 欧拉角 = 内旋 ZYX（与 IERAgent 一致）；Speed/Zone/TOOL/FRAME/PAYLOAD/PALLET 数据类型；MovJ/MovL 语法 `p [v] [b] [c] [payload] [hand] [singular_pass] [DO] [r]`；程序结构 project→module→function。

**仍待确认/缺失（见 `docs/IERAgent-parameter-gap-list.md`）**：DH 连杆 a/α/d 与关节零位、真实 TCP、控制器具体型号/软件版本、I/O 地址、工具结构、设备朝向（orientation）、模型元数据+部件→关节映射、STL 标准格式、程序头/模块声明/注释语法、RoboDK 环境。

---

## 3. 文件清单（三轮累计）

### 3.1 第 1 轮生成
`docs/IERAgent-项目整体方案与数据对接规范.md`、`docs/IERAgent-部门数据对接清单.md`、`docs/IERAgent-项目介绍与数据对接.pptx`、`docs/data-contract-examples/*`（10 示例 + README）、`scripts/make_ppt.py`。

### 3.2 第 2 轮生成
`docs/13-ieragent-agent-design.md`、`docs/14-ieragent-data-contract.md`、`docs/15-ieragent-er60-case.md`；`schemas/process-task / ieragent-request / ieragent-result .schema.json`；`docs/data-contract-examples/{process-task,ieragent-request,ieragent-result}.example.json`。

### 3.3 第 3 轮（本轮）生成
`docs/IERAgent-data-interface.md`、`docs/IERAgent-parameter-gap-list.md`、`docs/IERAgent-data-template.json`、`docs/templates/modeling-team-input-template.json`、`docs/templates/robot-software-team-input-template.json`、`docs/examples/ieragent-pick-place-example.json`；并修订 `schemas/ieragent-request.schema.json`（`kinematics.params` 允许 null）、`docs/14`（加配套指针）。

### 3.4 第 4 轮（技术汇报 PPT，已被第 5 轮产品 PPT 替代为主要汇报载体）
`docs/reports/IERAgent阶段性技术汇报.pptx`（10 页）+ 说明 + `scripts/make_ieragent_ppt.py`（旧版，保留）。

### 3.5 第 5 轮（产品介绍 PPT，当前主要汇报载体）
`docs/reports/IERAgent产品介绍.pptx`（14 页，产品叙事；用户改名自「…与整体能力蓝图」）+ `docs/reports/IERAgent产品介绍与整体能力蓝图.md` + `scripts/make_ieragent_product_ppt.py` + `scripts/make_ieragent_visuals.py`（自绘俯视图/侧视概念图）。**第 6 轮补充**：修复第 10/14 页越界、加入用户提供的 `docs/reports/效果图.png`（数字仿真效果图）于第 10 页、丰富各页内容。**注意：产品 PPT 不使用建模组 PPT 图片。**

### 3.6 团队侧既有（本轮未改）
`src/ieragent/{program,robot,simulator}/**`、`schemas/robot-kinematics.schema.json`、`examples/robot/er60-2000/**`、`docs/phase2-*.md`、`src/ieragent/web/public/assets/**`（GLB 模型）。

---

## 4. 已确认的关键决策

1. 不虚构接口/字段/参数；**尤其不编造 ER60-2000 参数与 iER 指令语法**；缺失项用 `null` + `missing_params[]` + `MOCK` 标注。
2. 项目名称 **IERAgent**；目标机型 **ER60-2000-PL（4 轴）**。
3. **工艺 Agent 与 IERAgent 均由机器人软件组实现**，数据契约解耦：工艺 Agent 产出 `process-task`（做什么），IERAgent 产出 `ieragent-result`（怎么做成程序）。
4. **程序生成 / 仿真验证 / 真实运行三段分离**；IERAgent 不直接控制机器人。
5. 程序分两层：机器人无关 **IR**（`program.schema.json`）→ **iER emitter**（`ier_emitter.py`，真实语法已确认部分、其余 `syntax_status=mock_template`）。
6. 坐标/单位/旋转约定：mm/deg/kg/s；右手系 Z 向上；内旋 ZYX（**与 iER 手册一致，无需 Adapter 转换**）。
7. **参数状态系统**：`CONFIRMED / PROVIDED / MOCK / MISSING / TO_CONFIRM / DERIVED / NOT_REQUIRED_MVP`（不用 `TODO`）。
8. **参数归属**：TCP=现场标定；DH/零位=机器人软件组（图纸/STEP/控制器）；模型/安装位姿/朝向=建模组；I/O=机器人软件组；节拍口径=用户/工艺组；STEP/STL 只提供几何，**不是**运动学/TCP/坐标系/关节限位。
9. 已知 3 处 Schema 漂移（`data_class` 等实际使用但未入 Schema），已记录于 `docs/IERAgent-data-interface.md` §7，待下一轮固化。

---

## 5. 数据对接约定（关键）

- 单位 mm/deg/kg/s；世界坐标右手系 Z 向上；`position` 相对 parent；盒状对象=包围盒中心。
- 旋转 `rotation_euler_zyx_deg=[rx,ry,rz]`（内旋 ZYX）或四元数，二选一。
- `source` 枚举：`mock/measured/cad/manual/assumed/confirmed`。
- 13 个 Schema：`common / warehouse / robot / robot-kinematics / scene-object / task / scene / program / simulation-result / optimization-result / process-task / ieragent-request / ieragent-result`。
- 参数总表与状态：`docs/IERAgent-data-interface.md`（唯一参数清单）；缺口：`docs/IERAgent-parameter-gap-list.md`。

---

## 6. 尚未解决的问题

### 6.1 数据缺口（P0 阻塞真实闭环）
DH a/α/d 与关节零位、真实 TCP、控制器型号/软件版本、I/O 表、工具结构、设备朝向 orientation、模型元数据+部件→关节映射、工件真实位姿（3D 视觉）。

### 6.2 Schema 缺口 / 漂移
- `robot.schema.json` 缺 `robot_mass_kg / installation / tcp.status / tcp.trusted`。
- `scene-object.schema.json` / `scene.schema.json` 缺 `data_class / orientation / working_envelope / cad_to_world / cad_source / device_type / shape`（已在 `output/scene.json` 实际使用）。
- `robot-kinematics.schema.json` 已有；模型文件清单仍无独立 Schema（并入 `ieragent-request.project.models`）。
- 手册/指令/通讯结构化知识 Schema 无（Phase 5 RAG）。

### 6.3 需要用户决策
1. 是否固化 §6.2 的 Schema 漂移（把 `data_class` 等提升为正式字段）。
2. 目标控制器具体型号/程序语言版本；仿真器选型（RoboDK 授权/模型库）。
3. 是否初始化 Git 版本管理（当前**无 Git**）。

---

## 7. 新对话的下一步任务

1. 核对 `docs/IERAgent-data-interface.md`（参数总表）↔ `docs/IERAgent-parameter-gap-list.md` ↔ 三个模板 ↔ Demo 示例 ↔ 13 个 Schema 的一致性。
2. 待用户提供 DH/TCP/控制器/IO/模型元数据后，把 `MISSING/MOCK` 参数更新为 `PROVIDED/CONFIRMED`（同步改总表与缺口清单）。
3. 按 `docs/IERAgent-data-interface.md` §7 修订 Schema 漂移（C-1/C-2）。
4. **不**修改业务代码、**不**开展真实 RoboDK 接入、**不**编造 ER60-2000 参数与 iER 语法。
5. 每补一个参数，回到总表与缺口清单更新，不重建数据体系。

---

## 8. 工作规则

1. 修改前先读取目标文档；关键结论必须有项目文件依据。
2. **当前无 Git**，修改前保留原版本。
3. 每轮结束更新本交接说明（尤其 §4 已确认决策、§6 尚未解决）。
4. 不确定内容列 `待确认`，不自行补全、不虚构。

---

## 9. 关键文件路径索引

| 内容 | 路径 |
| --- | --- |
| 交接说明（本文件） | `docs/IERAgent-文档工作交接说明.md` |
| **参数需求总表** | `docs/IERAgent-data-interface.md` |
| **参数缺口清单** | `docs/IERAgent-parameter-gap-list.md` |
| **数据模板** | `docs/IERAgent-data-template.json` |
| 建模组交付模板 | `docs/templates/modeling-team-input-template.json` |
| 机器人软件组交付模板 | `docs/templates/robot-software-team-input-template.json` |
| 完整 Demo 示例 | `docs/examples/ieragent-pick-place-example.json` |
| 产品介绍 PPT（第 5/6 轮，主载体） | `docs/reports/IERAgent产品介绍.pptx`（蓝图：`IERAgent产品介绍与整体能力蓝图.md`；脚本：`scripts/make_ieragent_product_ppt.py`、`make_ieragent_visuals.py`；含用户提供的数字仿真效果图 `docs/reports/效果图.png`） |
| 阶段汇报 PPT（第 4 轮，旧版） | `docs/reports/IERAgent阶段性技术汇报.pptx`（说明：`IERAgent阶段性技术汇报说明.md`；脚本：`scripts/make_ieragent_ppt.py`） |
| IERAgent 功能设计 | `docs/13-ieragent-agent-design.md` |
| IERAgent 数据契约 | `docs/14-ieragent-data-contract.md` |
| ER60-2000 案例 | `docs/15-ieragent-er60-case.md` |
| Phase 2 实施记录 | `docs/phase2-implementation.md` |
| 真实机器人资料提取 | `docs/phase2-robot-data-extracted.md` |
| Phase 2 数据缺口 | `docs/phase2-data-gaps.md` |
| 全部 Schema | `schemas/*.json`（13 个） |
| 真实 ER60-2000 数据 | `examples/robot/er60-2000/` |
| 程序 IR / iER emitter | `src/ieragent/program/` |
| 运动学 | `src/ieragent/robot/` |
| 仿真抽象 | `src/ieragent/simulator/` |
| 待确认问题 | `docs/12-assumptions-and-open-questions.md` |

---

## 10. 新对话启动提示（可直接复制）

```text
请先阅读 docs/IERAgent-文档工作交接说明.md（唯一入口，不要扫描整个项目）。
读完交接说明后，按第 7、9 节路径，只读取与本轮数据契约审阅相关的文件：
docs/IERAgent-data-interface.md、
docs/IERAgent-parameter-gap-list.md、
docs/IERAgent-data-template.json、
docs/templates/（两个交付模板）、
docs/examples/ieragent-pick-place-example.json、
以及按需查阅 docs/phase2-*.md、schemas/*.json、examples/robot/er60-2000/。

不要重新开展全项目调研，不要修改业务代码，不要接入真实 RoboDK。
不要编造 ER60-2000 参数与 iER 指令语法；缺失参数一律用 null + missing_params 登记。

请先简要汇报：
1) 当前文档/数据契约完成状态；
2) 发现的一致性问题或待处理事项；
3) 交接说明第 6 节“尚未解决的问题”。
然后等待我指定具体任务；若未指定，按第 7 节执行。
```
