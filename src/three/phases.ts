import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { ArtworkId } from '../data/exhibition'
import { ARTWORKS } from '../data/exhibition'
import { terrainHeight } from './terrain'
import { makeCrinkleRoughness, makeSolarPanelTexture } from './textures'
import { mkm } from './materials'
import { mulberry32, clamp01, easeOutCubic } from './utils'

export interface PhasesBundle {
  /** 每帧驱动：lerp 为 5 个阶段的插值系数（总和 1） */
  update: (dt: number, time: number, lerp: Float32Array) => void
  /** 各艺术品建造进度 0-1 */
  construction: Record<ArtworkId, number>
  /** P4 强度 */
  readonly p4: number
}

/** 各艺术品在 P3 内的建造窗口（起点错开） */
const BUILD_WINDOWS: Record<ArtworkId, [number, number]> = {
  'earthrise-ring': [0.0, 0.78],
  'dark-spiral': [0.08, 0.95],
  'heliostat-terraces': [0.18, 0.88],
  'he3-grid': [0.32, 1.0],
  'dust-meridian': [0.1, 0.6],
  'echo-array': [0.24, 0.82],
}

interface FadeItem {
  mat: THREE.Material & { opacity: number }
  obj: THREE.Object3D
  /** 可见的阶段区间与淡入淡出曲线 */
  alpha: (l: Float32Array, time: number) => number
}

