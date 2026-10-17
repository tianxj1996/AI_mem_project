# IERAgent 数据对接规范（参数需求总表）

> 版本：v0.1（基于 Phase 2 实际开发状态反向整理）
> 目的：把 IERAgent 开发过程中**已经使用 / 已经定义 / 隐含依赖 / 尚缺失**的全部数据参数沉淀为一份可增长的数据契约。
> 依据：以当前代码（`src/ieragent/**`）、Schema（`schemas/*.json`）、真实数据（`examples/robot/er60-2000/`、`output/scene.json`）、真实手册提取（`docs/phase2-robot-data-extracted.md`）为准。
> 本文档是 `docs/14-ieragent-data-contract.md`（字段定义/Schema 关系）之上的**参数清单与责任视图**；两者配套使用。

---

## 1. 参数状态标识（统一）

| 状态 | 含义 |
| --- | --- |
| `CONFIRMED` | 已从手册/代码/实际资料确认 |
| `PROVIDED` | 已由建模组/用户/其他模块提供（数值已到位） |
| `MOCK` | 当前使用示例/占位数据，禁止用于真实工程 |
| `MISSING` | 代码/流程需要，但尚未提供 |
| `TO_CONFIRM` | 已存在但含义/单位/来源/取值待确认 |
| `DERIVED` | 由 Agent/确定性程序根据其他参数计算得到 |
| `NOT_REQUIRED_MVP` | 当前 MVP 不需要，后续阶段再说 |

> 不使用含糊的 `TODO` 代替状态。每个缺口登记到 `docs/IERAgent-parameter-gap-list.md`。

---

## 2. 统一约定（先于一切字段）

- 单位：长度 **mm**、角度 **deg**、质量 **kg**、时间 **s**、线速度 mm/s、关节速度 deg/s、转动惯量 kg·m²。
- 世界坐标系：右手系，Z 向上，`convention="right_handed_z_up"`。
- 旋转：`rotation_euler_zyx_deg=[rx,ry,rz]`（内旋 ZYX，`R=Rz·Ry·Rx`）或 `rotation_quaternion=[x,y,z,w]`，二选一。**iER 手册欧拉角（a绕z/b绕y'/c绕x''）与本约定一致**（`docs/phase2-robot-data-extracted.md` §3），无需转换。
- `position=[x,y,z]` 相对其 `parent`/`frame_ref`；盒状对象=包围盒中心，点位对象=该点坐标。
- `source` 枚举：`mock/measured/cad/manual/assumed/confirmed`。
- **命名唯一化**：统一使用 `position/rotation`（不使用 `pose/robotPose` 等别名）；机器人安装位姿统一为 `robot.base_frame`；TCP 统一为 `tcp` 对象 + `tool.ref` 引用。

---

## 3. 参数需求总表（按域）

> 列说明：ID / JSON 字段 / 中文 / 类型 / 单位 / 坐标系 / MVP / 提供方(来源) / 生产者 / 消费者 / 获取方式 / 状态 / 示例。

