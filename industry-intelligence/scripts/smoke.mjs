// 端到端冒烟：首页 → 创建方案（登录）→ 示例资料 → 生成 → 2D → 3D 播放 → 节拍计算 → 我的方案 → 案例
// 前提：npm run dev 已启动。截图输出到 out/shots/，任何页面错误都会让脚本以 1 退出。
// 登录账号从环境变量读取：PORTAL_USER / PORTAL_PASS（默认 admin / admin123）
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const B = (process.env.PORTAL_ORIGIN ?? 'http://localhost:5180') + '/portal'
const USER = process.env.PORTAL_USER ?? 'admin'
const PASS = process.env.PORTAL_PASS ?? 'admin123'
mkdirSync('out/shots', { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  // 只收门户自身（/portal/ 下的模块）的错误与警告；OIP iframe 与其依赖的日志不计。
  // 用 http + IP 访问时浏览器会提示忽略跨源隔离响应头（降级为单线程物理，属预期），也不计
  if (m.text().includes('Cross-Origin-Opener-Policy header has been ignored')) return
  if ((m.type() === 'error' || m.type() === 'warning') && m.location().url.includes('/portal/')) {
    errors.push(`console.${m.type()}: ${m.text()}`)
  }
})

let n = 0
const shot = async (name) => {
  n += 1
  await page.screenshot({ path: `out/shots/${String(n).padStart(2, '0')}-${name}.png` })
  console.log(`✓ ${name}`)
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(`断言失败：${msg}`)
}

