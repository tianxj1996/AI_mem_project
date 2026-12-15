// 截取首页「五步」配图（public/home/*.jpg）：示例方案 prj_demo 的设计、2D、3D、节拍、投资与融资页面
// 前提：npm run dev 已启动。用法：node scripts/capture-home-steps.mjs
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const B = (process.env.PORTAL_ORIGIN ?? 'http://localhost:5180') + '/portal'
const outDir = resolve(root, 'public/home')
mkdirSync(outDir, { recursive: true })
const out = (name) => resolve(outDir, `${name}.jpg`)
const jpg = { type: 'jpeg', quality: 86 }

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
page.on('pageerror', (e) => console.error('[pageerror]', e.message))
await page.goto(`${B}/`, { waitUntil: 'networkidle' })
// 用种子数据 + 已登录会话（只写本浏览器的 localStorage）
await page.evaluate(() => {
  localStorage.removeItem('ii.projects')
  localStorage.setItem('ii.session', JSON.stringify({ username: 'admin', displayName: '平台管理员' }))
  localStorage.setItem('oip-web/language', 'en')
})
const card = (title) => page.locator('.ant-card', { has: page.locator('.ant-card-head-title', { hasText: title }) }).first()
const tab = async (key) => {
  await page.goto(`${B}/projects/prj_demo?tab=${key}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
}

// 01 设计方案：工艺步骤卡片
await tab('design')
await card('工艺步骤与物料流向').screenshot({ path: out('step-1'), ...jpg })
console.log('✓ step-1')

// 02 2D 布局：平面图区域
await tab('2d')
// 当前页签里最大的 svg 即 2D 平面图（图标也是 svg，按尺寸区分）
await page.evaluate(() => {
  const svgs = [...document.querySelectorAll('svg')].filter((e) => getComputedStyle(e).visibility === 'visible')
  svgs.sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)
  svgs[0]?.setAttribute('data-capture', 'plan2d')
})
await page.locator('[data-capture="plan2d"]').screenshot({ path: out('step-2-2d'), ...jpg })
console.log('✓ step-2-2d')

// 02 3D：播放 4× 后截取画面
await tab('3d')
await page.waitForFunction(() => document.body.innerText.includes('就绪') || document.body.innerText.includes('运行中'), null, { timeout: 180_000 })
await page.getByText('4×', { exact: true }).click()
await page.getByRole('button', { name: /播\s*放/ }).click()
await page.waitForTimeout(15000)
await page.locator('iframe[title="OIP 3D 运行预览"]').screenshot({ path: out('step-2-3d'), ...jpg })
await page.getByText('1×', { exact: true }).click()
console.log('✓ step-2-3d')

// 03 节拍与产出：结果卡片
await tab('takt')
await card('预计产出与瓶颈').screenshot({ path: out('step-3'), ...jpg })
console.log('✓ step-3')

/** 截取若干元素的外接矩形（四周留 8 px） */
const clipOf = async (locators) => {
  const boxes = await Promise.all(locators.map((l) => l.boundingBox()))
  const x = Math.min(...boxes.map((b) => b.x)) - 8
  const y = Math.min(...boxes.map((b) => b.y)) - 8
  const r = Math.max(...boxes.map((b) => b.x + b.width)) + 8
  const btm = Math.max(...boxes.map((b) => b.y + b.height)) + 8
  return { x, y, width: r - x, height: btm - y }
}

// 04 投资与报价：工具条 + 指标卡 + 融资入口
await tab('quote')
await page.waitForTimeout(1200)
await page.screenshot({ path: out('step-4'), clip: await clipOf([page.locator('.quote-toolbar:visible').first(), page.locator('section[aria-label="融资与贷款"]:visible').first()]), ...jpg })
console.log('✓ step-4')

// 05 融资与贷款：工具条 + 指标卡 + 五步导航
await tab('finance')
await page.waitForTimeout(1200)
await page.screenshot({ path: out('step-5'), clip: await clipOf([page.locator('.quote-toolbar:visible').first(), page.locator('.stepnav:visible').first()]), ...jpg })
console.log('✓ step-5')

await browser.close()