### 3.1 机器人基础信息（robot）

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R-01 | `model` | 机器人型号 | string | — | — | ✅ | 用户 | 用户 | 全局 | 人工输入 | CONFIRMED | `ER60-2000-PL` |
| R-02 | `manufacturer` | 厂商 | string | — | — | ✅ | 用户 | 用户 | 全局 | 人工输入 | CONFIRMED | `Estun` |
| R-03 | `robot_type` | 机型类别 | string | — | — | ✅ | 手册 | 机器人软件组 | IERAgent | 手册 | CONFIRMED | `articulated_4_axis_palletizing` |
| R-04 | `controller.name` | 控制器型号 | string | — | — | ✅ | 手册 | 机器人软件组 | IERAgent/后处理 | 手册 | TO_CONFIRM | `ERC3 系列（具体型号待确认）` |
| R-05 | `controller.software_version` | 控制器软件版本 | string | — | — | ✅ | 手册/控制器 | 机器人软件组 | IERAgent | 人工/导出 | MISSING | — |
| R-06 | `axis_count` | 轴数 | integer | — | — | ✅ | 手册 | 机器人软件组 | FK/程序 | 手册 | CONFIRMED | `4`（J1~J4） |
| R-07 | `payload_kg` | 额定负载 | number | kg | — | ✅ | 手册 | 机器人软件组 | 能力校验 | 手册 | CONFIRMED | `60.0` |
| R-08 | `reach_mm` | 最大臂展 | number | mm | — | ✅ | 手册 | 机器人软件组 | 可达校验 | 手册 | CONFIRMED | `2000.0` |
| R-09 | `repeatability_mm` | 重复定位精度 | number | mm | — | ✅ | 手册 | 机器人软件组 | 精度说明 | 手册 | CONFIRMED | `0.03` |
| R-10 | `robot_mass_kg` | 机器人质量 | number | kg | — | ⬜ | 手册 | 机器人软件组 | 安装基础 | 手册 | CONFIRMED | `500.0`（**Schema 未定义，见 §7**） |
| R-11 | `axes[]` | 关节表（限位/速度/加速度） | array | deg / deg/s | 关节 | ✅ | 手册 | 机器人软件组 | 限位/速度校验 | 手册 | 部分 CONFIRMED | 见 `examples/robot/er60-2000/robot.json` |
| R-12 | `axes[].max_acceleration_deg_s2` | 关节加速度上限 | number | deg/s² | 关节 | ⬜ | 手册 | 机器人软件组 | 加速度参数 | 手册 | MISSING | — |
| R-13 | `base_frame` | 机器人安装位姿(World→Base) | object | mm/deg | world | ✅ | 建模组+手册 | 建模组 | 场景/FK | 配置 | 位置 PROVIDED，姿态 MISSING | `position [4400,3300,0]` |
| R-14 | `orientation` | 设备朝向 | string | — | world | ⬜ | 建模组 | 建模组 | 场景 | 配置 | MISSING（scene.json 标 `UNRESOLVED`） | — |
| R-15 | `knowledge_refs[]` | 手册/资料引用 | array | — | — | ✅ | 手册 | 机器人软件组 | RAG/知识模块 | 配置 | PROVIDED | 见 robot.json |
| R-16 | `supported_features` | 可用功能（传送带/通讯/附加轴） | array | — | — | ⬜ | 手册 | 机器人软件组 | 扩展模块 | 手册 | TO_CONFIRM | — |

### 3.2 运动学（robot-kinematics）

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| K-01 | `convention` | DH 约定 | enum | — | — | ✅ | 设计 | 机器人软件组 | FK | 配置 | CONFIRMED | `standard_dh` |
| K-02 | `links[].a_mm` | 连杆长度 a | number | mm | 关节 | ✅ | 手册图纸/STEP | 机器人软件组 | FK | 图纸提取 | MISSING（MOCK 占位） | — |
| K-03 | `links[].alpha_deg` | 连杆扭角 α | number | deg | 关节 | ✅ | 图纸/STEP | 机器人软件组 | FK | 图纸提取 | MISSING（MOCK 占位） | — |
| K-04 | `links[].d_mm` | 连杆偏距 d | number | mm | 关节 | ✅ | 图纸/STEP | 机器人软件组 | FK | 图纸提取 | MISSING（MOCK 占位） | — |
| K-05 | `links[].theta_offset_deg` | 关节零位偏置 | number | deg | 关节 | ✅ | 手册/控制器 | 机器人软件组 | FK 零位 | 手册/导出 | MISSING | — |
| K-06 | `links[].joint_type` | 关节类型 | enum | — | 关节 | ✅ | 手册 | 机器人软件组 | FK | 手册 | CONFIRMED | `revolute`×4 |
| K-07 | `links[].limit_min/max_deg` | 关节限位 | number | deg | 关节 | ✅ | 手册 | 机器人软件组 | 限位校验 | 手册 | CONFIRMED | J1±180/J2 -35~90/J3 -10~110/J4 ±360 |
| K-08 | `flange` | 法兰坐标系(尺寸/接口) | object | mm/deg | J4 | ✅ | 图纸/手册 | 机器人软件组 | TCP/工具链 | 图纸 | TO_CONFIRM | 法兰接口 4-M6/8H7（图纸，未全部提取） |
| K-09 | 关节零位定义 | 各轴零位姿态 | — | deg | 关节 | ✅ | 手册 | 机器人软件组 | FK | 手册 | MISSING | 搬运姿态 J1 0°/J2 -33°/J3 65°/J4 0°（已确认） |

