// 无头浏览器验证脚本：进入展览、切换阶段、截图、收集控制台错误
// 用法: node scripts/verify.mjs [baseURL] [outPrefix]
import { chromium } from 'playwright-core'
import os from 'node:os'
import path from 'node:path'

const base = process.argv[2] || 'http://localhost:4181/'
const prefix = process.argv[3] || '/tmp/lunar-verify'
const exe = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)

const browser = await chromium.launch({
  executablePath: exe,
  args: ['--enable-unsafe-swiftshader', '--hide-scrollbars'],
})
const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
page.setDefaultTimeout(120000)
const t0 = Date.now()
const mark = (name) => console.log(`[t+${((Date.now() - t0) / 1000).toFixed(1)}s] ${name}`)

const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(base, { waitUntil: 'networkidle' })
mark('goto done')
await page.waitForTimeout(3000)

// 进入展览（force：跳过稳定性检查，SwiftShader 下主线程帧率低）
const enter = page.getByText('进入展览', { exact: false }).first()
if (await enter.count()) {
  await enter.click({ force: true, timeout: 60000 }).catch(() => {})
}
mark('entered')
await page.waitForTimeout(7000)
await page.screenshot({ path: `${prefix}-1-scene.png`, timeout: 90000 })
mark('shot 1-scene')

// 切换到 P4 开幕阶段（点击时间轴最后一个节点）
const buttons = page.locator('button')
const n = await buttons.count()
console.log('buttons:', n)
// 依次尝试点击包含阶段文字的节点
for (const label of ['开幕', '建造', '着陆']) {
  const el = page.getByText(label, { exact: false }).first()
  if (await el.count()) {
    await el.click({ force: true, timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(4200)
    await page.screenshot({ path: `${prefix}-${label}.png`, timeout: 90000 })
    mark(`shot ${label}`)
  }
}

// 回到开幕全景后，点击画布中央聚焦艺术品，截特写
const backToP4 = page.getByText('开幕', { exact: false }).first()
if (await backToP4.count()) {
  await backToP4.click({ force: true, timeout: 60000 }).catch(() => {})
  await page.waitForTimeout(3600)
}
await page.mouse.click(560, 340)
await page.waitForTimeout(3600)
await page.screenshot({ path: `${prefix}-focus.png`, timeout: 90000 })
mark('shot focus')
// 第二张特写：点击画面中上部另一位置
await page.mouse.click(430, 260)
await page.waitForTimeout(3600)
await page.screenshot({ path: `${prefix}-focus2.png`, timeout: 90000 })
mark('shot focus2')

console.log('CONSOLE_ERRORS:', JSON.stringify(errors.slice(0, 10)))
await browser.close()
