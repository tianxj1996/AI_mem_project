# IERAgent 部门数据对接清单

> 本文档可直接发给建模组、机器人软件组、工艺组。
> 所有字段、枚举、Schema 名称均以 `schemas/` 下的 JSON Schema 与 `docs/` 设计文档为准。

## 阅读说明

- **必需程度**：`MVP 必需`（最小闭环必需）/ `后续阶段` / `可选` / `暂不需要`。
- **当前状态**：`已实现`（有 Schema + 代码 + 示例）/ `Schema 已定义，功能未实现` / `规划中` / `待扩展（无 Schema）`。
- **数据来源**：`cad / measured / manual / confirmed / mock / assumed`（与 Schema 的 `source` 枚举一致）。
- 所有长度单位 **mm**、角度 **deg**、质量 **kg**、时间 **s**；世界坐标 **右手系 Z 向上**。
- 若某项标注 `待扩展（无 Schema）`，表示**当前 IERAgent 尚无对应数据结构**，需要先与项目组确认再补充，不能当作现行规范。
- 表中 `properties.*` 类字段（如 `properties.direction / pallet_frame / mass_kg / grasp_surface / tcp_ref`）是**约定字段**，承载在 Schema 的 `properties` 自由扩展对象中，**不是 Schema 强制字段**；正式 Schema 字段以 `schemas/` 为准。

---

## 一、建模组需提供的数据

| 编号 | 数据项 | 必需程度 | 格式 | 关键字段 / Schema | 单位与坐标 | 为什么需要 | 缺失影响 | 来源 | 当前状态 | 验收 | 待确认 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| M-01 | 厂房尺寸与原点 | MVP 必需 | JSON | `warehouse.schema.json`：`id/type/parent/position/rotation/dimensions/source` | mm；`position`=包围盒中心，Z 向上 | 确定世界坐标系与工作边界 | 无法建立世界坐标系，场景无法装配 | measured/cad | 已实现（Schema+mock+校验） | Schema 校验通过 + 单位明确 | 世界原点取地面一角还是厂房中心 |
| M-02 | 厂房平面图/立体图（布局资料） | 后续阶段 | PDF/PNG/DXF | 无 Schema（图片→结构化由 Phase 6 处理） | 需人工标定比例尺 | 辅助确认设备布局 | 仅缺图纸不影响 MVP，但影响真实场景重建 | cad/图纸 | 规划中 | 人工确认尺寸 | 图纸比例尺与坐标系 |
| M-03 | 机器人安装位置/基座坐标系 | MVP 必需 | JSON | `robot.schema.json`：`base_frame{parent,position,rotation}` | mm；基座中心 | 确定机器人相对世界的位置 | 机器人无法在场景中定位 | measured | 已实现 | 基座位姿与现场一致 | 安装姿态是否含旋转 |
| M-04 | 机器人 3D 模型 | 后续阶段 | STEP/STL/GLB | 无 Schema（`model` 字段引用资产） | 单位/原点/轴向必须随文件声明 | 仿真与碰撞检查需要真实几何 | MVP 用 MOCK 占位，不影响 Phase 1 | cad | 规划中 | 模型可导入 RoboDK 且单位一致 | 格式与版本、原点定义 |
| M-05 | 传送带模型/位置/尺寸/方向 | MVP 必需 | JSON | `scene-object.schema.json`（type=conveyor） | mm；`position`=包围盒中心，`properties.direction` | 确定取料点与输送方向 | 无法确定来料位置 | measured/cad | 已实现 | 顶面高度、方向明确 | 输送面高度与运行方向 |
| M-06 | 托盘模型/位置/尺寸/方向 | MVP 必需 | JSON | `scene-object.schema.json`（type=pallet）；`properties.pallet_frame` | mm | 确定码垛货位与 pattern 原点 | 无法规划放置位置 | measured/cad | 已实现 | pallet_frame 原点明确 | 货位原点取角点还是中心 |
| M-07 | 工件/纸箱尺寸与初始位置 | MVP 必需 | JSON | `scene-object.schema.json`（type=product）；`properties.mass_kg` | mm、kg | 确定抓取点与码垛间距 | 无法规划码垛与抓取 | measured | 已实现 | 尺寸/质量/初始位姿明确 | 抓取面与允许姿态 |
| M-08 | 夹具/抓手模型与安装 | MVP 必需 | JSON | `scene-object.schema.json`（type=gripper） | mm；`parent=robot_flange` | 确定工具与 TCP 关系 | TCP/抓取无法定义 | cad/measured | 已实现（但世界位姿未解析） | 夹具结构 + 安装偏移 | 夹具真实结构参数 |
| M-09 | 安全区/禁入区 | MVP 必需（示意） | JSON | `scene-object.schema.json`（type=safety_zone） | mm | 空间约束与安全检查（后续） | 无法做安全约束 | cad/assumed | 已实现（示意） | 区域边界明确 | 真实安全围栏几何 |
| M-10 | 固定障碍物/立柱 | 后续阶段 | JSON | `scene-object.schema.json`（type=obstacle） | mm | 碰撞检测与路径规划 | Phase 1 不涉及，后续仿真需要 | cad | 规划中 | 几何与位置明确 | 哪些障碍物参与碰撞检查 |
| M-11 | 模型元数据（单位/原点/轴向/版本/责任人） | 后续阶段（随模型交付） | JSON/文档 | **无 Schema（建议扩展，见 models_manifest.example.json）** | 随模型声明 | 保证模型可被正确装配 | 模型“看起来对”但实际错位/单位错误 | cad/manual | 待扩展 | 元数据齐全并人工确认 | 建议新增“模型清单”Schema |

