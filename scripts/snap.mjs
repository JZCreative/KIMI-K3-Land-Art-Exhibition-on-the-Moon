// 快速单点截图：进入展览后切到指定阶段（默认 P4 开幕）截一张图
// 用法: node scripts/snap.mjs <url> <out.png> [phaseIndex0-4]
import { chromium } from 'playwright-core'
import os from 'node:os'
import path from 'node:path'

const base = process.argv[2] || 'http://localhost:4181/'
const out = process.argv[3] || '/tmp/snap.png'
const phase = Number(process.argv[4] ?? 4)

const exe = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)
const browser = await chromium.launch({ executablePath: exe, args: ['--enable-unsafe-swiftshader', '--hide-scrollbars'] })
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(base, { waitUntil: 'load', timeout: 90000 })
await page.waitForTimeout(9000)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.includes('进入展览'))
  b?.click()
})
await page.waitForTimeout(14000)
// 点击时间轴第 phase 个节点：按阶段标签文字
const labels = ['地球集结', '发射', '着陆部署', '大地建造', '开幕']
await page.evaluate((label) => {
  const els = [...document.querySelectorAll('button, [role="button"], div, span')].filter((x) =>
    x.textContent?.includes(label),
  )
  const target = els.find((x) => x.tagName === 'BUTTON') ?? els[els.length - 1]
  target?.click()
}, labels[phase])
await page.waitForTimeout(120000)
await page.screenshot({ path: out, timeout: 120000 })
console.log('OK', out, 'errors:', JSON.stringify(errors.slice(0, 5)))
await browser.close()
