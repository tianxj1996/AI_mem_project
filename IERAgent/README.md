# IERAgent

> AI 机器人码垛数字孪生与自动编程 Agent

**当前本地版本（2026-10-17）**：以 `Robot/建模组DOC/码垛机器人工作站 .STEP`
重新导入并生成 CAD 数字孪生。当前活动场景只使用这份总装的 9 个子装配，保留原始颜色、
内部零件及装配位姿，不读取之前的占位场景或手工摆位数据。模型与坐标均可在网页中追溯到源文件。
坐标为 STEP 原生 XYZ / mm / Z 向上，原始装配标高予以保留；坐标表的车间坐标作为独立参考。

当前是 **CAD 静态孪生**，未连接现场机器人或遥测。页面“结构校验”表示场景数据与导入资源
校验，不等于机器人运动学、碰撞或安全验证。部分源节点未生成网格时，导入清单和报告会明确列出。

IERAgent 面向工业机器人码垛场景，目标是在**与真实仓库坐标、设备位置、机器人参数一致的数字孪生环境**中，由 Agent 自主完成：

```text
真实/标准化数据 → 数字孪生场景 → 码垛任务规划 → 程序生成
→ 机器人仿真 → 仿真结果分析 → 程序/参数调整 → 再次仿真
→ 迭代优化 → 最终机器人程序 + 仿真验证报告
```

## 当前阶段

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| Phase 0 | 项目架构、目录、README、Schema、Mock 数据 | ✅ 完成 |
| **Phase 1** | **Scene Builder + 坐标变换 + Three.js Viewer + 校验** | ✅ 完成 |
| **Phase 2** | **真实 iER ER60-2000 接入（FK/仿真链路）** | 🔶 部分完成（见下） |
| Phase 3 | Program Agent | ⏳ 待开发 |
| Phase 4 | Simulation + Optimization 闭环 | ⏳ 待开发 |
| Phase 5 | RAG（手册知识库） | ⏳ 待开发 |
| Phase 6 | 真实场景输入 + Scene Reconstruction | ⏳ 待开发 |
| Phase 7 | 节拍/路径/速度优化 | ⏳ 待开发 |

## Phase 2 已实现（确定性核心）

> 真实 ER60-2000 数据（DH/关节限位/TCP/模型）与 RoboDK 均未提供/未安装，因此只落地不依赖真实数据的确定性框架，**不伪造参数**。

- **机器人运动学框架**（`src/ieragent/robot/`）：标准 DH 正运动学 `forward_kinematics / tcp_pose`；**ER60-2000-PL 为 4 轴（J1~J4）码垛机器人**，官方规格（负载 60kg / 臂展 2000mm / 重复定位 ±0.03mm / 关节限位与速度）已录入 `examples/robot/er60-2000/robot.json`；DH 连杆长度仍在尺寸图纸中，`UNRESOLVED`。
- **仿真器抽象接口**（`src/ieragent/simulator/`）：`SimulatorAdapter` 基类 + `MockSimulator` + Pose 转换 + `RoboDKAdapter` 骨架（环境无 RoboDK，标 `BLOCKED BY ENVIRONMENT`）。
- **最小程序 IR**（`src/ieragent/program/`）：`Home→Pick→Place→Home`，复用 `program.schema.json`（`syntax_status=mock_template`）。
- **增补 Schema**：`schemas/robot-kinematics.schema.json`（不破坏既有 Schema）。
- 数据缺口：`docs/phase2-data-gaps.md`；实施记录：`docs/phase2-implementation.md`。

**真实资料已到位**：`Robot/` 目录已含 ER60-2000 的 STEP/STL/SLDPRT 模型与 5 本 iER 手册。已从手册确认：6 轴 A1~A6、三类坐标系、欧拉角约定（内旋 ZYX，与 IERAgent 一致）、Speed/Zone/TOOL/FRAME/PAYLOAD/PALLET 数据类型、MovJ/MovL 真实语法、程序结构。详见 `docs/phase2-robot-data-extracted.md`。

**仍阻塞（需补料）**：DH/关节限位/负载/臂展数值（需《ER60-2000 本体使用手册》或控制器导出）、TCP 标定值、STL 网格格式确认（非标准）、RoboDK 授权与模型库。详见 `docs/phase2-data-gaps.md`。

## Phase 1 已实现

- **Scene Builder**（`src/ieragent/scene_builder/`）：读取 `examples/mock/*.json` → Schema 校验 → 组装世界坐标树 → 计算每个对象的世界变换矩阵/四元数 → 输出 `output/scene.json` + `output/scene_report.json`。
- **坐标变换**（`transforms.py`）：内旋 ZYX 欧拉角/四元数 → 4×4 矩阵，父子变换、世界/局部互转、mm↔m、列主序导出（Three.js 直接可用）。
- **Scene Validator**（`validator.py`）：引用缺失、重复 ID、非法坐标/尺寸、父子环、source 标记、mock 未误标为真实数据。
- **Three.js Viewer**（`src/ieragent/web/`，Vue 3 + Vite + TypeScript）：渲染厂房/机器人(MOCK 占位)/传送带/托盘/工件/夹具/安全区 + 世界/局部/TCP 坐标轴，支持旋转/缩放/平移、对象选择与详情查看。
- **REST API**（`src/ieragent/api/`，FastAPI）：`/health`、`/api/scene`、`/api/scene/report`、`/api/scene/objects`。

