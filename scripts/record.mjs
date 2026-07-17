// 展览体验录屏：编排完整交互（开场→全局→五阶段→六作品特写→工程面板→收尾）
// 用法: node scripts/record.mjs [baseURL] [outDir]
import { chromium } from 'playwright-core'
import os from 'node:os'
import path from 'node:path'

const base = process.argv[2] || 'http://localhost:4181/'
const outDir = process.argv[3] || '/tmp/lunar-vid'

const exe = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
)

const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: [
    '--use-angle=metal', // 尝试真实 GPU；失败则回退 SwiftShader
    '--hide-scrollbars',
    '--mute-audio',
    '--disable-dev-shm-usage',
  ],
})
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 720 } },
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

// GPU 检测
await page.goto('about:blank')
const glInfo = await page.evaluate(() => {
  const c = document.createElement('canvas')
  const gl = c.getContext('webgl2') || c.getContext('webgl')
  if (!gl) return 'NO_WEBGL'
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
})
console.log('GL_RENDERER:', glInfo)

const sleep = (ms) => page.waitForTimeout(ms)

/** 缓慢拖拽环绕（模拟策展人运镜；起点选在画面下方无标签区域，避免误选文字） */
async function orbit(dx, dy, ms = 1600) {
  const cx = 640
  const cy = 560
  const steps = 28
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy + (dy * i) / steps)
    await sleep(ms / steps)
  }
  await page.mouse.up()
}

/** 点击包含文字的可见元素（选文本最短者=最具体节点，避免点到外层容器） */
async function clickText(text) {
  return page.evaluate((t) => {
    const all = [...document.querySelectorAll('button, [role="button"], div, span')].filter(
      (x) => x.textContent?.includes(t) && x.offsetParent !== null,
    )
    all.sort((a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0))
    const el = all[0]
    if (!el) return false
    el.click()
    return true
  }, text)
}

await page.goto(base, { waitUntil: 'load', timeout: 90000 })
await page.addStyleTag({ content: '* { user-select: none !important; }' })
await sleep(6000) // 开场封面停留：标题浮现

/* 1. 进入展览 */
await clickText('进入展览')
await sleep(5500) // 入场飞行

/* 2. P0 全局：缓慢环绕一圈，展示展区与地球 */
await orbit(-260, -30, 2200)
await sleep(1200)
await orbit(180, 60, 1800)
await sleep(1000)

/* 3. 时间轴逐阶段推进 P1 → P4 */
for (const label of ['发射', '着陆部署', '大地建造', '开幕']) {
  await clickText(label)
  await sleep(4500) // 阶段过渡动画
}

/* 4. 六件作品特写（点击场景标签，相机飞近 + 详情面板） */
const artworks = ['地食缝阵', '弹道书法', '地光灯塔', '月震光原', '烧结玻璃河', '百万年小径']
for (const name of artworks) {
  const ok = await clickText(name)
  console.log('focus', name, ok)
  await sleep(5200) // 飞行 + 停留展示
  // 每件停留时轻微推近/环绕一次
  await orbit(90, -20, 1400)
  await sleep(800)
}

/* 5. 策展工程面板：发射计划 */
await clickText('策展工程')
await sleep(3500)
await page.mouse.move(240, 400)
await page.mouse.wheel(0, 400)
await sleep(2200)
await clickText('策展工程') // 收起（同一按钮切换）或点关闭
await sleep(1200)
await page.keyboard.press('Escape').catch(() => {})

/* 6. 收尾：拉远环绕，回到宏大全局 */
await clickText('观展').catch(() => {})
await orbit(-300, -120, 2400)
await sleep(2500)

console.log('PAGE_ERRORS:', JSON.stringify(errors.slice(0, 5)))
await context.close() // 结束录屏
await browser.close()
console.log('VIDEO_DIR:', outDir)