export function createPhases(scene: THREE.Scene, earthPos: THREE.Vector3): PhasesBundle {
  const fadeItems: FadeItem[] = []
  const rng = mulberry32(555)
  // 共享程序化贴图：MLI 褶皱粗糙度 + 太阳能电池格
  const crinkleTex = makeCrinkleRoughness()
  const solarTex = makeSolarPanelTexture()

  const addFade = (
    obj: THREE.Object3D,
    mat: THREE.Material & { opacity: number },
    alpha: (l: Float32Array, time: number) => number,
  ) => {
    mat.transparent = true
    mat.opacity = 0
    fadeItems.push({ obj, mat, alpha })
  }

  /* ---------- P0-P1：转移轨道弧 + 载荷光点 ---------- */
  const orbitGroup = new THREE.Group()
  scene.add(orbitGroup)

  const landPoint = new THREE.Vector3(150, terrainHeight(150, 130) + 4, 130)
  const startPoint = earthPos.clone().multiplyScalar(0.62)
  const mid1 = startPoint.clone().lerp(landPoint, 0.35).add(new THREE.Vector3(-3200, 2600, 1800))
  const mid2 = startPoint.clone().lerp(landPoint, 0.75).add(new THREE.Vector3(-900, 900, 500))
  const orbitCurve = new THREE.CatmullRomCurve3([startPoint, mid1, mid2, landPoint])

  const orbitPts = orbitCurve.getPoints(160)
  const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts)
  const orbitMat = new THREE.LineDashedMaterial({
    color: new THREE.Color(1.2, 1.8, 3.0),
    dashSize: 260,
    gapSize: 180,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  })
  const orbitLine = new THREE.Line(orbitGeo, orbitMat)
  orbitLine.computeLineDistances()
  orbitGroup.add(orbitLine)

  // 沿线移动的载荷光点
  const PAYLOADS = 6
  const payloadPos = new Float32Array(PAYLOADS * 3)
  const payloadGeo = new THREE.BufferGeometry()
  payloadGeo.setAttribute('position', new THREE.BufferAttribute(payloadPos, 3))
  const payloadMat = new THREE.PointsMaterial({
    color: new THREE.Color(2.6, 2.0, 1.2),
    size: 220,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  })
  const payloadPoints = new THREE.Points(payloadGeo, payloadMat)
  payloadPoints.frustumCulled = false
  orbitGroup.add(payloadPoints)

  /* ---------- P0-P2：勘察标记旗 + 测绘网格 ---------- */
  const surveyGroup = new THREE.Group()
  scene.add(surveyGroup)

  const flagPoleGeos: THREE.BufferGeometry[] = []
  const flagClothGeos: THREE.BufferGeometry[] = []
  const FLAG_COUNT = 56
  for (let i = 0; i < FLAG_COUNT; i++) {
    const x = (rng() - 0.5) * 3800
    const z = (rng() - 0.5) * 3800
    const y = terrainHeight(x, z)
    const pole = new THREE.CylinderGeometry(0.07, 0.07, 4.2, 4)
    pole.translate(x, y + 2.1, z)
    flagPoleGeos.push(pole)
    const cloth = new THREE.PlaneGeometry(1.5, 0.95)
    cloth.translate(0.82, 0, 0)
    cloth.rotateY(rng() * Math.PI * 2)
    cloth.translate(x, y + 3.6, z)
    flagClothGeos.push(cloth)
  }
  const poleMerged = mergeGeometries(flagPoleGeos)!
  flagPoleGeos.forEach((g) => g.dispose())
  const poleMat = new THREE.MeshBasicMaterial({ color: '#b0ab9e' })
  addFade(surveyGroup, poleMat, (l) => clamp01(l[0] + l[1] + l[2]) * 0.9)
  const poles = new THREE.Mesh(poleMerged, poleMat)
  surveyGroup.add(poles)

  const clothMerged = mergeGeometries(flagClothGeos)!
  flagClothGeos.forEach((g) => g.dispose())
  // HDR 琥珀旗面：bloom 拾取后形成发光旗标阵
  const clothMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.25, 0.5), side: THREE.DoubleSide, fog: false })
  addFade(surveyGroup, clothMat, (l) => clamp01(l[0] + l[1] + l[2]))
  const cloths = new THREE.Mesh(clothMerged, clothMat)
  surveyGroup.add(cloths)

  // 测绘激光网格（覆盖整个展区，更密更亮）
  const gridLines: THREE.Vector3[] = []
  const GRID_N = 16
  for (let i = 0; i <= GRID_N; i++) {
    const c = -2000 + (i / GRID_N) * 4000
    gridLines.push(new THREE.Vector3(c, 0, -2000), new THREE.Vector3(c, 0, 2000))
    gridLines.push(new THREE.Vector3(-2000, 0, c), new THREE.Vector3(2000, 0, c))
  }
  const gridGeo = new THREE.BufferGeometry().setFromPoints(gridLines)
  const gridMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(1.7, 1.15, 0.45),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  })
  addFade(surveyGroup, gridMat, (l) => clamp01(l[0] + l[1]) * 0.34 + l[2] * 0.1)
  const grid = new THREE.LineSegments(gridGeo, gridMat)
  grid.position.y = 3
  surveyGroup.add(grid)

  /* ---------- P2：着陆器 ×3 + 灼烧垫 + rover + 设备区 ---------- */
  const landerGroup = new THREE.Group()
  scene.add(landerGroup)

  interface Lander {
    group: THREE.Group
    mats: THREE.MeshStandardMaterial[]
    baseY: number
    delay: number
  }
  const landers: Lander[] = []

  function buildLander(): { group: THREE.Group; mats: THREE.MeshStandardMaterial[] } {
    const g = new THREE.Group()
    const mats: THREE.MeshStandardMaterial[] = []
    const bodyMat = mkm({ color: '#b9b4a6', metalness: 0.55, roughness: 0.4 })
    // MLI 多层隔热金膜：金属度拉满 + 褶皱粗糙度贴图，靠 PMREM 环境反射出金
    const goldMat = mkm({
      color: '#d8a94e',
      metalness: 1.0,
      roughness: 0.62,
      roughnessMap: crinkleTex,
      envMapIntensity: 1.15,
    })
    const darkMat = mkm({ color: '#3a3833', metalness: 0.4, roughness: 0.6 })
    mats.push(bodyMat, goldMat, darkMat)

    const body = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.1, 5.2, 8), bodyMat)
    body.position.y = 5.4
    body.castShadow = true
    g.add(body)
    const foil = new THREE.Mesh(new THREE.CylinderGeometry(4.15, 4.3, 1.8, 8), goldMat)
    foil.position.y = 3.4
    g.add(foil)
    const cabin = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 2.6, 8), bodyMat)
    cabin.position.y = 9.2
    cabin.castShadow = true
    g.add(cabin)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 5.4, 5), darkMat)
      leg.position.set(Math.cos(a) * 4.6, 2.4, Math.sin(a) * 4.6)
      leg.rotation.z = Math.cos(a) * 0.62
      leg.rotation.x = -Math.sin(a) * 0.62
      g.add(leg)
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.4, 8), darkMat)
      foot.position.set(Math.cos(a) * 6.1, 0.25, Math.sin(a) * 6.1)
      g.add(foot)
    }
    const nozzle = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.2, 8, 1, true), darkMat)
    nozzle.rotation.x = Math.PI
    nozzle.position.y = 2.2
    g.add(nozzle)
    return { group: g, mats }
  }

  const landerSpots: [number, number][] = [
    [150, 130],
    [330, -40],
    [-30, 330],
  ]
  for (let i = 0; i < 3; i++) {
    const { group, mats } = buildLander()
    const [x, z] = landerSpots[i]
    const y = terrainHeight(x, z)
    group.position.set(x, y - 11, z)
    group.scale.setScalar(0.001)
    group.visible = false
    landerGroup.add(group)
    landers.push({ group, mats, baseY: y, delay: i * 0.18 })

    // 灼烧垫
    const scorchMat = new THREE.MeshBasicMaterial({
      color: '#141210',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(16 + rng() * 6, 20), scorchMat)
    scorch.rotation.x = -Math.PI / 2
    scorch.rotation.z = rng() * Math.PI
    scorch.scale.set(1, 0.7 + rng() * 0.5, 1)
    scorch.position.set(x, y + 0.6, z)
    fadeItems.push({
      obj: scorch,
      mat: scorchMat,
      alpha: (l) => l[2] * 0.55 + l[3] * 0.45 + l[4] * 0.4,
    })
    scene.add(scorch)
  }

  // rover 工厂 ×3 台（各自巡游路径）
  interface Rover {
    group: THREE.Group
    mats: (THREE.MeshStandardMaterial | THREE.MeshBasicMaterial)[]
    cx: number
    cz: number
    rx: number
    rz: number
    speed: number
    phase: number
  }
  const rovers: Rover[] = []

  function buildRover(): { group: THREE.Group; mats: (THREE.MeshStandardMaterial | THREE.MeshBasicMaterial)[] } {
    const g = new THREE.Group()
    const mats: (THREE.MeshStandardMaterial | THREE.MeshBasicMaterial)[] = []
    // rover 白漆机身（真实巡视器都是白/金配色）
    const bodyMat = mkm({ color: '#e8e6e0', metalness: 0.2, roughness: 0.5 })
    const wheelMat = mkm({ color: '#4a463f', roughness: 0.9 })
    const panelMat = mkm({
      color: '#ffffff',
      map: solarTex,
      metalness: 0.7,
      roughness: 0.32,
      envMapIntensity: 1.2,
    })
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.8, 1.1), fog: false })
    mats.push(bodyMat, wheelMat, panelMat)
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 2.2), bodyMat)
    body.position.y = 1.5
    body.castShadow = true
    g.add(body)
    const panel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 2.5), panelMat)
    panel.position.y = 2.35
    g.add(panel)
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? 1 : -1
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 10), wheelMat)
      wheel.rotation.z = Math.PI / 2
      wheel.position.set((Math.floor(i / 2) - 1) * 1.35, 0.55, side * 1.25)
      g.add(wheel)
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.6, 5), bodyMat)
    mast.position.set(-1.2, 3, 0)
    g.add(mast)
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.3), panelMat)
    eye.position.set(-1.2, 3.8, 0)
    g.add(eye)
    // 车头灯
    const headlamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 5), lampMat)
    headlamp.position.set(1.7, 1.4, 0)
    g.add(headlamp)
    return { group: g, mats }
  }

  const roverSpecs = [
    { cx: 150, cz: 130, rx: 520, rz: 480, speed: 0.06, phase: 0 },
    { cx: -450, cz: -350, rx: 640, rz: 560, speed: 0.042, phase: 2.1 },
    { cx: 350, cz: 450, rx: 560, rz: 620, speed: 0.05, phase: 4.2 },
  ]
  for (const spec of roverSpecs) {
    const { group, mats } = buildRover()
    group.visible = false
    scene.add(group)
    rovers.push({ group, mats, ...spec })
  }

  // 设备堆放区（集装箱堆场 + 线缆盘 + 料箱）
  const depotGroup = new THREE.Group()
  scene.add(depotGroup)
  const depotMats: THREE.MeshStandardMaterial[] = []
  {
    const crateMat = mkm({ color: '#8a8578', roughness: 0.7, metalness: 0.2 })
    const drumMat = mkm({ color: '#a8683a', roughness: 0.6, metalness: 0.3 })
    const contMat = mkm({ color: '#7c6f52', roughness: 0.65, metalness: 0.35 })
    const contMat2 = mkm({ color: '#5d6a72', roughness: 0.6, metalness: 0.4 })
    const contMat3 = mkm({ color: '#8a4a38', roughness: 0.58, metalness: 0.35 })
    depotMats.push(crateMat, drumMat, contMat, contMat2, contMat3)
    // 集装箱阵列（含叠放，三色混排）
    for (let i = 0; i < 14; i++) {
      const x = -40 + (rng() - 0.5) * 110
      const z = -170 + (rng() - 0.5) * 80
      const y = terrainHeight(x, z)
      const pick = i % 3 === 0 ? contMat : i % 3 === 1 ? contMat2 : contMat3
      const box = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.6, 2.6), pick)
      box.position.set(x, y + 1.3, z)
      box.rotation.y = (rng() - 0.5) * 0.5 + (rng() > 0.5 ? Math.PI / 2 : 0)
      box.castShadow = true
      depotGroup.add(box)
      if (i % 3 === 0) {
        const top = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.6, 2.6), rng() > 0.5 ? contMat2 : contMat3)
        top.position.set(x, y + 3.95, z)
        top.rotation.y = box.rotation.y + (rng() - 0.5) * 0.2
        top.castShadow = true
        depotGroup.add(top)
      }
    }
    for (let i = 0; i < 18; i++) {
      const x = -40 + (rng() - 0.5) * 100
      const z = -170 + (rng() - 0.5) * 75
      const y = terrainHeight(x, z)
      const s = 1.6 + rng() * 2.2
      const crate = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.8, s), crateMat)
      crate.position.set(x, y + s * 0.4, z)
      crate.rotation.y = rng() * Math.PI
      crate.castShadow = true
      depotGroup.add(crate)
    }
    for (let i = 0; i < 8; i++) {
      const x = -40 + (rng() - 0.5) * 90
      const z = -170 + (rng() - 0.5) * 65
      const y = terrainHeight(x, z)
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.2, 10), drumMat)
      drum.position.set(x, y + 1.1, z)
      drum.castShadow = true
      depotGroup.add(drum)
    }
    // 线缆盘
    for (let i = 0; i < 5; i++) {
      const x = -40 + (rng() - 0.5) * 90
      const z = -170 + (rng() - 0.5) * 60
      const y = terrainHeight(x, z)
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 1.2, 14), drumMat)
      reel.rotation.z = Math.PI / 2
      reel.position.set(x, y + 1.6, z)
      reel.castShadow = true
      depotGroup.add(reel)
    }
  }
  depotGroup.visible = false

  // 太阳能板阵 + 泛光灯杆 + 居住舱（P2 起）
  const propsGroup = new THREE.Group()
  scene.add(propsGroup)
  const propsMats: THREE.MeshStandardMaterial[] = []
  const floodLampMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 2.1, 1.4),
    transparent: true,
    opacity: 0,
    fog: false,
  })
  const floodGlowMat = new THREE.MeshBasicMaterial({
    color: '#ffe9c0',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  // 光柱尘埃（update 中驱动漂浮）
  let motePoints: THREE.Points | null = null
  let moteMat: THREE.PointsMaterial | null = null
  let moteBase: Float32Array | null = null
  let motePhase: Float32Array | null = null
  {
    const panelMat = mkm({
      color: '#ffffff',
      map: solarTex,
      metalness: 0.7,
      roughness: 0.3,
      envMapIntensity: 1.3,
    })
    const frameMat = mkm({ color: '#6b665b', roughness: 0.7, metalness: 0.4 })
    const habMat = mkm({ color: '#c9c4b8', metalness: 0.5, roughness: 0.4 })
    propsMats.push(panelMat, frameMat, habMat)

    // 太阳能板阵 4×6（InstancedMesh）
    const panelGeo = new THREE.BoxGeometry(7, 0.25, 4.5)
    const panels = new THREE.InstancedMesh(panelGeo, panelMat, 24)
    const legGeos: THREE.BufferGeometry[] = []
    const dummy = new THREE.Object3D()
    let pi = 0
    for (let gx = 0; gx < 6; gx++) {
      for (let gz = 0; gz < 4; gz++) {
        const x = 420 + gx * 9.5
        const z = -260 + gz * 6.5
        const y = terrainHeight(x, z)
        dummy.position.set(x, y + 2.2, z)
        dummy.rotation.set(-0.42, 0, 0)
        dummy.updateMatrix()
        panels.setMatrixAt(pi++, dummy.matrix)
        const leg = new THREE.CylinderGeometry(0.12, 0.16, 2.4, 4)
        leg.translate(x, y + 1.1, z)
        legGeos.push(leg)
      }
    }
    panels.castShadow = true
    propsGroup.add(panels)
    const legsMerged = mergeGeometries(legGeos)!
    legGeos.forEach((g) => g.dispose())
    propsGroup.add(new THREE.Mesh(legsMerged, frameMat))

    // 泛光灯杆 ×6（着陆区与设备区周边）
    const floodSpots: [number, number][] = [
      [90, 60], [260, 200], [-120, 250], [-140, -110], [80, -280], [330, -60],
    ]
    for (const [x, z] of floodSpots) {
      const y = terrainHeight(x, z)
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 11, 6), frameMat)
      pole.position.set(x, y + 5.5, z)
      pole.castShadow = true
      propsGroup.add(pole)
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), floodLampMat)
      lamp.position.set(x, y + 11.2, z)
      propsGroup.add(lamp)
      const glow = new THREE.Mesh(new THREE.CircleGeometry(26, 20), floodGlowMat)
      glow.rotation.x = -Math.PI / 2
      glow.position.set(x, y + 0.5, z)
      propsGroup.add(glow)
    }

    // 居住舱 ×2
    for (const [x, z, ry] of [[-160, 40, 0.4], [-195, 85, -0.3]] as const) {
      const y = terrainHeight(x, z)
      const hab = new THREE.Mesh(new THREE.CapsuleGeometry(2.6, 5.5, 6, 12), habMat)
      hab.rotation.z = Math.PI / 2
      hab.rotation.y = ry
      hab.position.set(x, y + 3.1, z)
      hab.castShadow = true
      propsGroup.add(hab)
      const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.9, 2.4), fog: false })
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.1), winMat)
      win.position.set(x + Math.cos(ry) * 2.2, y + 3.4, z + Math.sin(ry) * 2.2)
      win.rotation.y = -ry + Math.PI / 2
      propsGroup.add(win)
    }

    // 电力线缆（贴地蛇形松弛：着陆器↔设备区↔太阳能阵↔居住舱）
    const cableMat = mkm({ color: '#211e1a', roughness: 0.85, metalness: 0.15 })
    propsMats.push(cableMat)
    const cableRuns: [number, number, number, number][] = [
      [150, 130, -40, -170],
      [330, -40, 430, -250],
      [-30, 330, -165, 45],
    ]
    for (let ci = 0; ci < cableRuns.length; ci++) {
      const [ax, az, bx, bz] = cableRuns[ci]
      const pts: THREE.Vector3[] = []
      const N = 26
      const dx = bx - ax
      const dz = bz - az
      const len = Math.hypot(dx, dz)
      const px = -dz / len
      const pz = dx / len
      for (let i = 0; i <= N; i++) {
        const t = i / N
        const wob = Math.sin(t * Math.PI * 3 + ci * 1.7) * 5.5 * Math.sin(t * Math.PI)
        const x = ax + dx * t + px * wob
        const z = az + dz * t + pz * wob
        pts.push(new THREE.Vector3(x, terrainHeight(x, z) + 0.22, z))
      }
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.22, 5, false),
        cableMat,
      )
      tube.castShadow = true
      propsGroup.add(tube)
    }

    // 泛光灯光柱里的漂浮尘埃
    {
      const MOTES = 30
      const total = floodSpots.length * MOTES
      const mPos = new Float32Array(total * 3)
      moteBase = new Float32Array(total * 3)
      motePhase = new Float32Array(total * 2)
      let mi = 0
      for (const [fx, fz] of floodSpots) {
        const fy = terrainHeight(fx, fz)
        for (let k = 0; k < MOTES; k++) {
          const r = rng() * 6.5
          const a = rng() * Math.PI * 2
          moteBase[mi * 3] = fx + Math.cos(a) * r
          moteBase[mi * 3 + 1] = fy + 0.8 + rng() * 9.6
          moteBase[mi * 3 + 2] = fz + Math.sin(a) * r
          mPos.set(moteBase.subarray(mi * 3, mi * 3 + 3), mi * 3)
          motePhase[mi * 2] = rng() * Math.PI * 2
          motePhase[mi * 2 + 1] = rng() * Math.PI * 2
          mi++
        }
      }
      const moteGeo = new THREE.BufferGeometry()
      moteGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3))
      moteMat = new THREE.PointsMaterial({
        color: '#ffd9a8',
        size: 0.85,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
      motePoints = new THREE.Points(moteGeo, moteMat)
      motePoints.frustumCulled = false
      propsGroup.add(motePoints)
    }
  }
  propsGroup.visible = false

  /* ---------- P4：信标灯 + 参观舱 + 旗帜 ---------- */
  const BEACONS = 48
  const beaconGeo = new THREE.SphereGeometry(1.6, 8, 6)
  const beaconMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 1.25, 0.55),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const beacons = new THREE.InstancedMesh(beaconGeo, beaconMat, BEACONS)
  {
    const dummy = new THREE.Object3D()
    const beaconPath: [number, number][] = [[150, 130]]
    for (const a of ARTWORKS) beaconPath.push([a.position.x, a.position.z])
    beaconPath.push([150, 130])
    for (let i = 0; i < BEACONS; i++) {
      // 沿展线环线分布
      const t = i / BEACONS
      const seg = Math.floor(t * beaconPath.length)
      const next = (seg + 1) % beaconPath.length
      const f = t * beaconPath.length - seg
      const x = beaconPath[seg][0] * (1 - f) + beaconPath[next][0] * f + (rng() - 0.5) * 60
      const z = beaconPath[seg][1] * (1 - f) + beaconPath[next][1] * f + (rng() - 0.5) * 60
      dummy.position.set(x, terrainHeight(x, z) + 3.2, z)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      beacons.setMatrixAt(i, dummy.matrix)
    }
  }
  scene.add(beacons)

  // 参观舱
  const podMat = mkm({ color: '#cfccc2', metalness: 0.6, roughness: 0.3 })
  const pod = new THREE.Group()
  {
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(3.4, 6, 6, 12), podMat)
    hull.rotation.z = Math.PI / 2
    hull.position.y = 4.2
    hull.castShadow = true
    pod.add(hull)
    const winMat = mkm({
      color: '#1c2c44',
      metalness: 0.9,
      roughness: 0.15,
      emissive: new THREE.Color('#28425f'),
      emissiveIntensity: 0.4,
    })
    const win = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.45, 1.4, 12, 1, true), winMat)
    win.rotation.z = Math.PI / 2
    win.position.y = 4.2
    pod.add(win)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 3.4, 5), podMat)
      leg.position.set(Math.cos(a) * 3.4, 1.5, Math.sin(a) * 3.4)
      leg.rotation.z = Math.cos(a) * 0.5
      leg.rotation.x = -Math.sin(a) * 0.5
      pod.add(leg)
    }
  }
  pod.position.set(520, terrainHeight(520, 460), 460)
  pod.visible = false
  scene.add(pod)

  // 参观舱周边的脚印点阵（P4：游客月面行走痕迹）
  const footGeo = new THREE.CircleGeometry(0.4, 8)
  footGeo.rotateX(-Math.PI / 2)
  footGeo.scale(0.72, 1, 1.65)
  const footMat = new THREE.MeshBasicMaterial({
    color: '#2c2924',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const FOOTPRINTS = 220
  const feet = new THREE.InstancedMesh(footGeo, footMat, FOOTPRINTS)
  {
    const dummy = new THREE.Object3D()
    const footRng = mulberry32(909)
    // 三条行走路径：参观舱 → 展区中心方向的两条漫游线 + 绕舱一圈
    let fi = 0
    for (let path = 0; path < 3 && fi < FOOTPRINTS; path++) {
      let hx = 520 + (path - 1) * 6
      let hz = 460 + (path % 2) * 8
      let heading = path === 2 ? footRng() * Math.PI * 2 : Math.atan2(150 - hx, 130 - hz)
      const steps = path === 2 ? 60 : 80
      for (let i = 0; i < steps && fi < FOOTPRINTS; i++) {
        heading += (footRng() - 0.5) * (path === 2 ? 0.42 : 0.22)
        hx += Math.sin(heading) * 1.05
        hz += Math.cos(heading) * 1.05
        const side = (i % 2 === 0 ? 1 : -1) * 0.36
        const x = hx + Math.cos(heading) * side
        const z = hz - Math.sin(heading) * side
        dummy.position.set(x, terrainHeight(x, z) + 0.07, z)
        dummy.rotation.set(0, heading, 0)
        dummy.updateMatrix()
        feet.setMatrixAt(fi++, dummy.matrix)
      }
    }
  }
  addFade(feet, footMat, (l) => clamp01((l[4] - 0.1) * 1.6) * 0.5)
  scene.add(feet)

  // 开幕旗帜（展品旁的小旗）
  const pennantMat = new THREE.MeshBasicMaterial({
    color: '#d8a24a',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
  })
  const pennantGroup = new THREE.Group()
  for (const a of ARTWORKS) {
    const x = a.position.x + a.footprint * 0.55
    const z = a.position.z + a.footprint * 0.35
    const y = terrainHeight(x, z)
    const poleM = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 7, 5), podMat)
    poleM.position.set(x, y + 3.5, z)
    pennantGroup.add(poleM)
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2), pennantMat)
    flag.position.set(x + 1.8, y + 5.8, z)
    pennantGroup.add(flag)
  }
  pennantGroup.visible = false
  scene.add(pennantGroup)

  /* ---------- P3：建造尘埃粒子 ---------- */
  const DUST = 420
  const dustPos = new Float32Array(DUST * 3)
  const dustVel = new Float32Array(DUST * 3)
  const dustLife = new Float32Array(DUST)
  const dustGeo = new THREE.BufferGeometry()
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3))
  const dustMat = new THREE.PointsMaterial({
    color: '#b0aa9c',
    size: 6,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const dust = new THREE.Points(dustGeo, dustMat)
  dust.frustumCulled = false
  scene.add(dust)
  for (let i = 0; i < DUST; i++) dustLife[i] = rng()

  /* ---------- 阶段插值状态 ---------- */
  const lerp = new Float32Array([1, 0, 0, 0, 0])
  const construction: Record<ArtworkId, number> = {
    'earthrise-ring': 0,
    'dark-spiral': 0,
    'heliostat-terraces': 0,
    'he3-grid': 0,
    'dust-meridian': 0,
    'echo-array': 0,
  }

  let p4 = 0
  const tmpV = new THREE.Vector3()

  const update = (dt: number, time: number, stageLerp: Float32Array) => {
    for (let i = 0; i < 5; i++) lerp[i] = stageLerp[i]
    p4 = clamp01(stageLerp[4] * 1.15)
    const p0 = clamp01(stageLerp[0] * 1.4)
    const p1 = stageLerp[1]
    const p2 = stageLerp[2]
    const p3 = stageLerp[3]

    // 各艺术品建造进度
    for (const a of ARTWORKS) {
      const [s, e] = BUILD_WINDOWS[a.id]
      const local = clamp01((p3 - s) / (e - s))
      construction[a.id] = Math.max(clamp01(local * 1.15), p4 > 0.5 ? 1 : 0)
      if (p4 > 0.02) construction[a.id] = Math.max(construction[a.id], p4)
    }

    // 轨道弧
    const orbitAlpha = clamp01(p0 * 0.85 + p1 * 1.1 + p2 * 0.25)
    orbitMat.opacity = orbitAlpha * 0.8
    orbitGroup.visible = orbitAlpha > 0.01
    if (orbitGroup.visible) {
      const speed = 0.028 + p1 * 0.05
      for (let i = 0; i < PAYLOADS; i++) {
        const active = i < (p1 > 0.4 ? PAYLOADS : 2)
        const t = (time * speed + i / PAYLOADS) % 1
        const p = orbitCurve.getPointAt(t, tmpV)
        payloadPos[i * 3] = active ? p.x : 0
        payloadPos[i * 3 + 1] = active ? p.y : -10000
        payloadPos[i * 3 + 2] = active ? p.z : 0
      }
      payloadGeo.attributes.position.needsUpdate = true
      payloadMat.opacity = orbitAlpha * (0.6 + p1 * 0.4)
      // 弧线缓慢流动
      orbitMat.scale = 1 + Math.sin(time * 0.5) * 0.02
    }

    // 勘察旗与网格
    surveyGroup.visible = clamp01(lerp[0] + lerp[1] + lerp[2]) > 0.01
    for (const item of fadeItems) {
      item.mat.opacity = item.alpha(lerp, time)
      item.obj.visible = item.mat.opacity > 0.01
    }

    // 着陆器：下沉 + 缩放出现
    for (const l of landers) {
      const t = clamp01((p2 - l.delay) / 0.6)
      const e = easeOutCubic(t)
      l.group.visible = e > 0.005
      if (l.group.visible) {
        l.group.scale.setScalar(Math.max(0.001, e))
        l.group.position.y = l.baseY - 11 * (1 - e)
      }
      for (const m of l.mats) {
        m.opacity = e
        m.transparent = e < 0.999
      }
    }

    // rover ×3 巡游
    const roverAlpha = clamp01(p2 * 1.4 + p3 + p4 * 0.8)
    for (const rv of rovers) {
      rv.group.visible = roverAlpha > 0.05
      if (!rv.group.visible) continue
      const a1 = time * rv.speed + rv.phase
      const a2 = time * rv.speed * 0.78 + rv.phase
      const rx = rv.cx + Math.sin(a1) * rv.rx
      const rz = rv.cz + Math.cos(a2) * rv.rz
      const ry = terrainHeight(rx, rz)
      const heading = Math.atan2(Math.cos(a1) * rv.speed * rv.rx, -Math.sin(a2) * rv.speed * 0.78 * rv.rz)
      rv.group.position.set(rx, ry + 0.2, rz)
      rv.group.rotation.y = heading
      for (const m of rv.mats) {
        m.opacity = roverAlpha
        m.transparent = roverAlpha < 0.999
      }
    }

    depotGroup.visible = clamp01(p2 + p3) > 0.1
    if (depotGroup.visible) {
      const e = easeOutCubic(clamp01(p2 * 1.3 + p3))
      depotGroup.scale.setScalar(Math.max(0.001, e))
      for (const m of depotMats) {
        m.opacity = e
        m.transparent = e < 0.999
      }
    }

    // 道具组（太阳能板 / 泛光灯 / 居住舱）
    const propsAlpha = clamp01(p2 * 1.2 + p3 + p4)
    propsGroup.visible = propsAlpha > 0.05
    if (propsGroup.visible) {
      for (const m of propsMats) {
        m.opacity = propsAlpha
        m.transparent = propsAlpha < 0.999
      }
      // 泛光灯：P2 起亮，P4 更亮
      floodLampMat.opacity = clamp01(p2 * 1.2 + p3 * 0.8 + p4) * (0.75 + Math.sin(time * 1.8) * 0.1)
      floodGlowMat.opacity = clamp01(p2 + p3 + p4) * 0.1
      // 光柱尘埃漂浮
      if (motePoints && moteMat && moteBase && motePhase) {
        moteMat.opacity = clamp01(p2 * 1.2 + p3 * 0.8 + p4) * 0.38
        const attr = motePoints.geometry.attributes.position as THREE.BufferAttribute
        const arr = attr.array as Float32Array
        const n = motePhase.length / 2
        for (let i = 0; i < n; i++) {
          arr[i * 3] = moteBase[i * 3] + Math.sin(time * 0.34 + motePhase[i * 2]) * 0.9
          arr[i * 3 + 1] = moteBase[i * 3 + 1] + Math.sin(time * 0.52 + motePhase[i * 2 + 1]) * 0.75
          arr[i * 3 + 2] = moteBase[i * 3 + 2] + Math.cos(time * 0.27 + motePhase[i * 2]) * 0.9
        }
        attr.needsUpdate = true
      }
    }

    // 尘埃粒子（P3 期间在建造中的艺术品附近）
    const dustAlpha = p3 * (1 - p4) * 0.5
    dustMat.opacity = dustAlpha
    dust.visible = dustAlpha > 0.02
    if (dust.visible) {
      const active = ARTWORKS.filter((a) => construction[a.id] > 0.02 && construction[a.id] < 0.98)
      for (let i = 0; i < DUST; i++) {
        dustLife[i] += dt * (0.24 + (i % 5) * 0.03)
        if (dustLife[i] > 1) {
          dustLife[i] = 0
          const src = active.length > 0 ? active[i % active.length] : ARTWORKS[i % ARTWORKS.length]
          const ang = rng() * Math.PI * 2
          const rr = rng() * src.footprint * 0.8
          dustPos[i * 3] = src.position.x + Math.cos(ang) * rr
          dustPos[i * 3 + 1] = terrainHeight(dustPos[i * 3], src.position.z + Math.sin(ang) * rr) + 2
          dustPos[i * 3 + 2] = src.position.z + Math.sin(ang) * rr
          dustVel[i * 3] = (rng() - 0.5) * 4
          dustVel[i * 3 + 1] = 3 + rng() * 7
          dustVel[i * 3 + 2] = (rng() - 0.5) * 4
        }
        dustPos[i * 3] += dustVel[i * 3] * dt
        dustPos[i * 3 + 1] += dustVel[i * 3 + 1] * dt
        dustPos[i * 3 + 2] += dustVel[i * 3 + 2] * dt
      }
      dustGeo.attributes.position.needsUpdate = true
    }

    // P4 元素
    const beaconPulse = p4 > 0.02 ? p4 * (0.42 + Math.sin(time * 2.6) * 0.2) : 0
    beaconMat.opacity = beaconPulse
    beacons.visible = p4 > 0.02
    pod.visible = p4 > 0.3
    if (pod.visible) {
      const e = easeOutCubic(clamp01((p4 - 0.3) / 0.5))
      pod.scale.setScalar(Math.max(0.001, e))
      podMat.opacity = e
      podMat.transparent = e < 0.999
    }
    pennantGroup.visible = p4 > 0.15
    pennantMat.opacity = clamp01((p4 - 0.15) * 2)
  }

  return {
    update,
    construction,
    get p4() {
      return p4
    },
  }
}