### 3.3 工具 / TCP

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-01 | `tool.ref` | 工具引用 | string | — | — | ✅ | 机器人软件组 | 机器人软件组 | 程序/场景 | 配置 | MISSING（占位 `gripper_01`） | — |
| T-02 | `tool.kind` | 工具类型(吸盘/夹爪) | string | — | — | ✅ | 机器人软件组 | 机器人软件组 | 程序 | 配置 | MISSING | — |
| T-03 | `tcp.position` | TCP 偏移 | [x,y,z] | mm | flange | ✅ | 现场标定 | 现场标定 | 程序点位 | 标定 | MISSING（`[0,0,0]` 占位） | — |
| T-04 | `tcp.rotation` | TCP 姿态 | 欧拉/四元数 | deg | flange | ✅ | 现场标定 | 现场标定 | 程序点位 | 标定 | MISSING | — |
| T-05 | `tcp.tool_mass_kg` | 工具质量 | number | kg | — | ⬜ | 现场/机器人软件组 | 现场标定 | 动力学 | 标定 | MISSING | — |
| T-06 | `tcp.tool_cog` | 工具重心 | [x,y,z] | mm | flange | ⬜ | 现场/机器人软件组 | 现场标定 | 动力学 | 标定 | MISSING | — |
| T-07 | `tcp.status / trusted` | TCP 可信状态 | enum/bool | — | — | ✅ | 系统 | 系统 | 校验/UI | 计算 | CONFIRMED(unresolved) | `status:"unresolved", trusted:false` |
| T-08 | `properties.gripper` | 夹具几何(body/finger/opening) | object | mm | tool | ⬜ | 机器人软件组 | 机器人软件组 | Viewer | 配置 | MOCK | body 300×180×100 |
| T-09 | TOOL 变量(`id/x/y/z/a/b/c/dyn`) | iER 工具变量 | object | mm/deg | flange | ✅ | 手册 | 机器人软件组 | 程序 TOOL | 手册+标定 | 结构 CONFIRMED，数值 MISSING | 见手册 iEPM01V30401-01 §126 |

