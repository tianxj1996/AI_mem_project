// 全站截图与量测：改版前后对比用
//   node scripts/capture-pages.mjs <输出目录>      （前提：npm run dev 已启动；PORTAL_ORIGIN 可改地址）
// 输出：<输出目录>/<页面>-<宽>.png；终端打印 JSON：
//   canvas2d / canvas3d：1440×900 下 2D 画布、3D 画面的高度（px）
//   fixedTop：方案详情滚到底部时，吸顶区域（顶栏 + 标签栏）底边的位置（px）
//   jump3d：从设计方案页滚动后点「3D 预览」，3D 画面上下边的位置（应在吸顶区域之下、视口之内）
//   overflow1280：1280 宽度下出现横向滚动条的页面（含「超长方案名」与「宽屏缩窄」检查）
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const out = process.argv[2]
if (!out) {
  console.error('用法：node scripts/capture-pages.mjs <输出目录>')
  process.exit(1)
}
mkdirSync(out, { recursive: true })
const B = (process.env.PORTAL_ORIGIN ?? 'http://localhost:5180') + '/portal'

const DETAIL_TABS = ['design', '2d', '3d', 'takt', 'quote', 'finance', 'versions']
const PAGES = [
  ['home', '/'],
  ['cases', '/cases'],
  ['case-layer', '/cases/layer-palletizing'],
  ['case-single', '/cases/single-case-palletizing'],
  ['projects', '/projects'],
  ['new', '/projects/new'],
  ...DETAIL_TABS.map((t) => [`detail-${t}`, `/projects/prj_demo?tab=${t}`]),
]

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext()
const page = await ctx.newPage()
await page.goto(`${B}/`, { waitUntil: 'load' })
await page.evaluate(() => localStorage.setItem('ii.session', JSON.stringify({ username: 'admin', displayName: '平台管理员' })))

const open = async (path) => {
  await page.goto(`${B}${path}`, { waitUntil: 'load' })
  await page.waitForTimeout(path.includes('tab=3d') ? 4000 : 1200)
}
/** 当前可见（未被隐藏页签遮住）的最大元素高度 */
const visibleMaxHeight = (selector) =>
  page.evaluate((sel) => {
    const hs = [...document.querySelectorAll(sel)]
      .filter((el) => getComputedStyle(el).visibility === 'visible')
      .map((el) => el.getBoundingClientRect().height)
    return hs.length ? Math.round(Math.max(...hs)) : 0
  }, selector)
const overflows = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

const result = { canvas2d: 0, canvas3d: 0, fixedTop: -1, jump3d: null, overflow1280: [] }

for (const [w, h] of [[1440, 900], [1920, 1080]]) {
  await page.setViewportSize({ width: w, height: h })
  for (const [name, path] of PAGES) {
    await open(path)
    // 2D / 3D 进入后会自动滚到画布完整可见，按实际屏幕截图；其余页面回到顶部截整页
    const canvasTab = name === 'detail-2d' || name === 'detail-3d'
    if (!canvasTab) await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: !canvasTab })
    if (w === 1440 && name === 'detail-design') {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForTimeout(400)
      result.fixedTop = await page.evaluate(() => Math.round(document.querySelector('.sticky-tabs')?.getBoundingClientRect().bottom ?? -1))
    }
    if (w === 1440 && name === 'detail-2d') result.canvas2d = await visibleMaxHeight('svg')
    if (w === 1440 && name === 'detail-3d') result.canvas3d = await visibleMaxHeight('iframe')
  }
}

await page.setViewportSize({ width: 1280, height: 800 })
for (const [name, path] of PAGES) {
  await open(path)
  if (await overflows()) result.overflow1280.push(name)
}

// 点击跳到 3D：页面应自动滚到画布完整可见（顶不被吸顶区域遮住，底不超出视口）
await page.setViewportSize({ width: 1440, height: 900 })
await open('/projects/prj_demo?tab=design')
await page.evaluate(() => window.scrollTo(0, 600))
await page.getByRole('tab', { name: '3D 预览' }).click()
await page.waitForTimeout(1500)
result.jump3d = await page.evaluate(() => {
  const f = [...document.querySelectorAll('iframe')].find((e) => getComputedStyle(e).visibility === 'visible')
  const r = f?.getBoundingClientRect()
  return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), viewport: innerHeight } : null
})

// 宽屏打开后缩窄到 1280：图表需跟着缩小，不能撑出横向滚动
for (const [name, path, step] of [
  ['finance-econ', '/projects/prj_demo?tab=finance', /经济性测算/],
  ['quote-economics', '/projects/prj_demo?tab=quote', /经济分析/],
  ['quote-overview', '/projects/prj_demo?tab=quote', null],
]) {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await open(path)
  if (step) await page.getByRole('tab', { name: step }).click()
  await page.waitForTimeout(800)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.waitForTimeout(800)
  if (await overflows()) result.overflow1280.push(`resize-${name}`)
}

// 超长方案名：收窄横栏下标题应截断，不撑出横向滚动
const saved = await page.evaluate(() => localStorage.getItem('ii.projects'))
await page.evaluate(() => {
  const list = JSON.parse(localStorage.getItem('ii.projects') ?? '[]')
  const p = list.find((x) => x.id === 'prj_demo')
  if (p) p.name = '华东区域智慧物流枢纽中心一期工程末端自动化码垛与缠膜出站一体化示范线方案（第二期扩建版本）'.slice(0, 40)
  localStorage.setItem('ii.projects', JSON.stringify(list))
})
await open('/projects/prj_demo?tab=2d')
if (await overflows()) result.overflow1280.push('detail-2d-longname')
await page.screenshot({ path: `${out}/detail-2d-longname-1280.png` })
await page.evaluate((s) => (s === null ? localStorage.removeItem('ii.projects') : localStorage.setItem('ii.projects', s)), saved)

await browser.close()
console.log(JSON.stringify(result))
