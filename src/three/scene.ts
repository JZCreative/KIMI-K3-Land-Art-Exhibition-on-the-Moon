import * as THREE from 'three'
import { mulberry32 } from './utils'
import { setSoftwareMode } from './materials'

export interface SceneBundle {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  sun: THREE.DirectionalLight
  /** 世界单位下的太阳方向（归一化，从地表指向太阳） */
  sunDir: THREE.Vector3
  /** 是否为软件渲染（SwiftShader/llvmpipe）：据此降级阴影/MSAA/后处理 */
  software: boolean
  dispose: () => void
}

/** 生成星点 sprite 纹理（柔和圆点） */
function makeStarSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 32
  c.height = 32
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 32, 32)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createStarField(
  count: number,
  radius: number,
  size: number,
  band?: { normal: THREE.Vector3; thickness: number },
): THREE.Points {
  const rng = mulberry32(band ? 20291 : 1969)
  const pos = new Float32Array(count * 3)
  const col = new Float32Array(count * 3)
  const tmp = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    let y = rng() * 2 - 1
    if (y < -0.05) y = -0.05 + rng() * 0.05
    const theta = rng() * Math.PI * 2
    const rxz = Math.sqrt(Math.max(0, 1 - y * y))
    tmp.set(Math.cos(theta) * rxz, y, Math.sin(theta) * rxz)
    if (band) {
      // 银河带：把点压向带平面
      const d = tmp.dot(band.normal)
      tmp.addScaledVector(band.normal, -d * (1 - band.thickness * rng()))
      tmp.normalize()
    }
    pos[i * 3] = tmp.x * radius
    pos[i * 3 + 1] = tmp.y * radius
    pos[i * 3 + 2] = tmp.z * radius
    const b = 0.4 + rng() * 0.6
    const warm = rng()
    col[i * 3] = b * (warm > 0.85 ? 1 : band ? 0.82 : 0.95)
    col[i * 3 + 1] = b * (band ? 0.88 : 0.96)
    col[i * 3 + 2] = b * (warm < 0.12 || band ? 1 : 0.92)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const mat = new THREE.PointsMaterial({
    size,
    sizeAttenuation: true,
    map: makeStarSprite(),
    vertexColors: true,
    transparent: true,
    opacity: band ? 0.5 : 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = -10
  return points
}

export function createScene(canvas: HTMLCanvasElement): SceneBundle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  // 软件渲染检测（SwiftShader / llvmpipe）：这些环境每帧填充成本是硬件的数百倍，
  // 必须关掉阴影与 MSAA 才能保持可交互/可截图
  const glCtx = renderer.getContext()
  const dbgInfo = glCtx.getExtension('WEBGL_debug_renderer_info')
  const rendererName = dbgInfo
    ? String(glCtx.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL))
    : ''
  const software = /swiftshader|llvmpipe|softpipe|software/i.test(rendererName)
  setSoftwareMode(software)

  renderer.setPixelRatio(software ? 0.5 : Math.min(window.devicePixelRatio, 1.5))
  // 关闭着色器错误检查：每次 compile/link 的 infoLog 查询都是一次同步 IPC，
  // 在 SwiftShader 下会强制等待渲染队列清空（首次渲染 stall 的主要成分）
  renderer.debug.checkShaderErrors = false
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.25
  renderer.shadowMap.enabled = !software
  renderer.shadowMap.type = THREE.PCFShadowMap
  // 场景大体静止：阴影贴图不需要每帧重算（主循环按 45 帧间隔刷新）
  renderer.shadowMap.autoUpdate = false
  // 累积统计整帧（含后处理各 pass），供 __lxPerf 读取
  renderer.info.autoReset = false

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#07070a')
  // 极淡「尘雾」：远景融入深空，隐藏地形边缘，营造微缩模型景深
  scene.fog = new THREE.FogExp2('#07070a', 0.00005)

  // 星空 + 银河带
  scene.add(createStarField(5200, 52000, 90))
  scene.add(
    createStarField(2600, 48000, 150, {
      normal: new THREE.Vector3(0.42, 0.75, -0.5).normalize(),
      thickness: 0.22,
    }),
  )

  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 120000)
  camera.position.set(-5200, 2600, -4600)

  // 太阳：低角度强烈平行光（唯一投影光源）
  const sunDir = new THREE.Vector3(0.52, 0.46, 0.72).normalize()
  const sun = new THREE.DirectionalLight('#fff3e2', 3.6)
  sun.position.copy(sunDir).multiplyScalar(6000)
  sun.castShadow = !software
  sun.shadow.mapSize.set(2048, 2048)
  const sc = sun.shadow.camera
  sc.left = -2600
  sc.right = 2600
  sc.top = 2600
  sc.bottom = -2600
  sc.near = 500
  sc.far = 14000
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 1.6
  scene.add(sun)
  scene.add(sun.target)

  // 极弱环境光
  const ambient = new THREE.AmbientLight('#2a2d38', 0.6)
  scene.add(ambient)

  // 地球反照补光（来自地球方向的淡蓝半球光）
  const earthshine = new THREE.HemisphereLight('#4a70a8', '#101014', 0.5)
  earthshine.position.set(8000, 2400, 6000)
  scene.add(earthshine)

  const dispose = () => {
    // 注意：不要调用 forceContextLoss——React StrictMode 会在同一 canvas 上
    // 卸载并重建渲染器，丢失的 context 会导致第二次创建得到全黑画面。
    renderer.dispose()
  }

  return { renderer, scene, camera, sun, sunDir, software, dispose }
}
