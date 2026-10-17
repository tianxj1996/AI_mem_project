# 15 · ER60-2000 案例：传送带 A → 传送带 B 搬运

> 版本：v0.1
> 目标：用 ER60-2000 的固定场景案例，串联「建模组 → 工艺 Agent → IERAgent → 仿真模块」的完整数据传递与程序生成逻辑。
> 真实性声明：**型号 ER60-2000、厂商 Estun、手册编号、模型格式（STEP/STL）由用户确认**；本案例中其余所有数值（负载/臂展/关节/TCP/点位/节拍/指令语法）均为**示例占位（source=mock）**，用于展示结构，**不是**真实 ER60-2000 参数，**不是**可执行 iER 程序。

---

## 1. 场景与 MVP 约束（用户已确认）

| 项 | 值 | 状态 |
| --- | --- | --- |
| 机器人 | ER60-2000（Estun iER 系列），固定安装 | 型号已确认，参数待手册 |
| 工艺流程 | 传送带 A 抓取工件 → 搬运 → 传送带 B 放置 | 已确认 |
| 工具/TCP | 固定工具 + 固定 TCP | 工具结构待提供，TCP 待标定 |
| 抓取/放置姿态 | 固定姿态（示例用 `[180,0,0]` 占位） | 待工艺确认 |
| 安装位置 | 固定 | 待建模组提供 |
| 视觉识别 | 不使用 | 已确认 |
| 现场自动标定 | 不做 | 已确认 |
| 验证目标 | 从任务数据到程序结构的生成能力 | 已确认 |

---

## 2. 三维模型能/不能提供什么（务必区分）

### 2.1 模型用途

| 用途 | STEP/STP | STL | 说明 |
| --- | --- | --- | --- |
| 三维场景构建 | ✅ | ✅ | 几何展示 |
| 设备空间位置表达 | ✅（需配合安装位姿） | ⚠（无坐标系语义） | 位置由 `scene` 数据给出，不在模型内 |
| 碰撞检测 | ✅（精确几何） | ✅（网格近似） | 依赖仿真器解析 |
| 工具/工件/设备空间关系分析 | ✅ | ⚠ | 需统一单位/原点 |
| 仿真展示 | ✅ | ✅ | — |

### 2.2 三类信息（关键）

| 类别 | 能否直接从模型获得 | 说明 |
| --- | --- | --- |
| 几何外形、外形尺寸 | ✅ 可（需解析） | STEP 可精确；STL 仅三角网格、无单位语义 |
| 设备/机器人安装位姿、各设备相对位置 | ❌ 不可 | 必须由建模组在 `scene` 数据中提供 |
| 关节轴关系、关节零位、基座/法兰/TCP 坐标系、运动学参数 | ❌ 不可 | 必须由机器人软件组依据手册 + 现场标定提供 |

> **仅凭 STEP/STL 几何不足以支撑运动学与碰撞仿真**。缺失：单位/原点/轴向声明（建模组）、关节关系与零位（手册）、基座/法兰/TCP（手册 + 标定）、DH/运动学参数（手册）。

---

## 3. 案例数据流

```text
建模组：模型 + scene（安装位姿/坐标系）
机器人软件组：RobotCapability（能力参数，待手册）+ I/O 表 + iER 知识库
工艺 Agent：process_task（步骤/点位/姿态/约束）
        │
        ▼
项目集成方汇总为 ieragent-request
        │
        ▼
IERAgent：程序生成 + 检查
        │
        ▼
ieragent-result（程序结构模板 + 参数 + 校验 + 待确认）
        │
        ▼
仿真模块（接口待定义）→ simulation-result → IERAgent 修改程序
        │
        ▼
人工审核（TCP/语法/I-O/点位确认）→ 部署
```

---

## 4. 逐项回答（案例十问）

