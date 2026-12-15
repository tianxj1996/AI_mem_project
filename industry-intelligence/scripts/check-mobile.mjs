// 手机端检查：各页面在手机 / 平板宽度下是否出现横向滚动
//   node scripts/check-mobile.mjs [截图输出目录]     （前提：npm run dev 已启动；PORTAL_ORIGIN 可改地址）
// 有页面超宽时列出最外层超出元素，退出码 1；全部通过退出码 0。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const out = process.argv[2]
if (out) mkdirSync(out, { recursive: true })
const B = (process.env.PORTAL_ORIGIN ?? 'http://localhost:5180') + '/portal'

const PAGES = [
  ['login', '/login', false],
  ['home', '/'],
  ['cases', '/cases'],
  ['case-layer', '/cases/layer-palletizing'],
  ['case-single', '/cases/single-case-palletizing'],
  ['projects', '/projects'],
  ['new', '/projects/new'],
  ...['design', '2d', '3d', 'takt', 'quote', 'finance', 'versions'].map((t) => [`detail-${t}`, `/projects/prj_demo?tab=${t}`]),
]
const VIEWPORTS = [
  // phone 是验收范围；tablet 只做提示（768～1023 宽沿用电脑端布局，个别页面原本就略超宽）
  { name: 'phone', width: 390, height: 844, isMobile: true, required: true },
  { name: 'tablet', width: 768, height: 1024, isMobile: true, required: false },
]

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const failures = []
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, isMobile: vp.isMobile, hasTouch: true })
  const page = await ctx.newPage()
  await page.goto(`${B}/login`, { waitUntil: 'load' })
  for (const [name, path, auth = true] of PAGES) {
    await page.evaluate((a) => {
      if (a) localStorage.setItem('ii.session', JSON.stringify({ username: 'admin', displayName: '平台管理员' }))
      else localStorage.removeItem('ii.session')
    }, auth)
    await page.goto(`${B}${path}`, { waitUntil: 'load' })
    await page.waitForTimeout(path.includes('tab=3d') ? 3500 : 1200)
    const r = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth
      const sw = document.documentElement.scrollWidth
      const over = (el) => {
        const b = el.getBoundingClientRect()
        return b.width > 0 && b.right > vw + 1 && getComputedStyle(el).visibility !== 'hidden'
      }
      // 只列最外层：父元素本身不超出
      const bad = [...document.querySelectorAll('body *')]
        .filter((el) => over(el) && !(el.parentElement && over(el.parentElement)))
        .slice(0, 6)
        .map((el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}（右边到 ${Math.round(el.getBoundingClientRect().right)}）`)
      return { vw, sw, bad }
    })
    const ok = r.sw <= r.vw
    console.log(`${ok ? '通过' : vp.required ? '超宽' : '提示'}  ${vp.name} ${vp.width}  ${name.padEnd(16)} 页面宽 ${r.sw}${ok ? '' : '  ' + r.bad.join('，')}`)
    if (!ok && vp.required) failures.push(`${vp.name}/${name}`)
    if (out && vp.name === 'phone') {
      await page.evaluate(() => window.scrollTo(0, 0))
      const canvas = path.includes('tab=2d') || path.includes('tab=3d')
      await page.screenshot({ path: `${out}/${name}.png`, fullPage: !canvas })
    }
  }
  await ctx.close()
}
await browser.close()
console.log(failures.length ? `\n共 ${failures.length} 个页面超宽：${failures.join('，')}` : '\n全部通过')
process.exit(failures.length ? 1 : 0)