### 3.4 场景与模型（建模组）

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S-01 | `world_frame` | 世界坐标系 | object | — | world | ✅ | 设计 | 建模组 | 全局 | 配置 | CONFIRMED | `right_handed_z_up` |
| S-02 | 设备安装位置 `position` | 各设备位姿 | [x,y,z] | mm | world | ✅ | 建模组 | 建模组 | 场景/FK/仿真 | 配置 | PROVIDED（REAL_LAYOUT） | 见 output/scene.json |
| S-03 | 设备朝向 `orientation` | 各设备朝向 | string/欧拉 | deg | world | ✅ | 建模组 | 建模组 | 场景 | 配置 | MISSING（`UNRESOLVED`） | — |
| S-04 | `dimensions` | 设备/工件尺寸 | [x,y,z] | mm | world | ✅ | 建模组 | 建模组 | 场景/碰撞 | 模型+配置 | PROVIDED（REAL_LAYOUT） | — |
| S-05 | `model` | 模型引用(STEP/STL/GLB) | string | — | — | ✅ | 建模组 | 建模组 | Viewer/仿真 | 模型 | 部分：机器人/控制柜 GLB 已转；其余 box 占位 | `/assets/robot/er60-2000-pl/robot.glb` |
| S-06 | `data_class` | 数据类别 | enum | — | — | ⬜ | 系统 | 建模组/系统 | Viewer | 配置 | 使用中（**Schema 未定义，见 §7**） | `REAL_CAD/REAL_LAYOUT/MOCK/UNRESOLVED` |
| S-07 | `cad_to_world.scale` | CAD→世界缩放 | [x,y,z] | — | — | ✅ | 建模组 | 建模组 | Viewer | 配置 | PROVIDED | `[1000,1000,1000]` |
| S-08 | `cad_to_world.z_offset_mm` | CAD→世界 Z 偏移 | number | mm | world | ✅ | 建模组 | 建模组 | Viewer | 配置 | PROVIDED | `372.0` |
| S-09 | `working_envelope` | 工作空间包络 | object | mm | world | ✅ | 手册/模型 | 建模组 | 可达性 | 手册 | PROVIDED | `R2010/H1730/base550` |
| S-10 | 模型元数据(单位/原点/轴向/版本) | 模型交付声明 | object | — | — | ✅ | 建模组 | 建模组 | 装配正确性 | 人工 | MISSING | 见建模组模板 |
| S-11 | 部件→关节映射 | 装配体部件对应 J1~J4 | object | — | — | ✅ | 建模组 | 建模组 | Viewer 关节联动/仿真 | 人工 | MISSING | — |
| S-12 | 碰撞几何 | 简化碰撞模型 | — | — | — | ⬜ | 建模组 | 建模组 | 仿真碰撞 | 模型 | MISSING（MVP 用 box 示意） | — |
| S-13 | 安全区域(围栏/光栅/门) | 安全边界 | array | mm | world | ✅ | 建模组 | 建模组 | 安全校验 | 配置 | PROVIDED（REAL_LAYOUT 示意） | — |
| S-14 | STL 网格格式 | STL 文件格式 | — | — | — | ⬜ | 建模组 | 建模组 | 转换 | 模型 | TO_CONFIRM（**19 个 STL 非标准格式**） | 需重导出标准 STL |

### 3.5 工件（建模组 + 视觉）

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| W-01 | `workpiece.id` | 工件标识 | string | — | — | ✅ | 建模组/工艺 | 建模组 | 场景/工艺 | 配置 | PROVIDED | `workpiece_01` |
| W-02 | `workpiece.model` | 工件模型 | string | — | — | ⬜ | 建模组 | 建模组 | Viewer | 模型 | MISSING | — |
| W-03 | `dimensions` | 工件尺寸 | [x,y,z] | mm | world | ✅ | 建模组 | 建模组 | 抓取/间距 | 测量 | MOCK | `400×300×250` |
| W-04 | 工件位姿 `position/rotation` | 工件当前位姿 | [x,y,z]+欧拉 | mm/deg | world | ✅ | 3D 视觉 | 视觉/工艺Agent | 工艺规划 | 视觉识别 | MISSING（示例占位） | `[4400,2200,775]` |
| W-05 | `mass_kg` | 工件质量 | number | kg | — | ✅ | 工艺/用户 | 工艺组 | 负载校验 | 测量 | MISSING | — |
| W-06 | `grasp_surface` | 抓取面 | enum | — | — | ✅ | 工艺 | 工艺Agent | 工艺 | 配置 | TO_CONFIRM | `top` |
| W-07 | 工件坐标系 `frame` | 工件坐标系 | object | mm/deg | world | ⬜ | 视觉/建模组 | 工艺Agent | 程序 FRAME | 计算 | MISSING | — |

