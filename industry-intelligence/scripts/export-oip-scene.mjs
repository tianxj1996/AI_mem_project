// 导出 OIP Demo 场景快照（src/data/oip-demo-scene.json）和 3D 封面截图（public/cases/oip-demo.png）
// 前提：npm run dev 已启动（门户 :5180 代理 OIP）
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const base = process.env.PORTAL_ORIGIN ?? 'http://localhost:5180'

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', (e) => console.error('[pageerror]', e.message))
// 与门户同源：预先写入 OIP 的语言偏好，避免弹出「是否翻译」提示
await page.addInitScript(() => localStorage.setItem('oip-web/language', 'en'))
await page.goto(`${base}/app/?scene=demo&hook&present=1`, { waitUntil: 'load', timeout: 180_000 })
await page.waitForFunction(() => window.__oip?.controller && window.__oip?.view, null, { timeout: 180_000 })
// 等模型加载完毕（assetsBusy 是函数或布尔）
await page.waitForFunction(() => {
  const b = window.__oip.assetsBusy
  return typeof b === 'function' ? !b() : !b
}, null, { timeout: 180_000, polling: 500 }).catch(() => console.warn('assetsBusy 未就绪，继续'))
// 等加载遮罩（Compiling shaders…）消失
await page.waitForSelector('.viewport-cover.ready', { state: 'attached', timeout: 180_000 }).catch(() => console.warn('加载遮罩未消失，继续'))

const parts = await page.evaluate(() => {
  const scene = window.__oip.controller.store.getState().scene
  return scene.parts.map((p) => {
    const params = {}
    for (const [k, v] of Object.entries(p.params ?? {})) {
      if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') params[k] = v
    }
    return { id: p.id, name: p.name ?? '', type: p.type, packageId: p.packageId, parentId: p.parentId,
      position: p.position, rotationY: p.rotationY ?? 0, params }
  })
})
const outJson = resolve(root, 'src/data/oip-demo-scene.json')
writeFileSync(outJson, JSON.stringify({ exportedAt: new Date().toISOString(), parts }, null, 1))
console.log(`导出 ${parts.length} 个零件 → ${outJson}`)

// 播放 = run() + 对 Start 打脉冲（Demo 线由 PLC 控制，要按 Start 才会动）
const pulse = await page.evaluate(async () => {
  const c = window.__oip.controller
  c.run()
  const t0 = performance.now()
  let err = 'not tried'
  while (performance.now() - t0 < 5000) {
    err = c.forcePlcValue('Start', 'TRUE')
    if (err === null) break
    await new Promise((r) => setTimeout(r, 200))
  }
  await new Promise((r) => setTimeout(r, 300))
  c.releasePlcForces('Start')
  return { err, running: c.store.getState().running, ms: Math.round(performance.now() - t0) }
})
console.log('Start 脉冲：', JSON.stringify(pulse))
await page.waitForTimeout(15000)
const outPng = resolve(root, 'public/cases/oip-demo.png')
mkdirSync(dirname(outPng), { recursive: true })
await page.screenshot({ path: outPng })
console.log(`封面截图 → ${outPng}`)
await browser.close()
