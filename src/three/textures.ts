import * as THREE from 'three'
import { fbm, valueNoise } from './math'
import { mulberry32, clamp01 } from './utils'

/**
 * 程序化 PBR 贴图工厂：全部用 Canvas 生成，无外部资源。
 * 月壤 albedo / normal / roughness、太阳能电池格、MLI 褶皱粗糙度。
 */

export interface RegolithMaps {
  map: THREE.CanvasTexture
  normalMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
}

/** 月壤高度场（Float32Array），供法线推导 */
function buildHeightField(S: number, seed: number): Float32Array {
  const h = new Float32Array(S * S)
  const rng = mulberry32(seed)
  // 大尺度月海明暗斑块（低频）
  const blotchX: number[] = []
  const blotchY: number[] = []
  const blotchR: number[] = []
  const blotchV: number[] = []
  for (let i = 0; i < 26; i++) {
    blotchX.push(rng() * S)
    blotchY.push(rng() * S)
    blotchR.push(S * (0.05 + rng() * 0.16))
    blotchV.push((rng() - 0.5) * 0.5)
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // 平铺噪声：采样四角镜像坐标使纹理可无缝 repeat
      const u = x / S
      const v = y / S
      const nx = Math.cos(u * Math.PI * 2) * 2.2
      const ny = Math.sin(u * Math.PI * 2) * 2.2
      const nz = Math.cos(v * Math.PI * 2) * 2.2
      const nw = Math.sin(v * Math.PI * 2) * 2.2
      let hgt = fbm(nx + nz * 1.7 + seed, ny + nw * 1.7, 4) * 0.42
      hgt += fbm(nx * 3.1 - nw, ny * 3.1 + nz, 3) * 0.2
      hgt += valueNoise(u * 96 + seed * 3, v * 96) * 0.1 // 细颗粒
      hgt += valueNoise(u * 320, v * 320 + seed) * 0.05
      // 月海斑块
      for (let b = 0; b < blotchX.length; b++) {
        let dx = Math.abs(x - blotchX[b])
        let dy = Math.abs(y - blotchY[b])
        dx = Math.min(dx, S - dx)
        dy = Math.min(dy, S - dy)
        const d = Math.hypot(dx, dy)
        if (d < blotchR[b]) {
          const t = 1 - d / blotchR[b]
          hgt += blotchV[b] * t * t * (3 - 2 * t)
        }
      }
      h[y * S + x] = hgt
    }
  }
  return h
}