### 3.6 工艺任务（工艺 Agent → IERAgent）

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P-01 | `project_id/name` | 项目编号/名称 | string | — | — | ✅ | 用户 | 用户 | 全局 | 人工 | PROVIDED | `PRJ-ER60-001` |
| P-02 | `steps[].step_id/name/type` | 工艺步骤 | — | — | — | ✅ | 工艺Agent | 工艺Agent | IERAgent | 计算 | DERIVED | `pick/place` |
| P-03 | `steps[].depends_on` | 步骤依赖 | array | — | — | ✅ | 工艺Agent | 工艺Agent | IERAgent | 计算 | DERIVED | `["st_home"]` |
| P-04 | `steps[].position/rotation` | 抓/放点 | [x,y,z]+欧拉 | mm/deg | world/frame | ✅ | 工艺Agent+建模组 | 工艺Agent | 程序 targets | 计算 | DERIVED（当前 MOCK 占位） | — |
| P-05 | `approach_direction` | 接近方向 | enum | — | — | ✅ | 工艺Agent | 工艺Agent | IERAgent | 配置 | TO_CONFIRM | `top` |
| P-06 | `approach_dist_mm/depart_dist_mm` | 接近/退离距离 | number | mm | — | ✅ | 工艺Agent | 工艺Agent | 程序 targets | 配置 | PROVIDED（默认 100） | `100` |
| P-07 | 码垛模式(PALLET 数据类型) | 垛体参数 | object | mm | world | ⬜(本项目为码垛) | 工艺Agent | 工艺Agent | IERAgent 码垛模块 | 计算 | TO_CONFIRM（iER 原生支持） | `xNum/yNum/zNum/xdistOfPart/...` |
| P-08 | `constraints.cycle_time` | 节拍约束 | number | s | — | ✅ | 工艺/用户 | 工艺组 | 仿真/优化 | 人工 | TO_CONFIRM | — |

### 3.7 运动参数（Motion）

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| M-01 | `joint_speed_pct`(Speed.per) | 关节速度% | number | %(1~100) | — | ✅ | 手册 | 机器人软件组/工艺 | 程序 MovJ | 配置 | CONFIRMED（范围）/默认 MOCK | `50` |
| M-02 | `linear_speed_mm_s`(Speed.tcp) | TCP 线速度 | number | mm/s | — | ✅ | 手册 | 机器人软件组/工艺 | 程序 MovL | 配置 | TO_CONFIRM（单位待手册最终确认） | `400` |
| M-03 | `accel_pct` | 加速度% | number | % | — | ⬜ | 手册 | 机器人软件组 | 程序 | 手册 | MISSING | — |
| M-04 | `zone_mm`(Zone.dis) | 过渡区 | number | mm | — | ✅ | 手册 | 机器人软件组 | 程序 c 参数 | 配置 | CONFIRMED（C100 默认） | `20` |
| M-05 | `b`(FINE/RELATIVE/ABSOLUTE/DEFAULT) | 过渡类型 | enum | — | — | ✅ | 手册 | IERAgent | 程序 | 生成 | CONFIRMED | `RELATIVE` |
| M-06 | `o`(GOVRON/GOVROFF) | 全局倍率影响 | enum | — | — | ⬜ | 手册 | IERAgent | MovL | 手册 | TO_CONFIRM | — |
| M-07 | `payload/hand/DO/r` | Mov 指令扩展参数 | — | — | — | ⬜ | 手册 | IERAgent | 程序 | 手册 | TO_CONFIRM | — |
| M-08 | `singular_pass`(OPEN/CLOSE) | 奇异点穿越 | enum | — | — | ⬜ | 手册 | IERAgent | 程序 | 手册 | NOT_REQUIRED_MVP（仅 6 关节机） | — |
| M-09 | Speed.ori / Speed.exj_l/r | 旋转/外部轴速度 | — | — | — | ⬜ | 手册 | 机器人软件组 | 扩展 | 手册 | NOT_REQUIRED_MVP | — |

### 3.8 I/O

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-01 | `io.digital_outputs[]` | 数字输出(信号+地址) | array | — | — | ✅ | 机器人软件组 | 机器人软件组 | 程序 SetDO | I/O 表 | MISSING | `DO_GRIPPER_CLOSE`(地址待定) |
| I-02 | `io.digital_inputs[]` | 数字输入 | array | — | — | ✅ | 机器人软件组 | 机器人软件组 | 程序 WaitIO | I/O 表 | MISSING | `DI_GRIPPER_CLOSED`(地址待定) |
| I-03 | `io_map` | 信号→地址映射 | object | — | — | ✅ | 机器人软件组 | 机器人软件组 | 程序配置 | I/O 表 | MISSING | `DO[1]/DO[2]/DI[1]`(占位) |
| I-04 | 夹爪控制信号 | 抓/放/反馈 | — | — | — | ✅ | 机器人软件组 | 机器人软件组 | 程序 | I/O 表 | MISSING | — |
| I-05 | 传送带/挡停/视觉触发信号 | 外设信号 | — | — | — | ⬜ | 机器人软件组 | 机器人软件组 | 程序 | I/O 表 | MISSING | — |