try {
  await page.goto(`${B}/`, { waitUntil: 'networkidle' })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'networkidle' })
  await shot('home')

  await page.getByRole('button', { name: '创建方案' }).first().click()
  await page.waitForURL(/\/login/)
  await shot('login')
  await page.getByPlaceholder('账号').fill(USER)
  await page.getByPlaceholder('密码').fill(PASS)
  await page.click('button[type=submit]')
  await page.waitForURL(/\/projects\/new/)
  expect(page.url().endsWith('/portal/projects/new'), '登录后回到创建页')

  await page.getByRole('button', { name: '填入示例资料' }).click()
  await page.waitForTimeout(300)
  await shot('new-project')
  await page.getByRole('button', { name: '生成方案' }).click()
  await page.waitForTimeout(3500)
  await shot('generating')
  await page.getByRole('button', { name: /跳\s*过/ }).click()
  await page.waitForURL(/\/projects\/prj_.+tab=design/)
  await page.waitForSelector('text=方案概要')
  await shot('design')

  await page.getByRole('tab', { name: '2D 布局' }).click()
  await page.locator('svg title', { hasText: '六轴码垛机器人（pt_160）' }).locator('..').click()
  await page.waitForSelector('text=已选设备')
  await shot('2d')

  await page.getByRole('button', { name: '在 3D 中定位' }).click()
  await page.waitForFunction(() => /就绪|运行中|未就绪/.test(document.body.innerText), null, { timeout: 120_000 })
  expect(!(await page.isVisible('text=未就绪')), '3D 引擎就绪')
  await page.getByRole('button', { name: /播\s*放/ }).click()
  await page.waitForSelector('text=运行中', { timeout: 15_000 })
  const frame = page.frames().find((f) => f.url().includes('/app/'))
  expect(await frame.evaluate(() => window.__oip.controller.store.getState().running), 'OIP 正在运行')
  expect((await frame.evaluate(() => window.__oip.controller.store.getState().selectedIds)).includes('pt_160'), '3D 中选中了 pt_160')
  const oip = () => frame.evaluate(() => {
    const s = window.__oip.controller.store.getState()
    return { running: s.running, paused: s.paused, timeScale: s.timeScale }
  })
  await page.getByRole('button', { name: /暂\s*停/ }).click()
  await page.waitForSelector('text=已暂停')
  expect((await oip()).paused, '暂停生效')
  await page.getByRole('button', { name: /继\s*续/ }).click()
  await page.waitForSelector('text=运行中')
  expect(!(await oip()).paused, '继续播放生效')
  for (const s of [2, 4, 8]) {
    await page.getByText(`${s}×`, { exact: true }).click()
    await page.waitForTimeout(300)
    expect((await oip()).timeScale === s, `运行中切换倍速为 ${s}×`)
  }
  await page.waitForTimeout(10_000)
  await shot('3d-running-8x')
  await page.getByText('1×', { exact: true }).click()

  await page.getByRole('button', { name: '设置节拍' }).click()
  await page.waitForSelector('text=设备节拍与班次')
  await page.getByRole('button', { name: /计算产出/ }).click()
  await page.waitForSelector('text=工序能力明细')
  expect((await page.textContent('body')).includes('4,320'), '班产 4,320 箱')
  await shot('takt')
  await page.getByLabel('一次完整抓放循环').fill('15')
  await page.getByRole('button', { name: /计算产出/ }).click()
  await page.waitForTimeout(800)
  await shot('takt-recalc')

  // 投资与报价（驾驶舱 + 分屏 + 参数抽屉）：节拍 15 s → 720 箱/h → 替代 12 人
  await page.getByRole('tab', { name: '投资与报价' }).click()
  await page.waitForSelector('text=要点解读')
  const quoteText = await page.textContent('body')
  expect(quoteText.includes('199.46'), '项目总投资 199.46 万元')
  expect(quoteText.includes('1.89'), '静态回收期 1.89 年（720 箱/h、12 人）')
  expect(quoteText.includes('12 人'), '替代人数随产出联动为 12 人')
  await page.waitForTimeout(1000) // 等驾驶舱数字滚动结束
  await shot('quote')
  expect((await page.getByLabel('融资与贷款').textContent()).includes('129.46'), '融资入口显示拟融资 129.46 万元（199.46 − 自筹 60 − 补贴 10）')
  const subview = async (name, waitText, label) => {
    await page.getByRole('tab', { name: new RegExp(name) }).click()
    await page.waitForSelector(`text=${waitText}`)
    await page.waitForTimeout(250)
    await shot(label)
  }
  await subview('总览', '收益从哪来', 'quote-overview')
  await subview('投资构成', '资产与损耗', 'quote-composition')
  await subview('经济分析', '工程经济指标', 'quote-economics')
  await subview('设备清单', '设备与工程量清单', 'quote-items')
  await page.getByRole('button', { name: /调整参数/ }).click()
  await page.waitForSelector('text=修改后左侧结果实时更新')
  await shot('quote-params-drawer')
  await page.locator('.ant-drawer-close:visible').first().click()
  await page.locator('button', { hasText: /^3D$/ }).first().click()
  await page.waitForURL(/tab=3d/)
  // URL 先变、页签栏后渲染：等页签栏切到 3D 再点，否则点到的仍是「当前」页签，antd 会忽略
  await page.waitForSelector('.ant-tabs-tab-active:has-text("3D 预览")')
  await page.getByRole('tab', { name: '投资与报价' }).click()
  await page.waitForSelector('.ant-tabs-tab-active:has-text("投资与报价")')
  await page.waitForTimeout(200)

  // 融资与贷款（口径：docs/制造业贷款方案v1.4）：入口 → 驾驶舱 + 五步导航 ① 需求 ② 匹配 ③ 方案 ④ 测算 ⑤ 材料
  await page.getByRole('button', { name: /查看融资与贷款方案/ }).click()
  await page.waitForURL(/tab=finance/)
  await page.waitForSelector('text=资金缺口（拟融资金额上限）')
  const finText = await page.textContent('body')
  expect(finText.includes('固定资产贷款 + 流动资金贷款 + 政策贴息') && finText.includes('不代表获贷概率'), '融资页推荐固贷 + 流贷 + 贴息组合并提示不代表获贷概率')
  await page.waitForTimeout(1000)
  await shot('finance')
  const step = async (name, label) => {
    await page.getByRole('tab', { name: new RegExp(name) }).click()
    await page.waitForTimeout(300)
    await shot(label)
  }
  await step('融资需求', 'finance-need')
  await step('产品匹配', 'finance-products')
  await step('方案设计', 'finance-plan')
  await page.getByRole('radio', { name: '设备融资租赁 + 固定资产贷款 + 流动资金贷款' }).click()
  expect((await page.getByRole('heading', { level: 3 }).textContent()) === '设备融资租赁 + 固定资产贷款 + 流动资金贷款', '切换到融资租赁组合')
  await page.getByRole('radio', { name: '固定资产贷款 + 流动资金贷款 + 政策贴息' }).click()
  await step('经济性测算', 'finance-dscr')
  expect((await page.getByLabel('④ 融资经济性测算').textContent()).includes('DSCR'), '④ 展示 DSCR')
  await step('审批材料', 'finance-package')
  await page.getByRole('button', { name: /企业条件/ }).click()
  await page.waitForTimeout(400)
  await shot('finance-profile-drawer')
  await page.locator('.ant-drawer-close:visible').first().click()

  await page.getByRole('tab', { name: '版本记录' }).click()
  await page.waitForTimeout(300)
  await shot('versions')

  await page.goto(`${B}/projects`, { waitUntil: 'networkidle' })
  await shot('projects')
  await page.goto(`${B}/cases`, { waitUntil: 'networkidle' })
  await shot('cases')
  await page.goto(`${B}/cases/layer-palletizing`, { waitUntil: 'networkidle' })
  await shot('case-detail')
  await page.getByRole('button', { name: '加载 3D 场景' }).click()
  await page.getByRole('button', { name: /播\s*放/ }).waitFor({ state: 'visible' })
  await page.waitForFunction(() => !document.querySelector('button.ant-btn-primary[disabled]') && !document.body.innerText.includes('3D 引擎加载中'), null, { timeout: 120_000 })
  await page.getByRole('button', { name: /播\s*放/ }).click()
  await page.getByText('4×', { exact: true }).click()
  await page.waitForSelector('button:has-text("暂")', { timeout: 15_000 })
  const caseFrame = page.frames().find((f) => f.url().includes('/app/'))
  const cs = await caseFrame.evaluate(() => window.__oip.controller.store.getState())
  expect(cs.running && cs.timeScale === 4, '案例页 3D 以 4× 运行')
  await page.waitForTimeout(8000)
  await page.getByText('3D 运行场景', { exact: true }).scrollIntoViewIfNeeded()
  await shot('case-3d-4x')

  // 路线方案案例：3D 换入 .oip 场景，播放不再等 Start，同车间方案可互相跳转
  await page.goto(`${B}/cases/food-cell-a`, { waitUntil: 'networkidle' })
  const routeText = await page.textContent('body')
  expect(routeText.includes('同车间其他路线方案') && routeText.includes('仿真实测'), '路线 A 详情含同车间方案与仿真实测')
  await shot('case-route-a')
  await page.getByRole('button', { name: '加载 3D 场景' }).click()
  await page.getByRole('button', { name: /播\s*放/ }).waitFor({ state: 'visible' })
  await page.waitForFunction(() => !document.querySelector('button.ant-btn-primary[disabled]') && !document.body.innerText.includes('3D 引擎加载中'), null, { timeout: 120_000 })
  const routeFrame = page.frames().find((f) => f.url().includes('/app/'))
  const routeScene = await routeFrame.evaluate(() => {
    const parts = window.__oip.controller.store.getState().scene.parts
    return { robot: parts.some((p) => p.id === 'pal_robot_01'), count: parts.length }
  })
  expect(routeScene.robot && routeScene.count === 67, `3D 已换入路线 A 场景（${routeScene.count} 个零件）`)
  await page.getByRole('button', { name: /播\s*放/ }).click()
  await page.waitForSelector('button:has-text("暂")', { timeout: 3000 })
  expect(await routeFrame.evaluate(() => window.__oip.controller.store.getState().running), '路线 A 播放即运行，不等 Start')
  await page.waitForTimeout(8000)
  await page.getByText('3D 运行场景', { exact: true }).scrollIntoViewIfNeeded()
  await shot('case-route-a-3d')
  // 设备名称开关：关闭后 3D 中的名称标签全部隐藏，运行不受影响
  const chips = () => routeFrame.evaluate(() => document.querySelectorAll('.note-chip').length)
  expect((await chips()) > 0, '路线 A 3D 默认显示设备名称')
  await page.getByRole('switch', { name: '设备名称' }).click()
  await page.waitForTimeout(300)
  expect((await chips()) === 0, '关闭设备名称后 3D 中不再显示名称标签')
  expect(await routeFrame.evaluate(() => window.__oip.controller.store.getState().running), '关闭设备名称不影响运行')
  await shot('case-route-a-3d-no-labels')
  await page.getByRole('link', { name: /箱装成品码垛单元 · 路线 B/ }).click()
  await page.waitForURL(/food-cell-b/)
  await page.waitForTimeout(300)
  await shot('case-route-b')

  // 退出后直接访问方案页应被拦截到登录
  await page.evaluate(() => localStorage.removeItem('ii.session'))
  await page.goto(`${B}/projects?x=1`, { waitUntil: 'networkidle' })
  expect(page.url().includes('/login?redirect=%2Fprojects%3Fx%3D1'), '未登录被拦截并带回跳地址')
} catch (e) {
  errors.push(String(e))
  await page.screenshot({ path: 'out/shots/failure.png' })
}

await browser.close()
if (errors.length) {
  console.error('失败：\n' + errors.join('\n'))
  process.exit(1)
}
console.log('冒烟通过')