> 特别强调：**只有 CAD/三维模型文件通常不足以用于自动化场景计算**，必须同时提供单位、原点、局部坐标系、安装位姿、轴向约定和版本。图片/平面图推断出的尺寸与坐标属于 `assumed`，不得当作精确工程数据（`measured/cad/confirmed`）。

---

## 二、机器人软件组需提供的数据

| 编号 | 数据项 | 必需程度 | 格式 | 关键字段 / Schema | 单位与坐标 | 为什么需要 | 缺失影响 | 来源 | 当前状态 | 验收 | 待确认 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R-01 | 机器人型号/版本 | MVP 必需 | JSON | `robot.schema.json`：`manufacturer/model/robot_type` | — | 识别机型、匹配后处理器 | 无法生成正确程序 | manual | 已实现（mock 占位） | 与真实机型一致 | 真实型号 |
| R-02 | 控制器型号及软件版本 | 后续阶段 | JSON | `robot.schema.json`：`controller{name,post_processor}` | — | 匹配控制器指令/后处理器 | 程序可能语法不兼容 | manual | Schema 已定义 | 版本明确 | 控制器版本 |
| R-03 | 关节数量与轴定义 | MVP 必需 | JSON | `robot.schema.json`：`axes[]`（index/name/type） | — | 轴数与轴序 | 无法生成运动指令 | manual | 已实现 | 轴数与顺序正确 | 轴命名约定 |
| R-04 | 关节限位 | MVP 必需 | JSON | `axes[].limit_min_deg/limit_max_deg` | deg | 可达性与限位校验 | 程序可能超限 | manual | 已实现 | 限位值准确 | — |
| R-05 | 运动学参数（DH/连杆等） | 后续阶段 | JSON | **无 Schema（建议扩展 robot.schema.json）** | mm/deg | 法兰/TCP 位姿求解、逆解 | 无法求解 TCP 世界位姿与逆解 | manual | 待扩展 | 运动学可复现法兰位姿 | 参数化方式（DH/MDH/urdf） |
| R-06 | 负载/臂展/重复精度 | MVP 必需 | JSON | `payload_kg/reach_mm/repeatability_mm` | kg、mm | 能力约束与可达判断 | 无法做能力校验 | manual | 已实现 | 数值准确 | — |
| R-07 | TCP 定义（工具中心点） | MVP 必需 | JSON | `robot.schema.json`：`tcp{id,parent,position,rotation,tool_mass_kg,tool_cog}` | mm | 抓取/放置位姿基准 | 程序点位全部失效 | 现场标定 | 已实现（但未可信，需标定） | 现场标定并确认 | 真实 TCP 数值 |
| R-08 | 指令语言与程序语法 | 后续阶段 | 文档/JSON | 无 Schema（Phase 5 RAG；参考 mock_robot_instruction.json） | — | 生成控制器程序 | 无法生成最终程序 | manual | 规划中 | 指令/语法齐全 | 目标程序语言 |
| R-09 | 运动指令与参数 | 后续阶段 | 文档/JSON | `program.schema.json`（IR 指令集 op 枚举） | mm/s、%、deg | 程序 IR → 控制器程序映射 | 无法后处理 | manual | Schema 已定义（IR），后处理未实现 | 指令参数格式明确 | 指令集版本 |
| R-10 | I/O 接口与信号定义 | 后续阶段 | JSON | `robot.schema.json`：`io{digital_outputs,digital_inputs}` | 地址/默认值 | 抓取/放料/传送带控制 | 无法生成 I/O 动作 | manual | 已实现（mock） | 信号与地址一致 | 真实 I/O 表 |
| R-11 | 通信协议（附加轴/传送带） | 后续阶段 | 文档 | 无 Schema（Phase 5） | — | 外部轴/传送带控制 | 无法做外部轴/传送带联动 | manual | 规划中 | 协议明确 | 是否用外部轴 |
| R-12 | 后处理器/程序转换规则 | 后续阶段 | 文档/程序 | `controller.post_processor` | — | IR → 控制器语言 | 无法导出最终程序 | manual | 待定义 | 转换规则可验证 | 后处理器来源 |