### 3.9 仿真（Simulation）

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SIM-01 | `scene_ref` | 场景引用 | string | — | — | ✅ | 系统 | IERAgent/集成 | 仿真 | 计算 | DERIVED | — |
| SIM-02 | `program_ref/program_version` | 程序引用 | string/int | — | — | ✅ | 系统 | IERAgent | 仿真 | 计算 | DERIVED | — |
| SIM-03 | `collision` | 碰撞结果 | bool | — | — | ✅ | 仿真 | 仿真模块 | IERAgent/优化 | 仿真 | DERIVED（当前 mock=False） | — |
| SIM-04 | `reachable` | 可达性 | bool | — | — | ✅ | 仿真 | 仿真模块 | IERAgent | 仿真 | DERIVED（mock=True） | — |
| SIM-05 | `cycle_time_s` | 节拍 | number | s | — | ✅ | 仿真 | 仿真模块 | IERAgent/优化 | 仿真 | DERIVED（`cycle_time_source=mock_estimate`） | — |
| SIM-06 | `joint_limit_violation/safety_violation` | 限位/安全违规 | bool | — | — | ✅ | 仿真 | 仿真模块 | IERAgent | 仿真 | DERIVED | — |
| SIM-07 | `trajectory` | 关节/TCP 轨迹 | array | — | — | ⬜ | 仿真 | 仿真模块 | Viewer/优化 | 仿真 | MISSING（未实现） | — |
| SIM-08 | 仿真器配置(RoboDK 授权/模型库) | 仿真环境 | — | — | — | ⬜ | 项目组 | 项目组 | 仿真模块 | 安装 | MISSING（`BLOCKED BY ENVIRONMENT`） | — |

### 3.10 程序生成配置（Program）

| ID | 字段 | 中文 | 类型 | 单位 | 坐标系 | MVP | 来源 | 生产者 | 消费者 | 获取 | 状态 | 示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PRG-01 | `program_name` | 程序名 | string | — | — | ✅ | IERAgent | IERAgent | 程序 | 生成 | DERIVED | `ER60_CONV_A_B` |
| PRG-02 | 程序结构(project→module→function) | 程序组织 | — | — | — | ✅ | 手册 | 机器人软件组 | IERAgent | 手册 | CONFIRMED | 见 phase2 §6 |
| PRG-03 | `tool_ref/frame_ref` | 工具/工件坐标系编号 | string | — | — | ✅ | 机器人软件组 | 机器人软件组 | 程序 | 配置 | TO_CONFIRM（编号方式） | — |
| PRG-04 | TOOL/FRAME 变量 | iER 工具/坐标系变量 | object | mm/deg | flange/world | ✅ | 手册 | 机器人软件组 | 程序 | 手册+标定 | 结构 CONFIRMED，数值 MISSING | — |
| PRG-05 | 变量作用域(全局/工程/程序) | 作用域 | — | — | — | ✅ | 手册 | 机器人软件组 | IERAgent | 手册 | CONFIRMED | — |
| PRG-06 | 程序头/模块声明/注释语法 | 程序语法细节 | — | — | — | ✅ | 手册 | 机器人软件组 | IERAgent emitter | 手册 | TO_CONFIRM（ier_emitter 已标注） | — |
| PRG-07 | `syntax_status` | 语法状态 | enum | — | — | ✅ | 系统 | IERAgent | 输出 | 计算 | DERIVED | `mock_template` |

---

## 4. 按「来源」分类视图

### 4.1 建模组需要提供（重点）

三维场景与空间关系：S-01~S-14、W-01~W-04、R-13/R-14（安装位姿与朝向）。

**为什么 IERAgent 需要**：把机器人、传送带、工件放进同一世界坐标，程序目标点、可达性、碰撞都依赖真实位姿。

