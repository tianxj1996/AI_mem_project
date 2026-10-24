# AI_mem_project
AI+工程科，八个小 AI 人

## Harness 分支：项目组使用入口

本分支交付机械臂码垛产线改造咨询与企业内部服务平台的业务方案、技术方案、可运行 Harness 核心、测试和合成演示。当前版本为 `0.1.0`。

### 阅读顺序

1. [平台业务方案](outputs/AI工程科_产线升级咨询与内部服务平台方案_V1.md)：专业团队的端到端交付链路。
2. [技术方案与契约目录](outputs/platform-harness-v1/README.md)：架构、工程工具、经营融资、接口、测试与实施计划。
3. [完整 Harness 运行规范](platform/docs/HARNESS.md)：以实际代码为准的状态、权限、版本、复核、预算、恢复与能力范围。
4. [源码安装与操作说明](platform/README.md)：API、中文工作台、Worker、命令行、工具输入和本地演示。
5. [交付验证报告](outputs/harness-release-v0.1.0/验证报告.md)：153 项测试与演示的验证范围。

### 本地运行

需要 Python 3.11 或以上。在仓库外执行：

```bash
git clone --single-branch --branch Harness https://github.com/tianxj1996/AI_mem_project.git
cd AI_mem_project/platform
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
engineering-harness demo
```

演示会生成独立目录，输出一次访问令牌及启动工作台的命令。项目组自己的项目可按 [安装说明](platform/README.md) 分别运行 `init`、`serve` 和 `worker`；工作台默认地址为 `http://127.0.0.1:8765`。团队部署需由负责人创建成员并分配项目角色。

### 目录与下载

| 路径 | 内容 |
|---|---|
| `platform/src/engineering_harness/` | 服务、工作流、工具网关、适配器与中文工作台 |
| `platform/tests/` | 权限、版本、审批、财务、恢复、API 等回归测试 |
| `platform/docs/` | 运行规范及领域/工程工具契约 |
| `outputs/platform-harness-v1/` | 原始技术方案、Schema、示例和契约验证器 |
| `outputs/harness-release-v0.1.0/` | wheel、演示结果、测试记录、源文件清单和校验值 |

- [完整交付 ZIP](outputs/AI工程科_完整Harness_v0.1.0.zip)
- [技术方案与契约 ZIP](outputs/AI工程科_Harness技术方案与契约_V1.zip)
- [Python wheel](outputs/harness-release-v0.1.0/ai_engineering_harness-0.1.0-py3-none-any.whl)

自动远程 LLM 调用、真实 CAD/仿真、正式视频归档和银行提交仍按 [接入差异清单](platform/docs/HARNESS.md#15-与技术方案的差异和下一步接入) 推进。演示数据明确标记为合成资料；本分支不包含本地访问令牌、运行数据库和虚拟环境。

原有 IERAgent 工程代码、CAD 和机器人原始资产保留在 [mengxing 分支](https://github.com/tianxj1996/AI_mem_project/tree/mengxing/IERAgent)，可供后续适配器接入使用。
