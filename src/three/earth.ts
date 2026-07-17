import * as THREE from 'three'
import { mulberry32, clamp01 } from './utils'
import { mkm } from './materials'

export interface EarthBundle {
  group: THREE.Group
  /** 世界坐标下的地球位置（镜阵 / 天线 / 轨道弧的方向基准） */
  worldPosition: THREE.Vector3
  update: (dt: number, cameraPos: THREE.Vector3, phaseLerp: Float32Array) => void
}

/**
 * 地球挂在东北偏东低空（仰角约 12°），保证默认相机构图（位于西南侧）
 * 总能把地球收入画面上方，形成「地出」感。视觉直径约 12°（夸张化处理）。
 */
const EARTH_DIR = new THREE.Vector3(0.72, 0.34, 0.55).normalize()
const EARTH_DIST = 22000
const EARTH_RADIUS = 1200

/** 程序化地球纹理：海洋蓝 + 大陆 + 云层 */
function makeEarthTexture(): { map: THREE.CanvasTexture; clouds: THREE.CanvasTexture } {
  const W = 1024
  const H = 512
  const rng = mulberry32(19690720)

  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  const ocean = ctx.createLinearGradient(0, 0, 0, H)
  ocean.addColorStop(0, '#1d4278')
  ocean.addColorStop(0.5, '#2a5dab')
  ocean.addColorStop(1, '#182f5a')
  ctx.fillStyle = ocean
  ctx.fillRect(0, 0, W, H)

  const continents = 9
  for (let i = 0; i < continents; i++) {
    let x = rng() * W
    let y = H * 0.18 + rng() * H * 0.64
    const blobs = 26 + Math.floor(rng() * 22)
    const baseR = 18 + rng() * 42
    for (let b = 0; b < blobs; b++) {
      const r = baseR * (0.45 + rng() * 0.8)
      const shade = 96 + Math.floor(rng() * 64)
      ctx.fillStyle = `rgba(${shade + 30},${shade + 26},${shade - 8},0.92)`
      ctx.beginPath()
      ctx.ellipse(x, y, r * (0.8 + rng() * 0.7), r * (0.55 + rng() * 0.5), rng() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
      x += (rng() - 0.5) * baseR * 2.2
      y += (rng() - 0.5) * baseR * 1.4
      y = Math.max(H * 0.08, Math.min(H * 0.92, y))
    }
  }

  const iceN = ctx.createLinearGradient(0, 0, 0, H * 0.14)
  iceN.addColorStop(0, 'rgba(235,242,250,0.95)')
  iceN.addColorStop(1, 'rgba(235,242,250,0)')
  ctx.fillStyle = iceN
  ctx.fillRect(0, 0, W, H * 0.14)
  const iceS = ctx.createLinearGradient(0, H, 0, H * 0.86)
  iceS.addColorStop(0, 'rgba(235,242,250,0.9)')
  iceS.addColorStop(1, 'rgba(235,242,250,0)')
  ctx.fillStyle = iceS
  ctx.fillRect(0, H * 0.86, W, H * 0.14)

  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4

  const cc = document.createElement('canvas')
  cc.width = W
  cc.height = H
  const cctx = cc.getContext('2d')!
  cctx.clearRect(0, 0, W, H)
  for (let i = 0; i < 110; i++) {
    const x = rng() * W
    const y = H * 0.1 + rng() * H * 0.8
    const r = 24 + rng() * 70
    const g = cctx.createRadialGradient(x, y, 0, x, y, r)
    const a = 0.14 + rng() * 0.32
    g.addColorStop(0, `rgba(255,255,255,${a})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    cctx.fillStyle = g
    cctx.beginPath()
    cctx.ellipse(x, y, r * (1.4 + rng()), r * (0.4 + rng() * 0.3), rng() * Math.PI, 0, Math.PI * 2)
    cctx.fill()
  }
  const clouds = new THREE.CanvasTexture(cc)
  clouds.colorSpace = THREE.SRGBColorSpace

  return { map, clouds }
}

/** 柔和光晕 sprite */
function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  g.addColorStop(0, 'rgba(150,190,255,0.6)')
  g.addColorStop(0.4, 'rgba(120,160,235,0.2)')
  g.addColorStop(1, 'rgba(90,130,220,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function createEarth(): EarthBundle {
  const group = new THREE.Group()
  const worldPosition = EARTH_DIR.clone().multiplyScalar(EARTH_DIST)
  const radius = EARTH_RADIUS

  const { map, clouds } = makeEarthTexture()

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 32),
    mkm({
      map,
      roughness: 0.85,
      metalness: 0,
      emissive: new THREE.Color('#22407a'),
      emissiveMap: map,
      emissiveIntensity: 0.5,
      fog: false,
    }),
  )
  group.add(sphere)

  const cloudMesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.012, 48, 32),
    mkm({
      map: clouds,
      transparent: true,
      opacity: 0.9,
      roughness: 1,
      metalness: 0,
      depthWrite: false,
      fog: false,
    }),
  )
  group.add(cloudMesh)

  // 大气边缘辉光（背面壳）
  const rim = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.05, 48, 32),
    new THREE.MeshBasicMaterial({
      color: '#7fb0ee',
      transparent: true,
      opacity: 0.22,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  )
  group.add(rim)

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeGlowTexture(),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  )
  glow.scale.setScalar(radius * 4.2)
  group.add(glow)

  group.position.copy(worldPosition)
  group.renderOrder = -5

  const baseGlow = 0.7

  const update = (dt: number, _cameraPos: THREE.Vector3, phaseLerp: Float32Array) => {
    sphere.rotation.y += dt * 0.004
    cloudMesh.rotation.y += dt * 0.006
    // P0 时地球更醒目
    const boost = 1 + clamp01(phaseLerp[0] * 1.3)
    ;(glow.material as THREE.SpriteMaterial).opacity = baseGlow * boost
    ;(sphere.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5 * boost
  }

  return { group, worldPosition, update }
}