**STEP/STL 模型本身能/不能提供**：

| 信息 | 模型提供 | 建模组额外提供 |
| --- | --- | --- |
| 几何外形/尺寸 | ✅（STEP 精确；STL 网格） | 单位/原点/轴向声明 |
| 设备安装位置/朝向 | ❌ | ✅ `position` + `orientation` |
| 部件→关节映射（J1~J4） | ❌ | ✅ 映射表 |
| 碰撞几何/简化包络 | ⚠（可从中提取） | ✅ 简化碰撞模型 |
| 运动学参数/关节零位/TCP | ❌ | ❌（见机器人软件组/手册） |

### 4.2 用户（我）后续需要自行提供（User/Project Configuration）

项目名称、机器人型号（已确认 ER60-2000-PL）、节拍验收口径、真实工件参数、现场安装确认。注意：**TCP、I/O、DH、控制器版本不默认由你提供**——见归属表。

### 4.3 机器人软件组需要提供

- **实现**：工艺 Agent、IERAgent 各模块、FK 计算、iER emitter、程序检查。
- **提供配置**：控制器型号/版本、DH 参数（从图纸/STEP 提取）、关节零位、工具结构、I/O 表、iER 指令知识库（手册结构化）、程序模板、传送带/附加轴/通讯参数（手册）。

### 4.4 Agent 可自动计算/推导（DERIVED）

| 输出 | 计算输入 | 计算方式 | MVP | 阶段 |
| --- | --- | --- | --- | --- |
| 抓取接近/退离点 | 抓取点 + `approach_dist_mm` | 确定性程序（program.builder） | ✅ | Phase 2 已实现 |
| 程序 IR（Home→Pick→Place→Home） | 工艺步骤 + 点位 + 运动参数 | `build_pick_place_program` | ✅ | 已实现 |
| iER 程序文本 | IR + 指令知识 | `emit_ier_program` | ✅（语法 mock_template） | 已实现 |
| TCP 世界位姿 | FK(关节角) + TCP 偏移 | `tcp_pose` | ✅（真实参数缺失） | 框架已实现 |
| 工作空间包络 | 手册包络图 | 配置（`working_envelope`） | ✅ | 已提供 |
| 节拍估算 | 程序 + 运动参数 | `MockSimulator`（非真实） | ✅（估算） | 已实现 |
| 真实碰撞/可达/节拍 | 场景+程序+模型 | RoboDK | ⬜ | BLOCKED BY ENVIRONMENT |
| 码垛垛体点位 | PALLET 参数 + 托盘坐标系 | 确定性程序（规划） | ⬜ | 后续 |

---

## 5. 参数来源关系图

```text
                    ┌────────────────┐
                    │     建模组       │
                    └───────┬────────┘
                            │ 场景/模型/位姿/工件尺寸 (S-*/W-*)
                            ▼
┌──────────────────┐   ┌─────────────────────┐   ┌──────────────────┐
│  机器人软件组      │   │  用户（项目配置）      │   │  现场标定          │
│ DH/控制器/I-O/    │   │ 型号/项目/节拍口径     │   │ 真实 TCP          │
│ 指令知识/工具结构  │   │ (R-01/02,P-01,P-08)  │   │ (T-03/04)        │
└────────┬─────────┘   └──────────┬──────────┘   └────────┬─────────┘
         │                        │                       │
         └────────────┬───────────┘───────────────────────┘
                      ▼
              ┌───────────────┐        ┌───────────────┐
              │   工艺 Agent    │──task──►│    IERAgent    │
              │ (做什么)        │        │ (怎么做成程序)   │
              └───────────────┘        └───────┬───────┘
                                               │ robot_program + targets + tool/frame/io
                                               ▼
                                       ┌───────────────┐
                                       │    仿真模块     │
                                       └───────┬───────┘
                                               │ collision/reachable/cycle_time/...
                                               ▼
                                           IERAgent（修改程序）
```

**数据/格式/生产/消费小结**：