## 目录结构

```text
IERAgent/
├── docs/                        # 设计文档（12 篇）
├── schemas/                     # JSON Schema（draft 2020-12）
├── examples/mock/               # Mock 数据（source=mock）
├── src/ieragent/
│   ├── scene_builder/           # Phase 1：transforms / validator / builder / cli
│   ├── api/                     # Phase 1：FastAPI 后端
│   ├── web/                     # Phase 1：Vue3 + Vite + Three.js 前端
│   ├── agents/  simulator/  viewer/  rag/  utils/   # 后续阶段
├── tests/                       # pytest 自动化测试
└── output/                      # 运行时产物（scene.json / scene_report.json / ...）
```

## 运行方式

### 从 GitHub 克隆并运行当前孪生

仓库包含当前场景、九个 GLB 子装配、完整源码及依赖清单；运行查看器无需安装 CAD 转换环境。
需要 Python 3.11 或更新版本、Node.js 18 或更新版本以及 npm。首次安装：

```bash
git clone --branch mengxing https://github.com/tianxj1996/AI_mem_project.git
cd AI_mem_project/IERAgent
python3 -m venv .venv
./.venv/bin/python -m pip install -e ".[api,dev]"
npm ci --prefix src/ieragent/web
npm run build --prefix src/ieragent/web
./.venv/bin/python -m uvicorn ieragent.api.local:app --host 127.0.0.1 --port 5173
```

打开 **http://127.0.0.1:5173**。macOS 也可在完成安装和构建后双击 `启动 IERAgent.command`，
注册登录后自动启动的本地服务。

完整总装 STEP 超过 GitHub 普通 Git 单文件限制，仓库以无损、确定性 gzip 压缩包
`Robot/建模组DOC/码垛机器人工作站 .STEP.gz` 保存。原始 STEP 留在本地并由 Git 忽略；
压缩包保留全部源字节。需要查看或重建 CAD 时先执行：

```bash
./.venv/bin/python tools/cad/restore_source.py
```

恢复脚本核对源 STEP 的 SHA256，已有正确文件时直接跳过；发现已有文件或恢复内容与已提交源
不一致时会报错，不会覆盖源文件。默认 CAD 导入命令也会自动执行这一步。

另外三本大体积手册及旧机器人 STEP 以 `source-archives/manifest.json` 与原样分卷保存，
原文件留在本地并由 Git 忽略。需要这些参考资料时执行以下标准库脚本；当前九装配孪生的运行
不依赖恢复这些文件：

```bash
./.venv/bin/python tools/restore_large_files.py
```

可直接复用已提交的九个 GLB 与相对路径清单，重新发布场景：

```bash
./.venv/bin/python tools/build_modeling_doc_twin.py --manifest data/modeling_doc_twin/source_manifest.json
npm run build --prefix src/ieragent/web
```

如需从 STEP 重新网格化，另建 Python 3.11 CAD 环境并安装可选依赖；此步骤会生成新的
`.local/cad-audit/` 临时导入产物：

```bash
python3.11 -m venv .local/cad-venv
./.local/cad-venv/bin/python -m pip install cascadio numpy
./.local/cad-venv/bin/python tools/cad/import_modeling_doc.py
./.venv/bin/python tools/build_modeling_doc_twin.py --manifest .local/cad-audit/manifest.json
npm run build --prefix src/ieragent/web
```

重建后重启运行中的服务。`.venv/`、`.local/`、`node_modules/` 和前端 `dist/` 均为本机安装或
构建产物，不随仓库提交。

### 已部署的 macOS 本地版本

访问 **http://127.0.0.1:5173**。前端构建和 API 由同一个服务提供，仅监听本机。

- 双击项目根目录 `启动 IERAgent.command`：启动后台服务并打开浏览器；登录 macOS 后自动启动。
- 双击 `停止 IERAgent.command`：停止服务并取消登录自动启动；再次启动即可恢复。
- 查看状态：`./.venv/bin/python scripts/local_service.py status`。
- 重启：`./.venv/bin/python scripts/local_service.py restart`。
- 日志：`.local/logs/server.log`；服务配置：`~/Library/LaunchAgents/com.ieragent.local.plist`。

Python 环境位于 `.venv/`，基于 `/opt/anaconda3/bin/python3.14`；项目专用 Node.js 位于
`.local/node-v24.22.0-darwin-arm64/`，安装包已按 Node.js 官方 SHA256 清单核验。
更新前端后，在项目根目录执行：

