// 阶段/艺术品直达截图：node scripts/deepsnap.mjs <phase0-4> <out.png> [artworkSlug|-] [url]
import { chromium } from 'playwright-core'
import os from 'node:os'
import path from 'node:path'

const phase = Number(process.argv[2] ?? 4)
const out = process.argv[3] || `/tmp/deep-p${phase}.png`
const artwork = process.argv[4] && process.argv[4] !== '-' ? `&artwork=${process.argv[4]}` : ''
const base = process.argv[5] || 'http://localhost:4181/'

const exe = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)
const browser = await chromium.launch({ executablePath: exe, args: ['--enable-unsafe-swiftshader', '--hide-scrollbars'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(`${base}?phase=${phase}${artwork}`, { waitUntil: 'load', timeout: 90000 })
await page.waitForTimeout(28000)
await page.screenshot({ path: out, timeout: 120000 })
console.log('OK', out, 'errors:', JSON.stringify(errors.slice(0, 5)))
await browser.close()
