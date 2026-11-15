# Open Industry Project 本地部署

`web_implementation` 分支中的 `Open-Industry-Project/` 是上游项目的完整源码与资源副本，保留 MIT 许可及第三方声明。

- 来源：https://github.com/tianxj1996/Open-Industry-Project
- 上游分支：`main`
- 导入版本：`d2aa768376b2a443b4f6a86a827bea80bb57743b`
- 本仓库以 `AI_mem_project/main` 的 `911cafc19b03df3b9d712f1da0e4ff73a10b7816` 为基础。
- 原有 Harness、IERAgent 模块继续通过各自分支访问。

## 安装与构建

需要 Node.js 24 或以上、npm，以及首次安装依赖所需的网络连接。在本分支根目录执行：

```sh
npm ci --prefix Open-Industry-Project
npm ci --prefix Open-Industry-Project/server
cd Open-Industry-Project
VITE_COLLAB_URL=ws://127.0.0.1:1234 npm run build
cd ..
```

构建时指定本地协作地址，使协作房间和数据使用本机服务。若省略该变量，上游生产构建会默认连接上游公共协作服务。

## 启动、检查和停止

```sh
node scripts/open-industry.mjs start
node scripts/open-industry.mjs status
node scripts/open-industry.mjs stop
```

启动命令在后台运行生产静态站点和本地协作服务，退出终端后仍可访问；电脑重启后再次执行 `start`。需要前台查看日志时，先停止后台服务，再执行 `node scripts/open-industry.mjs serve`。

| 入口 | 地址 |
|---|---|
| 首页 | http://127.0.0.1:4173/ |
| 编辑器 | http://127.0.0.1:4173/app/ |
| 码垛演示场景 | http://127.0.0.1:4173/app/?scene=demo |
| 协作服务健康检查 | http://127.0.0.1:1234/healthz |

端口 `4173` 和 `1234` 需空闲。服务只监听本机，采用项目自带的生产托管规则，包含编辑器所需的 COOP/COEP 响应头、缓存与路由规则。

本机状态保存在 `.local/open-industry/`：`server.log` 为日志，`server.pid` 为进程记录，`collab.sqlite` 与 `assets/` 保存协作数据。这些文件、依赖目录和构建产物均不提交到 Git。

浏览器版本可运行内置 PLC 和仿真。连接外部 PLC 需要另行安装上游桌面版本，详见 `Open-Industry-Project/README.md`。

## 开发与验证

```sh
cd Open-Industry-Project
npm run dev -- --host 127.0.0.1 --port 5174
npm run typecheck
npm test
npm --prefix server test
```

开发服务器入口为 http://127.0.0.1:5174/app/?scene=demo；日常查看部署效果使用上面的生产服务入口。更多检查见上游 `CONTRIBUTING.md` 和 `AGENTS.md`。

本次本机部署验证（2026-11-15）：生产构建及资源大小检查通过；前端单元测试 7,403 项通过、11 项跳过；协作服务测试 26 项通过；生产站点、协作健康检查、启动/停止/重启检查通过。