> 请区分四类数据：① 供 Agent 阅读检索的手册；② 供程序计算的结构化参数（Schema）；③ 供仿真软件使用的机器人模型；④ 供程序生成的控制器指令/版本约束。它们分别由 RAG、Program Agent、Simulator Adapter、Post Processor 使用。

---

## 三、工艺组需提供的数据

| 编号 | 数据项 | 必需程度 | 格式 | 关键字段 / Schema | 单位与坐标 | 为什么需要 | 缺失影响 | 来源 | 当前状态 | 验收 | 待确认 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P-01 | 码垛工艺流程（来料→抓取→放置） | MVP 必需 | JSON | `task.schema.json`：`pick/place` | mm、deg | 定义取放点位与接近方向 | 无法生成任务 | 工艺文件 | Schema 已定义，规划未实现 | 流程完整 | 接近方向 top/side |
| P-02 | 抓取点/放置点 | MVP 必需 | JSON | `pick.position/rotation`、`place.station` | mm、deg | 规划抓取/放置目标 | 无法生成目标点 | 工艺文件/实测 | Schema 已定义 | 点位准确 | 抓取姿态 |
| P-03 | 箱体尺寸与质量 | MVP 必需 | JSON | `product.dimensions`、`properties.mass_kg` | mm、kg | 码垛间距与负载 | 无法计算 pattern | 实测 | 已实现 | 与实物一致 | — |
| P-04 | 托盘尺寸 | MVP 必需 | JSON | `pallet.dimensions` | mm | 每层数量与边界 | 无法规划层结构 | 实测 | 已实现 | 与实物一致 | — |
| P-05 | 码垛模式/层规则 | MVP 必需 | JSON | `task.pattern{type,rows,columns,layers,row_pitch_mm,column_pitch_mm,layer_height_mm,...}` | mm | 生成放置序列 | 无法生成码垛顺序 | 工艺文件 | Schema 已定义（Phase1 仅 grid） | 模式明确 | 交错/混合模式 |
| P-06 | 码垛顺序 | 后续阶段 | JSON | `task.pattern` + 规划输出 | — | 优化作业顺序 | 采用默认顺序 | 工艺文件 | 规划中 | 顺序明确 | 特殊顺序需求 |
| P-07 | 允许摆放方向/抓取姿态 | MVP 必需 | JSON | `pick.rotation`、`properties.grasp_surface` | deg | 抓取/放置姿态 | 姿态错误导致碰撞/失败 | 工艺文件 | Schema 已定义 | 姿态明确 | 是否多姿态 |
| P-08 | 工件间距/边距 | MVP 必需 | JSON | `row_pitch_mm/column_pitch_mm/first_box_offset_mm` | mm | pattern 计算 | 无法计算放置位置 | 工艺文件 | 已实现 | 间距明确 | — |
| P-09 | 目标产能/节拍 | MVP 必需 | JSON | `task.constraints{target_cycle_time_s,max_cycle_time_s}` | s | 优化目标 | 无节拍目标 | 工艺文件 | Schema 已定义 | 目标明确 | 节拍验收口径 |
| P-10 | 其他工艺限制（如防倾倒/承重） | 后续阶段 | JSON | `task.constraints`（可扩展） | — | 约束校验 | 缺少额外约束 | 工艺文件 | 规划中 | 约束明确 | 需要哪些约束 |

