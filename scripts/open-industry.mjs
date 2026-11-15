import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const script = fileURLToPath(import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const project = join(root, 'Open-Industry-Project')
const state = join(root, '.local', 'open-industry')
const pidFile = join(state, 'server.pid')
const logFile = join(state, 'server.log')
const appUrl = 'http://127.0.0.1:4173/app/?scene=demo'
const healthUrl = 'http://127.0.0.1:1234/healthz'
mkdirSync(state, { recursive: true })

function runningPid() {
  try {
    const pid = Number(readFileSync(pidFile, 'utf8'))
    if (!Number.isSafeInteger(pid) || pid <= 0) return null
    const command = execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return command.includes(script) && command.trimEnd().endsWith(' serve') ? pid : null
  } catch { return null }
}

async function healthy() {
  try {
    const responses = await Promise.all([appUrl, healthUrl].map(url => fetch(url, { signal: AbortSignal.timeout(1000) })))
    return responses.every(response => response.ok)
  } catch { return false }
}

async function serve() {
  const { distIsBuilt, serveDist } = await import('../Open-Industry-Project/e2e/_edge-server.mjs')
  if (!distIsBuilt()) throw new Error('请先按 DEPLOYMENT.md 完成生产构建。')
  const web = await serveDist(4173)
  const collab = spawn(process.execPath, ['index.mjs'], {
    cwd: join(project, 'server'), stdio: 'inherit',
    env: { ...process.env, HOST: '127.0.0.1', PORT: '1234', DB_PATH: join(state, 'collab.sqlite'), ASSET_DIR: join(state, 'assets') },
  })
  writeFileSync(pidFile, String(process.pid))
  let closing = false
  function stop(code = 0) {
    if (closing) return
    closing = true
    web.close()
    collab.kill('SIGTERM')
    rmSync(pidFile, { force: true })
    const deadline = setTimeout(() => { collab.kill('SIGKILL'); process.exit(code) }, 5000)
    collab.once('close', () => { clearTimeout(deadline); process.exit(code) })
    if (collab.exitCode !== null) { clearTimeout(deadline); process.exit(code) }
  }
  collab.on('error', error => { console.error(error); stop(1) })
  collab.on('exit', code => { if (!closing) stop(code || 1) })
  process.on('SIGTERM', () => stop())
  process.on('SIGINT', () => stop())
  console.log(`编辑器：${appUrl}\n协作服务：${healthUrl}`)
}

async function main() {
  const action = process.argv[2] ?? 'status'
  if (action === 'serve') return serve()
  if (action === 'start') {
    if (!runningPid()) {
      const log = openSync(logFile, 'a')
      const child = spawn(process.execPath, [script, 'serve'], { cwd: root, detached: true, stdio: ['ignore', log, log] })
      child.on('error', error => { console.error(error.message); process.exitCode = 1 })
      child.unref()
      closeSync(log)
      for (let i = 0; i < 50; i++) {
        await delay(300)
        if (runningPid() && await healthy()) break
      }
    }
    if (!runningPid() || !await healthy()) throw new Error(`启动失败，请查看 ${logFile}`)
    console.log(`已启动：${appUrl}\n日志：${logFile}`)
    return
  }
  if (action === 'stop') {
    const pid = runningPid()
    if (pid) {
      process.kill(pid, 'SIGTERM')
      for (let i = 0; i < 60 && runningPid(); i++) await delay(100)
      if (runningPid()) throw new Error('服务仍在退出，请查看日志。')
    }
    rmSync(pidFile, { force: true })
    console.log('服务已停止。')
    return
  }
  if (action === 'status') {
    if (runningPid() && await healthy()) console.log(`运行中：${appUrl}`)
    else { console.log('服务未运行或尚未就绪。'); process.exitCode = 1 }
    return
  }
  throw new Error('用法：node scripts/open-industry.mjs start|stop|status|serve')
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
