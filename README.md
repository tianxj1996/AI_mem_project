# AI_mem_project
AI+工程科，八个小 AI 人

## IERAgent · 码垛工作站数字孪生

[项目说明与安装步骤](IERAgent/README.md)

基于建模组 DOC 的码垛机器人工作站 CAD 静态孪生，包含 9 个子装配、原始资料、
Vue / Three.js 查看器、FastAPI 本机服务、源 CAD 导入与结构校验工具。

进入 `IERAgent/` 按 README 安装 Python 与前端依赖并构建，即可运行。
大型 STEP 使用无损 gzip 保存，部分手册与旧 CAD 资料使用带 SHA256 校验的原样分卷；
恢复命令在项目说明中列出。运行环境、依赖缓存和原始压缩备份不提交到仓库。
