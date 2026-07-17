// 性能测量：node scripts/perftest.mjs <phase> [waitSec] [url]
// 640×400 SwiftShader 下采样 __lxPerf，判断单帧耗时与三角形/drawcall 量级
import { chromium } from 'playwright-core'
import os from 'node:os'
import path from 'node:path'

const phase = Number(process.argv[2] ?? 4)
const waitSec = Number(process.argv[3] ?? 20)
const base = process.argv[4] || 'http://localhost:4181/'

const exe = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)
const browser = await chromium.launch({
  executablePath: exe,
  args: ['--enable-unsafe-swiftshader', '--hide-scrollbars'],
})
const page = await browser.newPage({ viewport: { width: 640, height: 400 } })
page.setDefaultTimeout(120000)
const errors = []
page.on('console', (m) => {
  const t = m.text()
  if (t.startsWith('[lx]')) console.log(`[page ${((Date.now() - t0) / 1000).toFixed(1)}s]`, t)
  if (m.type() === 'error') errors.push(t)
})
page.on('pageerror', (e) => errors.push(String(e)))

const t0 = Date.now()
await page.goto(`${base}?phase=${phase}`, { waitUntil: 'load', timeout: 90000 })
console.log(`[t+${((Date.now() - t0) / 1000).toFixed(1)}s] loaded, sampling ${waitSec}s...`)

// 每 2.5s 轮询启动曲线，直到 waitSec
let last = null
const polls = Math.max(2, Math.ceil(waitSec / 2.5))
for (let i = 0; i < polls; i++) {
  await page.waitForTimeout(2500)
  last = await page.evaluate(() => window.__lxPerf ? { ...window.__lxPerf, info: { ...window.__lxPerf.info } } : null).catch(() => null)
  const el = ((Date.now() - t0) / 1000).toFixed(1)
  if (last) {
    console.log(`[t+${el}s] frames=${last.frames} lastMs=${last.lastFrameMs.toFixed(0)} calls=${last.info.calls} tris=${last.info.triangles}`)
  } else {
    console.log(`[t+${el}s] __lxPerf unavailable (main thread stalled)`)
  }
}
const s1 = last
const s2 = last
if (s1 && s2) {
  console.log(`RESULT phase=${phase}: final frames=${s2.frames}, lastFrameMs=${s2.lastFrameMs.toFixed(0)}, avgFrameMs=${s2.avgFrameMs.toFixed(0)}, calls=${s2.info.calls}, triangles=${s2.info.triangles}`)
} else {
  console.log(`RESULT phase=${phase}: __lxPerf unavailable (page never rendered?)`)
}
console.log('errors:', JSON.stringify(errors.slice(0, 5)))
await browser.close()