1. **场景需要哪些输入**：机器人能力（型号/控制器/关节/负载/臂展/TCP/工具/I-O）、场景（传送带 A/B 位置、机器人安装位姿、工件尺寸）、工艺任务（步骤/点位/姿态/约束）。
2. **哪些参数可预设**：工艺流程、工具/TCP 引用方式、抓取/放置姿态、默认速度/zone（MVP 固定）。
3. **哪些由建模组提供**：传送带 A/B 位置与尺寸、机器人安装位姿、STEP/STL 模型 + 单位/原点/轴向/版本、世界原点。
4. **哪些由机器人软件组提供**：能力参数（依据官方手册）、控制器型号/版本、iER 知识库、I/O 表、工具结构；TCP 真实值需现场标定。
5. **工艺 Agent 输出什么**：`process_task`（`st_home / st_pick / st_place`，含依赖、点位、姿态、I/O 动作、节拍约束）。
6. **IERAgent 如何接收**：`ieragent-request`（`project + robot + process_task`，scene 可选）。
7. **IERAgent 生成什么程序**：iER 程序结构模板——`Main` 调 `Home/Pick/Move/Place`，目标点变量（`home/pick_approach/pick/pick_depart/place_approach/place/place_depart`），运动 + I/O 指令（**MOCK 占位语法**）。
8. **程序依赖哪些配置**：工具号、TCP 号、工件坐标系号、I/O 信号→地址映射、默认运动参数。
9. **如何程序检查**：静态检查（指令存在、参数类型/范围、引用存在、输入完整）→ 标记需仿真项（碰撞/可达/节拍）→ 标记需人工项（TCP/语法/I-O/点位）。
10. **如何与仿真配合**：按 `simulation_interface` 送仿真，接收 `simulation-result`（碰撞/不可达/节拍），IERAgent 生成修改建议（改速度/zone/中间点/接近退离），程序版本 +1 并重新校验。

---

## 5. 程序结构模板（MOCK 占位语法，待 iER 手册替换）

> 以下为**结构模板**，指令名沿用 `examples/mock/mock_robot_instruction.json` 的 MOCK 语法，**每个指令的语法与参数都必须等《iER系列指令系统使用手册》（iEPM01V30402-01）确认后替换**。禁止直接下发。

```text
' ===== ER60_CONV_A_B（结构模板，语法待确认） =====
' 工具：{{tool_gripper_01}}  TCP：{{tcp_01}}  工件坐标系：{{world}}

Main:
  CALL Home
  CALL Pick
  CALL Move
  CALL Place
  ' 循环与节拍逻辑：{{待工艺/手册确认}}

Home:
  MOVJ P#home, VJ={{30}}%, Z={{50}}       ' 回安全点（关节角待标定）

Pick:
  MOVJ P#pick_approach, VJ={{30}}%, Z={{50}}
  MOVL P#pick, V={{200}} mm/s, Z={{20}}
  SET_DO {{DO_GRIPPER_CLOSE}}, ON
  WAIT_DI {{DI_GRIPPER_CLOSED}}, ON, TIMEOUT={{2.0}}s
  MOVL P#pick_depart, V={{200}} mm/s, Z={{20}}

Move:
  MOVJ P#place_approach, VJ={{50}}%, Z={{50}}

Place:
  MOVL P#place, V={{200}} mm/s, Z={{20}}
  SET_DO {{DO_GRIPPER_OPEN}}, ON
  MOVL P#place_depart, V={{200}} mm/s, Z={{20}}
```

`{{...}}` 为**占位符**：速度/zone 为示例默认值（范围待手册）；I/O 信号待 I/O 表；点位见示例 `targets[]`（`source=mock`）。

---

## 6. 配套示例数据

| 文件 | 内容 |
| --- | --- |
| `docs/data-contract-examples/process-task.example.json` | 工艺 Agent 输出（三步任务） |
| `docs/data-contract-examples/ieragent-request.example.json` | IERAgent 输入（项目 + 能力占位 + 任务） |
| `docs/data-contract-examples/ieragent-result.example.json` | IERAgent 输出（程序模板 + 校验 + 待确认） |

三份示例均已通过对应 Schema 校验（`schemas/process-task / ieragent-request / ieragent-result`）。

---

## 7. 本案例暴露的缺口（需先补）

| 缺口 | 提供方 | 影响 |
| --- | --- | --- |
| ER60-2000 技术参数（负载/臂展/轴数/关节） | 机器人软件组（官方手册） | 能力校验、参数约束 |
| 控制器型号/版本 | 机器人软件组 | 后处理/指令集版本 |
| 运动学参数（DH/MDH） | 机器人软件组 | 法兰/TCP 位姿、逆解 |
| iER 指令语法与参数范围 | 机器人软件组（iEPM01V30402-01） | 程序可执行性 |
| 真实 TCP | 现场标定 | 点位正确性 |
| I/O 表 | 机器人软件组 | 抓/放动作 |
| STEP/STL 模型 + 元数据 | 建模组 | 仿真/碰撞 |
| 传送带 A/B 真实位置/尺寸 | 建模组 | 点位/可达 |
| 仿真模块接口 | 项目组 | 仿真反馈闭环 |
