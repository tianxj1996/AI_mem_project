# Phase 2 真实机器人资料提取结果（phase2-robot-data-extracted.md）

> 版本：v0.2（本体使用说明书到位后更新）
> 来源：`Robot/` 目录下的 iER 系列手册（PDF，已实际解析文字）与模型文件。
> 原则：只记录手册/文件中**实际确认**的内容，并标注页码；未提供的数值一律 `UNRESOLVED`。

## 0. 重要更正与官方规格（iEBM08101 码垛系列本体使用说明书 表3.1，第 44 页）

**更正：ER60-2000-PL 是 4 轴码垛机器人（J1~J4），不是 6 轴。**（此前“6 轴 A1~A6”出自《iER 系列操作手册》的通用描述，不适用于码垛机型。）

| 项 | ER60-2000-PL（官方值） |
| --- | --- |
| 机器人类型 | 多关节型机器人 |
| 控制轴数 | **4 轴（J1, J2, J3, J4）** |
| 安装形式 | 地面 |
| 动作范围 J1 | ±180° |
| 动作范围 J2 | -35° ~ +90° |
| 动作范围 J3 | -10° ~ +110° |
| 动作范围 J4 | ±360° |
| 最大速度 J1/J2/J3/J4 | 170°/s · 148°/s · 185°/s · 285°/s |
| 可搬运重量（手腕部） | 60 kg |
| J4 允许负载转动惯量 | 6.5 kg·m² |
| 驱动方式 | AC 伺服电机 |
| 重复定位精度 | ±0.03 mm |
| 最大臂展 | 2000 mm |
| 机器人质量 | 500 kg |
| 安装条件 | 0~45℃ · 20~80%RH · 海拔≤1000m · 振动≤4.9m/s² |
| 搬运姿态 | J1 0° · J2 -33° · J3 +65° · J4 0°（第 1 章） |

**仍 UNRESOLVED**：DH 连杆长度(a/d)/alpha（在外形尺寸图/动作范围图 图3.5、底座安装尺寸 图1.25、法兰接口 图4.1 等图纸中，为图片无法直接提取文本，需人工读取或从 STEP 提取）；真实 TCP（现场标定）；控制器具体型号；I/O 地址。

运动空间包络图（`044797A ...运动空间包络图.pdf`，可提取文本）：P 点运动范围 **R2010mm**（≈臂展 2000mm + 端部偏移），俯视 ±180°；另含末端法兰安装接口（4-M6 通、8H7 定位销、I/O 插座 WS28-J24TQ1）、底座安装接口（215±0.02 定位尺寸、4-Φ17.5 安装孔）等尺寸。

## 0. 提供的真实资料清单

| 文件 | 类型 | 说明 |
| --- | --- | --- |
| `Robot/iER系列操作手册 iEPM01V30401-01.pdf` | 操作手册（460 页） | 坐标系/机器人设置/变量/指令概览 |
| `Robot/iER系列指令系统使用手册 iEPM01V30402-01.pdf` | 指令手册（198 页） | 完整指令语法 |
| `Robot/iER系列传送带功能使用手册 iEPM01V30403-01.pdf` | 传送带手册 | 后续阶段 |
| `Robot/iER系列通讯功能使用手册 iEPM01V30404-01.pdf` | 通讯手册 | 后续阶段 |
| `Robot/iER系列附加轴功能使用手册 iEPM01V30405-01.pdf` | 附加轴手册 | 后续阶段 |
| `Robot/iER60-2000-PL Model(STP)/*.STEP` | STEP AP214（SolidWorks 2018 导出） | 整机装配几何 |
| `Robot/iER60-2000-PL Model(STL)/*.STL`（19 个） | STL（**非标准格式，待确认**） | 各部件网格 |
| `Robot/iER60-2000-PL Model/*.SLDPRT / *.SLDASM` | SolidWorks 原生零件/装配 | 结构参考 |

## 1. 已确认的机器人本体结构（操作手册 表2-2，第 39 页）

iER 机器人为 **6 轴**，轴名 A1~A6：

| 轴 | 名称 | 动作 |
| --- | --- | --- |
| A1 | 本体 | 左右旋转 |
| A2 | 大臂 | 前后旋转 |
| A3 | 小臂 | 上下旋转 |
| A4 | 手腕 | 左右旋转 |
| A5 | 手腕 | 上下旋转 |
| A6 | 法兰 | 左右回旋 |

## 2. 已确认的坐标系定义（操作手册 第 38~40 页）

| 坐标系 | 定义 | 用途 |
| --- | --- | --- |
| 关节坐标系 | A1~A6 各轴独立运动 | 单轴驱动 |
| 世界坐标系 | 固定空间基准，末端沿 X/Y/Z 平移旋转 | 空间位姿 |
| 工具坐标系 | 腕部法兰所持工具有效方向为 Z，原点在工具尖端点（TCP） | 工具位姿 |

- 机器人安装类型（第 52 页）：**悬挂（正装）/ 地装 / 壁装**；壁装可设“绕 Y 旋转”安装角。

## 3. 已确认的位姿/欧拉角约定（**与 IERAgent 一致**）

手册中 TOOL/FRAME 变量的欧拉角定义（第 126~127 页）：

```text
a = 绕 z 轴旋转
b = 绕 y' 轴旋转
c = 绕 x'' 轴旋转
```

即 **内旋 ZYX**（z → y' → x''），与 IERAgent 的 `rotation_euler_zyx_deg = [rx, ry, rz]` 一致，
映射关系：`rx = c, ry = b, rz = a`。**Phase 2 欧拉角约定与 iER 手册一致，无需在 Adapter 层转换。**