export function makeRegolithMaps(repeat: number, seed = 7, size = 1024): RegolithMaps {
  const S = size
  const height = buildHeightField(S, seed)
  const rng = mulberry32(seed * 31 + 5)

  // ---- albedo ----
  const ac = document.createElement('canvas')
  ac.width = S
  ac.height = S
  const actx = ac.getContext('2d')!
  const img = actx.createImageData(S, S)
  for (let i = 0; i < S * S; i++) {
    const h = height[i]
    // 基础月壤灰 + 高度染色（高地偏亮、低洼偏暗褐）
    const base = 0.56 + h * 0.34
    const warm = 0.94 + h * 0.1
    let r = base * 158
    let g = base * 153
    let b = base * 140 * warm
    // 微量色相抖动
    const j = (rng() - 0.5) * 10
    r += j
    g += j * 0.9
    b += j * 0.7
    img.data[i * 4] = Math.max(0, Math.min(255, r))
    img.data[i * 4 + 1] = Math.max(0, Math.min(255, g))
    img.data[i * 4 + 2] = Math.max(0, Math.min(255, b))
    img.data[i * 4 + 3] = 255
  }
  actx.putImageData(img, 0, 0)
  // 细小撞击亮点/暗点
  for (let i = 0; i < 900; i++) {
    const x = rng() * S
    const y = rng() * S
    const r = 0.5 + rng() * 2.2
    actx.fillStyle = rng() > 0.45 ? 'rgba(222,216,200,0.35)' : 'rgba(28,26,22,0.4)'
    actx.beginPath()
    actx.arc(x, y, r, 0, Math.PI * 2)
    actx.fill()
  }
  const map = new THREE.CanvasTexture(ac)
  map.wrapS = THREE.RepeatWrapping
  map.wrapT = THREE.RepeatWrapping
  map.repeat.set(repeat, repeat)
  map.colorSpace = THREE.SRGBColorSpace

  // ---- normal（Sobel 导数） ----
  const nc = document.createElement('canvas')
  nc.width = S
  nc.height = S
  const nctx = nc.getContext('2d')!
  const nimg = nctx.createImageData(S, S)
  const strength = 2.2
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S
      const xp = (x + 1) % S
      const ym = (y - 1 + S) % S
      const yp = (y + 1) % S
      const dx = (height[y * S + xp] - height[y * S + xm]) * strength
      const dy = (height[yp * S + x] - height[ym * S + x]) * strength
      const inv = 1 / Math.hypot(dx, dy, 1)
      const i = (y * S + x) * 4
      nimg.data[i] = (-dx * inv * 0.5 + 0.5) * 255
      nimg.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255
      nimg.data[i + 2] = inv * 255
      nimg.data[i + 3] = 255
    }
  }
  nctx.putImageData(nimg, 0, 0)
  const normalMap = new THREE.CanvasTexture(nc)
  normalMap.wrapS = THREE.RepeatWrapping
  normalMap.wrapT = THREE.RepeatWrapping
  normalMap.repeat.set(repeat, repeat)

  // ---- roughness（高处略光滑、洼地略粗糙 + 细颗粒） ----
  const rc = document.createElement('canvas')
  rc.width = S
  rc.height = S
  const rctx = rc.getContext('2d')!
  const rimg = rctx.createImageData(S, S)
  for (let i = 0; i < S * S; i++) {
    const h = height[i]
    const grain = valueNoise((i % S) * 0.11, Math.floor(i / S) * 0.11) * 0.06
    const rough = clamp01(0.94 - h * 0.1 + grain) * 255
    rimg.data[i * 4] = rough
    rimg.data[i * 4 + 1] = rough
    rimg.data[i * 4 + 2] = rough
    rimg.data[i * 4 + 3] = 255
  }
  rctx.putImageData(rimg, 0, 0)
  const roughnessMap = new THREE.CanvasTexture(rc)
  roughnessMap.wrapS = THREE.RepeatWrapping
  roughnessMap.wrapT = THREE.RepeatWrapping
  roughnessMap.repeat.set(repeat, repeat)

  return { map, normalMap, roughnessMap }
}

/** 太阳能电池板纹理（电池格 + 汇流线） */
export function makeSolarPanelTexture(): THREE.CanvasTexture {
  const S = 256
  const rng = mulberry32(66)
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#101c30'
  ctx.fillRect(0, 0, S, S)
  const COLS = 6
  const ROWS = 4
  const cw = S / COLS
  const ch = S / ROWS
  for (let gx = 0; gx < COLS; gx++) {
    for (let gy = 0; gy < ROWS; gy++) {
      const v = 0.85 + rng() * 0.3
      ctx.fillStyle = `rgb(${Math.floor(24 * v)},${Math.floor(48 * v)},${Math.floor(88 * v)})`
      ctx.fillRect(gx * cw + 1.5, gy * ch + 1.5, cw - 3, ch - 3)
      // 电池细栅线
      ctx.fillStyle = 'rgba(160,190,230,0.28)'
      for (let l = 1; l < 4; l++) {
        ctx.fillRect(gx * cw + 2, gy * ch + (l * ch) / 4, cw - 4, 0.6)
      }
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** MLI 金色薄膜褶皱（roughnessMap：褶皱噪声） */
export function makeCrinkleRoughness(): THREE.CanvasTexture {
  const S = 256
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(S, S)
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S
      const v = y / S
      // 拉伸的褶皱条带
      const n =
        fbm(Math.cos(u * 6.28) * 1.5 + v * 14, Math.sin(u * 6.28) * 1.5, 3) * 0.5 +
        valueNoise(u * 60, v * 24) * 0.24
      const rough = clamp01(0.42 + n * 0.55) * 255
      const i = (y * S + x) * 4
      img.data[i] = rough
      img.data[i + 1] = rough
      img.data[i + 2] = rough
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}
