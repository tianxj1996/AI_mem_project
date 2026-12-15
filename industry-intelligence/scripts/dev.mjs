// 一键启动：OIP 开发服务器（:5173）+ 门户开发服务器（:5180，代理 OIP，同源）
//   npm run dev       只能本机访问（http://localhost:5180/portal/）
//   npm run dev:lan   门户同时监听内网地址，供局域网内其他电脑访问；OIP 仍只监听本机，经门户转发
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const lan = process.argv.includes('--lan')
const oipDir = resolve(root, process.env.OIP_DIR ?? '../Open-Industry-Project')

if (!existsSync(resolve(oipDir, 'node_modules'))) {
  console.error(`未找到 OIP 依赖：${oipDir}/node_modules\n请先在 OIP 目录执行 npm ci（或用 OIP_DIR 指定 OIP 路径）`)
  process.exit(1)
}

const children = []
const run = (tag, cwd, args) => {
  const child = spawn('npx', args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] })
  const prefix = (chunk) => chunk.toString().split('\n').filter(Boolean).map((l) => `[${tag}] ${l}`).join('\n') + '\n'
  child.stdout.on('data', (d) => process.stdout.write(prefix(d)))
  child.stderr.on('data', (d) => process.stderr.write(prefix(d)))
  child.on('exit', (code) => {
    console.log(`[${tag}] 已退出（${code}），停止全部服务`)
    for (const c of children) if (c !== child && c.exitCode === null) c.kill('SIGTERM')
    process.exit(code ?? 0)
  })
  children.push(child)
}

run('oip', oipDir, ['vite', '--port', '5173', '--strictPort'])
run('portal', root, lan ? ['vite', '--host', '0.0.0.0'] : ['vite'])
console.log('本机入口：http://localhost:5180/portal/')
if (lan) {
  // 跳过 VPN / 代理工具的虚拟网卡（utun*），局域网内其他电脑连不到这些地址
  const ips = Object.entries(networkInterfaces())
    .filter(([name]) => !name.startsWith('utun'))
    .flatMap(([, list]) => list ?? [])
    .filter((i) => i.family === 'IPv4' && !i.internal)
    .map((i) => i.address)
  console.log(`内网入口：${ips.map((ip) => `http://${ip}:5180/portal/`).join('  ') || '（未检测到内网 IPv4 地址）'}`)
  console.log('提示：通过内网 IP 访问时浏览器不开启跨源隔离，3D 物理为单线程；配置较弱的电脑在高倍速下可能跟不上（控制条会显示实际倍速）。')
}

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { for (const c of children) c.kill('SIGTERM'); process.exit(0) })