## 4. 已确认的核心数据类型（操作手册 第 121~131 页）

| 类型 | 关键字段 | 说明 |
| --- | --- | --- |
| `Speed`（第121页） | `per`(关节速度% 1~100)、`tcp`(TCP线速度)、`ori`(旋转速度)、`exj_l`/`exj_r`(外部轴) | 运动速度 |
| `Zone`（第121页） | `per`(转弯%)、`dis`(转弯区 mm)、`vConst`(恒速过渡) | 过渡参数；系统预置 `C100` |
| `TOOL`（第126~127页） | `id`、`x/y/z`(mm)、`a/b/c`(deg)、`dyn` | 工具末端相对**法兰盘**的位移旋转 |
| `FRAME`（第126页） | `id`、`x/y/z`(mm)、`a/b/c`(deg) | 用户/动/外部TCP/变位机坐标系，相对世界(基) |
| `PAYLOAD`（第127页） | `id`、`dyn`(LoadDyn 质量信息) | 工件负载 |
| `PALLET`（第130页） | `xNum/yNum/zNum`、`xdistOfPart/ydistOfPart/zdistOfPart`、`refSysName`、`palletDir`、`palletOrder`、`firstPartPos`、`palletEntryPos`、`pre/postplaceOptions` | **码垛垛体信息（原生支持码垛）** |
| `PLACEOPTIONS`（第131页） | `isUse`、`sideOffset`(水平偏移)、`heightOffset`(高度偏移) | 码垛前置/后置点 |
| `APOS`（第113页） | 关节位置 | 目标点（关节） |
| `CPOS`（第118页） | 坐标位置 | 目标点（笛卡尔） |

## 5. 已确认的运动指令语法（指令手册 第 52~56 页）

```text
MovJ p [v] [b] [c] [payload] [hand] [singular_pass] [DO] [r]
MovL p [v] [b] [c] [payload] [o] [hand] [singular_pass] [DO] [r]
```

- `p`：目标位置（`APOS`/`CPOS`）
- `v`：`Speed` 变量（MovJ 用 `per`，MovL 用 `tcp`/`ori`）；默认 `V4000`
- `b`：过渡类型 `FINE / RELATIVE / ABSOLUTE / DEFAULT`
- `c`：过渡值 `Zone`；默认 `C100`
- `o`（仅 MovL）：`GOVRON / GOVROFF`（是否受全局速度倍率影响）
- `singular_pass`：`OPEN / CLOSE`（仅通用六关节机器人）
- `DO`：运动完成后触发 IO（`Set DO/AO/SimGO/SimDO/SimAO`）
- `hand`：仅 SCARA 机型

指令清单（部分）：`MovJ/MovL/MovC/MovCircle/MovJRel/MovLRel/MovJSearch/MovLSearch/MovJOffset/MovLOffset/MovJArch/MovLArch/MovH`、控制（`IF/WHILE/FOR/SWITCH/GOTO/...`）、等待（`Wait/WaitFinish/WaitCondition`）、IO（`PulseOut/WaitIO/WaitIO8421`）、设置（`SetPayload/SetJointDyn/SetCartDyn/SetBlendParam/SetColliEnable/CalcTool/Stop/...`）。

## 6. 已确认的程序结构

- 程序组织：**工程（project）→ 模块（module）→ 函数（function）**（指令手册 1.4，第 26~27 页）。
- 变量作用域：**全局 / 工程 / 程序** 三大作用域（操作手册第 121 页）。

## 7. 仍为 UNRESOLVED（需《iER60-2000 本体使用手册》或控制器导出）

| 参数 | 状态 |
| --- | --- |
| 额定负载 / 臂展 / 重复定位精度 | UNRESOLVED（通用手册无 ER60 数值） |
| 关节限位（A1~A6，deg） | UNRESOLVED |
| 关节速度/加速度上限 | UNRESOLVED |
| 运动学参数（本体“结构参数”/DH） | UNRESOLVED（存于控制器，未印刷） |
| 真实 TCP（TOOL 数值） | UNRESOLVED（需现场标定） |
| 控制器型号/软件版本 | UNRESOLVED |
| I/O 信号→地址映射 | UNRESOLVED |

> 注：`ER60-2000` 型号名提示 60kg 负载 / 2000mm 量级臂展，但**手册未提供数值**，不据此填写。

## 8. 模型文件状态

- STEP：有效 STEP AP214（SolidWorks 2018，2025-09-15 导出），含 18 万+ `CARTESIAN_POINT`，几何可解析（含 ±500000 基准/哨兵点，需过滤）。
- STL（19 个部件）：**非标准二进制格式**（既非 84 字节头标准 STL，直接按 50 字节三角形解析出的坐标不合理），**待确认**——建议建模组用 SolidWorks 重新导出标准 ASCII/binary STL，或提供各部件与关节的对应关系表。
- SLDPRT/SLDASM：SolidWorks 原生格式，仅作结构参考（不可直接用于 Web 渲染）。

## 9. 结论

- **可落地**：6 轴 A1~A6 结构、坐标系、欧拉角约定（与 IERAgent 一致）、Speed/Zone/TOOL/FRAME/PAYLOAD/PALLET 数据类型、MovJ/MovL 等真实指令语法、程序结构——可直接用于 Phase 2 的 Robot Spec 与程序生成（替换 mock 语法）。
- **仍被阻塞**：DH/关节限位/负载/TCP 数值（需本体使用手册或控制器导出）、STL 格式（需建模组确认或重导出）。
