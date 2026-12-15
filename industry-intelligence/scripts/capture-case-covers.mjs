// 路线方案案例：在 OIP 演示模式中载入各方案，截取 3D 封面（public/cases/<id>.png），
// 并实测单托周期（建垛位光电相邻两次「托盘离开」的仿真时间差）写入 src/data/cases/measured.json。
// 前提：npm run dev 已启动（门户 :5180 代理 OIP）。用法：node scripts/capture-case-covers.mjs [id ...]
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const base = process.env.PORTAL_ORIGIN ?? 'http://localhost:5180'
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['food-cell-a', 'food-cell-b', 'food-cell-c']
const measuredPath = resolve(root, 'src/data/cases/measured.json')
const measured = JSON.parse(readFileSync(measuredPath, 'utf8'))
const round1 = (v) => Math.round(v * 10) / 10
/** 镜头框选的关键设备，与 src/data/routeCases.ts 的 KEY_IDS 一致 */
const FOCUS_IDS = ['infeed_cv_01', 'pick_pos_01', 'pal_robot_01', 'pallet_cv_01', 'pallet_stack_01', 'wrapper_01']

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] })
for (const id of ids) {
  const { scene, program } = JSON.parse(readFileSync(resolve(root, `src/data/cases/${id}.json`), 'utf8'))
  const cells = /(\d+) cells over (\d+) layers/.exec(program)
  if (!cells) throw new Error(`${id}：程序注释中没有「N cells over M layers」`)
  const eyeId = scene.parts.find((p) => p.params?.tag === 'BuildEye')?.id
  if (!eyeId) throw new Error(`${id}：场景中没有 tag 为 BuildEye 的建垛光电`)

  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => console.error('[pageerror]', e.message))
  await page.addInitScript(() => localStorage.setItem('oip-web/language', 'en'))
  await page.goto(`${base}/app/?scene=demo&hook&present=1`, { waitUntil: 'load', timeout: 180_000 })
  const settled = () =>
    page.waitForFunction(() => {
      const h = window.__oip
      const busy = typeof h?.assetsBusy === 'function' ? h.assetsBusy() : !!h?.assetsBusy
      return h?.controller && h?.view && document.querySelector('.viewport-cover.ready') && !busy
    }, null, { timeout: 180_000, polling: 250 })
  await settled()
  // 与门户 oipBridge.loadScene 相同：临时演示会话，不写 OIP 存储
  await page.evaluate(({ scene, program }) => window.__oip.store.enterDemoSession(scene, program, { bank: false, controller: null }), { scene, program })
  await page.waitForTimeout(300)
  await settled()
  await page.evaluate(({ eyeId, focusIds }) => {
    const h = window.__oip
    h.view.focusOn(focusIds, { instant: true })
    const probe = (window.__probe = { t: 0, eye: null, departures: [] })
    const orig = h.sim.onFrame.bind(h.sim)
    h.sim.onFrame = (f) => {
      probe.t = f.simTime
      const eye = f.tags?.[eyeId]?.BuildEye
      if (typeof eye === 'boolean') {
        if (probe.eye === true && eye === false) probe.departures.push(f.simTime)
        probe.eye = eye
      }
      return orig(f)
    }
    h.controller.setTimeScale(8)
    h.controller.run()
  }, { eyeId, focusIds: FOCUS_IDS })
  await page.waitForFunction(() => window.__probe.t >= 60, null, { timeout: 120_000, polling: 250 })
  await page.screenshot({ path: resolve(root, `public/cases/${id}.png`) })
  await page.waitForFunction(() => window.__probe.departures.length >= 2 || window.__probe.t > 900, null, { timeout: 300_000, polling: 500 })
  const { departures, t } = await page.evaluate(() => window.__probe)
  await page.close()
  if (departures.length < 2) throw new Error(`${id}：仿真 ${Math.round(t)} s 内建垛位只离开 ${departures.length} 托，无法测周期`)

  const cycle = round1(departures[1] - departures[0])
  const casesPerPallet = Number(cells[1])
  measured[id] = {
    casesPerHour: Math.round((casesPerPallet * 3600) / cycle),
    palletsPerHour: round1(3600 / cycle),
    palletCycleS: cycle,
    casesPerPallet,
    layers: Number(cells[2]),
  }
  console.log(`✓ ${id} 首托离开 ${round1(departures[0])} s，单托周期 ${cycle} s → ${measured[id].casesPerHour} 箱/h`)
}
await browser.close()
writeFileSync(measuredPath, JSON.stringify(measured, null, 1) + '\n')
console.log(`→ ${measuredPath}`)
