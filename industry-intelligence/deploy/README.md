# 部署说明

门户和 OIP 3D 引擎的正式包都是静态文件，登录、数据、3D 渲染与仿真都在访问者的浏览器里运行，服务器上只需要 Nginx。
部署脚本在本机运行：本机打包，通过 SSH 上传到服务器，再切换到新版本。

```
浏览器 ── http://服务器IP:8080 ──> Nginx
   /             跳转到 /portal/
   /portal/...   门户
   其他路径       OIP 3D 引擎（/app/ 等）
```

## 服务器要求

| 项目 | 建议 |
|---|---|
| CPU / 内存 | 2 核 2G 足够（实测 Nginx 约占 50 MB 内存） |
| 系统 | Ubuntu 22.04 或 24.04 |
| 磁盘 | 系统盘 40G 足够（每个版本约 70 MB，未变化的文件在版本间共用） |
| 带宽 | 10 Mbps 以上，或按流量计费 |
| 安全组 | 放行 22（SSH）和网站端口（默认 8080）入站 |

带宽决定首次打开速度。实测新访客打开 3D 案例场景需下载约 6.7 MB：

| 带宽 | 3 Mbps | 5 Mbps | 10 Mbps | 20 Mbps |
|---|---|---|---|---|
| 加载 3D 场景 | 19 秒 | 12 秒 | 7 秒 | 4 秒 |

首页从头浏览到底约 6.5 MB（其中 4.3 MB 是案例截图）。多人同时首次打开会分摊带宽，再次访问走浏览器缓存。

## 首次部署

1. 本机生成 SSH 密钥并放到服务器上（会要求输入一次服务器密码）：
   ```
   ssh-keygen -t ed25519
   ssh-copy-id -p 22 root@服务器IP
   ```
2. 复制配置并填写服务器信息：
   ```
   cp deploy/deploy.env.example deploy/deploy.env
   ```
3. 初始化服务器（安装 Nginx、写入站点配置、建部署目录）：
   ```
   npm run deploy:setup
   ```
4. 打包并发布：
   ```
   npm run deploy
   ```
   完成后会打印访问地址 `http://服务器IP:8080/portal/`。

OIP 源码默认在 `../Open-Industry-Project`，打包前确保在它的目录里执行过 `npm ci`。

## 日常更新与回滚

| 命令 | 作用 |
|---|---|
| `npm run deploy` | 本机打包门户与 OIP，上传为新版本并切换过去，只保留最近 3 个版本 |
| `SKIP_BUILD=1 npm run deploy` | 不重新打包，直接上传现有正式包 |
| `npm run deploy:rollback` | 切回上一个版本，可连续回滚 |

服务器上的目录：

```
/srv/industry-intelligence/
  current -> releases/20261203-144047     当前版本（切换只改这个链接）
  releases/20261203-144047/
    portal/  oip/  REVISION               REVISION 记录门户与 OIP 的提交号和打包时间
```

## 3D 多线程（可选）

用 http + IP 访问时，浏览器不开启跨源隔离，3D 物理退回单线程：功能都正常，配置较弱的电脑开高倍速时可能跟不上（播放控制条会显示实际倍速）。
演示用的电脑可以在 Chrome 里把服务器地址设为可信来源，恢复多线程：

1. 打开 `chrome://flags/#unsafely-treat-insecure-origin-as-secure`
2. 设为 Enabled，输入框填 `http://服务器IP:8080`
3. 点 Relaunch 重启浏览器

以后改用域名 + HTTPS 访问时，所有人都会自动启用多线程，Nginx 配置里已经带好了所需的响应头。

## 常见问题

- **打不开页面**：检查云控制台安全组是否放行了网站端口；服务器上 `systemctl status nginx` 看 Nginx 是否在运行。
- **页面报 403 / 500**：登录服务器查看 `/var/log/nginx/error.log`。
- **门户里的 3D 窗口空白**：不要给 Nginx 加 `X-Frame-Options: DENY`，门户需要用 iframe 嵌入 OIP。
- **改了代码线上没变化**：重新运行 `npm run deploy`；页面文件每次都会向服务器确认更新，必要时强制刷新浏览器。
- **数据**：方案数据保存在各自浏览器里，同事之间互相看不到，清除浏览器数据后会丢失。