| 数据 | 生产者 | 消费方 | 格式 |
| --- | --- | --- | --- |
| 场景/模型/位姿 | 建模组 | 工艺 Agent、IERAgent、仿真 | JSON（scene + models 清单） |
| 机器人能力 + 知识 | 机器人软件组 | IERAgent | JSON（robot / robot-kinematics）+ 手册结构化 |
| 项目配置 | 用户 | 全局 | 配置 |
| 工艺任务 | 工艺 Agent | IERAgent | `process-task.schema.json` |
| IERAgent 输出 | IERAgent | 仿真、人工审核 | `ieragent-result.schema.json` |
| 仿真反馈 | 仿真模块 | IERAgent | `simulation-result.schema.json` |

---

## 6. 参数重复 / 归属错误检查结论（§16）

1. **命名已统一**：项目统一使用 `position/rotation`，无 `robotPose/robot_pose` 并存；安装位姿统一 `base_frame`；TCP 统一 `tcp` + `tool.ref`。
2. **单位统一**：全项目 mm/deg；`cad_to_world.scale=[1000,1000,1000]` 说明 STEP 为 m 制、转换后统一 mm，已在 scene.json 声明。
3. **坐标系统一**：`position` 一律相对 `parent`；TCP/TOOL 相对 flange；FRAME 相对 world；`working_envelope`/包络相对 world。
4. **责任归属已明确**：TCP=现场标定；DH/关节零位=机器人软件组（从图纸/STEP/控制器）；模型/安装位姿=建模组；I/O=机器人软件组；节拍口径=用户/工艺组。
5. **模型数据 ≠ 机器人配置**：STEP/STL 只提供几何；DH/TCP/关节限位/坐标系/零位必须手册+标定（已在 `docs/15` §2、`docs/phase2-robot-data-extracted.md` 固化）。

---

## 7. 文档 / 代码 / Schema / 示例一致性检查（§I）

**发现 3 处不一致，以当前代码真实需求为准记录如下（待后续修订 Schema）：**

| # | 不一致 | 现状 | 建议 |
| --- | --- | --- | --- |
| C-1 | `data_class / orientation / working_envelope / cad_to_world / cad_source / device_type / shape` 已在实际 `output/scene.json` 使用，但 `scene-object.schema.json` 与 `scene.schema.json` 均未定义 | 靠 `SceneObjectBase.additionalProperties=true` 放行 | 将 `data_class`、`orientation` 等提升为正式字段（或新增 `scene-metadata` 定义） |
| C-2 | `robot_mass_kg`、`tcp.status/trusted`、`robot_type="articulated_4_axis_palletizing"` 已用于 `examples/robot/er60-2000/robot.json`，但 `robot.schema.json` 未定义 `robot_mass_kg`（`tcp` 因 `additionalProperties:true` 放行） | 依赖 `additionalProperties:true` | 在 `robot.schema.json` 补 `robot_mass_kg`、`tcp.status/trusted`、`installation`（安装形式） |
| C-3 | iER 真实指令语法（MovJ/MovL v/b/c/payload/hand/singular_pass/DO/r）已确认并写入 `ier_emitter.py`，但 `program.schema.json` 的 IR `op` 枚举仍为机器人无关集合（move_j/move_l/...） | IR 与 iER 语法分层 | 保持 IR 机器人无关；iER 语法作为 emitter 的映射层，`syntax_status` 区分 mock_template/manual_confirmed |

> 这些不一致**不阻塞当前开发**（数据靠 `additionalProperties` 放行、IR 与语法分层合理），但需在下一轮修订 Schema 时固化，避免字段漂移。

---

## 8. 相关文档

- 字段定义/Schema 关系：`docs/14-ieragent-data-contract.md`
- 缺口清单：`docs/IERAgent-parameter-gap-list.md`
- 数据模板：`docs/IERAgent-data-template.json`
- 建模组交付模板：`docs/templates/modeling-team-input-template.json`
- 机器人软件组交付模板：`docs/templates/robot-software-team-input-template.json`
- 完整示例：`docs/examples/ieragent-pick-place-example.json`