```bash
PATH="$PWD/.local/node-v24.22.0-darwin-arm64/bin:$PATH" npm ci --prefix src/ieragent/web
PATH="$PWD/.local/node-v24.22.0-darwin-arm64/bin:$PATH" npm run build --prefix src/ieragent/web
./.venv/bin/python scripts/local_service.py restart
```

项目目录或 Anaconda 移动后需要重新配置环境和服务路径。停止脚本会删除此安装的 LaunchAgent 配置。
本地版使用 `output/scene.json` 中的建模组 CAD 工作站（9 个子装配、9 个 GLB 模型）。
**下面的默认 Mock 场景命令仅用于旧研发示例，会替换活动场景；重建当前工作站请用以下流程。**

```bash
# CAD 环境为独立 Python 3.11，已安装 cascadio / numpy；默认从 STEP 重新转换。
./.local/cad-venv/bin/python tools/cad/import_modeling_doc.py
./.venv/bin/python tools/build_modeling_doc_twin.py --manifest .local/cad-audit/manifest.json
PATH="$PWD/.local/node-v24.22.0-darwin-arm64/bin:$PATH" npm run build --prefix src/ieragent/web
./.venv/bin/python scripts/local_service.py restart
```

`data/modeling_doc_twin/source_manifest.json` 记录源 STEP/模型 SHA256、9 个装配实例、世界变换、
网格数量、包围盒及拆分重组对照结果；`output/scene_report.json` 为当前结构校验报告。
网页支持设备选择、来源/包围盒查看、多视角与拖动编辑；保存的是单独的位置导出记录，
刷新仍加载源 CAD 装配，源 STEP 不会被修改。更新源 CAD 后，旧网页的布局保存会被拒绝，需刷新后重试。

### 1. 环境要求

- Python ≥ 3.10（已在 3.14 验证）
- Node.js ≥ 18 + npm（已在 Node 26 / npm 11 验证）

### 2. 安装依赖

```bash
# Python（含可选 api/dev 依赖）
python3 -m pip install -e ".[api,dev]"

# 前端
cd src/ieragent/web
npm install
```

### 3. 构建场景（生成 scene.json）

```bash
# 在项目根目录
python3 -m ieragent.scene_builder.cli

# 可选：同时复制 scene.json / scene_report.json 到前端 public/（离线兜底数据）
python3 -m ieragent.scene_builder.cli --copy-to-web src/ieragent/web/public
```

产物：`output/scene.json`、`output/scene_report.json`。

### 4. 启动后端 API（可选，前端会优先读它）

```bash
python3 -m uvicorn ieragent.api.app:app --port 8000
```

### 5. 启动前端 Viewer

```bash
cd src/ieragent/web
npm run dev
```

访问 **http://localhost:5173**

> 前端加载顺序：先请求 `/api/scene`（后端），失败时回退到静态 `/scene.json`。
> 因此即使不启动后端，只要 `public/scene.json` 存在，Viewer 也能独立显示场景。

### 6. 自动化测试

```bash
python3 -m pytest          # 32 个测试：Schema 校验 / Scene Builder / 坐标变换 / 校验器 / Mock 集成
cd src/ieragent/web && npm run build   # 前端构建（TypeScript + Vite）
```

## 坐标与数据约定（重要）

- 长度 **mm**、角度 **deg**、质量 kg、时间 s；世界坐标**右手系 Z 向上**。
- 旋转：`rotation_euler_zyx_deg = [rx, ry, rz]`（内旋 ZYX，`R = Rz·Ry·Rx`）或 `rotation_quaternion = [x,y,z,w]`。
- **盒状对象 `position` = 包围盒中心**（几何 ±`dimensions/2`）；点位/坐标系对象（robot_base / pallet_frame / TCP）`position` = 该点坐标。
- 所有 Mock 数据 `source = "mock"`，**严禁用于真实机器人**。

## 常见问题

- **`ModuleNotFoundError: ieragent`**：先执行 `python3 -m pip install -e .`（或改用 `PYTHONPATH=src python3 -m ...`）。
- **前端提示“无法加载场景数据”**：先运行场景构建命令；后端未启动时需确保 `src/ieragent/web/public/scene.json` 存在（用 `--copy-to-web` 生成）。
- **端口占用**：后端默认 8000，前端默认 5173，可在命令里改。
- **3D 中机器人是方块拼的**：这是明确标记的 MOCK 占位模型，真实机器人模型（GLB/STEP）在后续阶段通过模型加载器接入。

## 下一步（Phase 2）

接入 RoboDK Adapter（`simulator/robodk/`），把 `scene.json` 加载进 RoboDK 并跑通 `Scene → RoboDK → 简单程序 → 仿真 → Cycle Time` 的最小闭环。