---

## 四、IERAgent 向各部门输出

| 输出 | 接收方 | 当前状态 | 说明 |
| --- | --- | --- | --- |
| 场景数据校验报告（`output/scene_report.json`） | 建模组/机器人软件组 | 已实现 | 输入 Schema 校验、引用缺失、重复 ID、source 标记等 |
| 统一场景 `output/scene.json`（世界坐标树） | 建模组/仿真/后续模块 | 已实现 | 含世界矩阵/四元数，供 Viewer 与后续仿真 |
| 三维场景 Viewer | 所有部门 | 已实现 | 只读可视化，非运动学仿真 |
| 缺失参数清单 / 待确认事项 | 各部门 | 已实现（部分） | 报告中的 errors/warnings + 本文档“待确认”列 |
| 坐标系/位姿一致性检查结果 | 建模组 | 已实现（基础） | 引用与父子关系检查；运动学一致性待 Phase 2/3 |
| 码垛任务规划结果（pick/place targets） | 工艺组 | Schema 已定义，规划未实现 | 近期计划 |
| 机器人程序生成结果 | 机器人软件组 | IR Schema 已定义，生成未实现 | Phase 3 |
| 仿真验证结果（碰撞/可达/节拍） | 各部门 | Schema 已定义，仿真未接入 | Phase 2/4 |
| 优化记录与最终报告 | 各部门 | Schema 已定义，优化未实现 | Phase 4 |
| 需人工复核事项清单 | 所有部门 | 已实现（报告 warnings） | 持续 |

---

## 五、MVP 数据边界（建议）

**MVP 必需**：M-01/03/05/06/07/08/09、R-01/03/04/06/07、P-01/02/03/04/05/07/08/09。
**后续阶段**：M-02/04/10/11、R-02/05/08/09/10/11/12、P-06/10。
**暂不需要**：真实 PLC/在线控制、真实视觉识别（见 Phase 0 非目标）。

> M-11 模型元数据在**引入真实模型文件时随模型交付**（非 MVP 阶段），但建议建模组尽早准备，避免返工。

---

## 六、团队职责与数据交接表（工艺 Agent / IERAgent / 建模组 / 仿真模块）

> 面向 iER 系列（目标 ER60-2000）的程序生成链路，机器人软件组负责实现**工艺 Agent**与 **IERAgent** 两个解耦 Agent。详见 `docs/13-ieragent-agent-design.md`、`docs/14-ieragent-data-contract.md`、`docs/15-ieragent-er60-case.md`。

| 数据 | 生产方 | 消费方 | 交付内容 | 交付格式 | 当前是否已有 | 待确认 |
| --- | --- | --- | --- | --- | --- | --- |
| 机器人/设备三维模型 | 建模组 | 仿真模块、场景构建 | STEP/STL + 单位/原点/轴向/版本元数据 | STEP/STL + 清单 | ❌ 未提供 | 模型文件与元数据 |
| 设备安装位置/场景坐标系 | 建模组 | 工艺 Agent、IERAgent、仿真 | `scene`（位姿/坐标系） | JSON（`scene.schema.json`） | 结构有，内容待提供 | 世界原点、安装位姿 |
| 机器人能力参数 | 机器人软件组 | IERAgent、仿真 | `RobotCapability`（负载/臂展/关节/控制器） | JSON（`ieragent-request`） | 型号已确认，参数待手册 | 参数来源手册 |
| iER 知识库（指令/结构/参数） | 机器人软件组 | IERAgent | 手册结构化数据（`knowledge/robot/**`） | 结构化 JSON（待定义 Schema） | ❌ 未提供 | 指令语法/范围 |
| 工艺任务 | 工艺 Agent（机器人软件组） | IERAgent | `process-task` | JSON（`process-task.schema.json`） | 结构有，示例占位 | 真实点位/约束 |
| IERAgent 输出（程序+校验） | IERAgent（机器人软件组） | 仿真模块、人工审核 | `ieragent-result` | JSON（`ieragent-result.schema.json`） | 结构有，示例占位 | 语法确认 |
| 仿真反馈 | 仿真模块 | IERAgent | `simulation-result` | JSON（`simulation-result.schema.json`） | ❌ 接口未实现 | 接口定义 |
