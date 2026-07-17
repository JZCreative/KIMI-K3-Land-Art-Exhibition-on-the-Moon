import * as THREE from 'three'
import { fbm } from './math'
import { mulberry32, setHeightSampler, clamp01 } from './utils'
import { ARTWORK_MAP } from '../data/exhibition'
import { makeRegolithMaps } from './textures'
import { mkm } from './materials'

export interface Crater {
  x: number
  z: number
  r: number
  d: number
}

export interface TerrainBundle {
  mesh: THREE.Mesh
  outerMesh: THREE.Mesh
  heightAt: (x: number, z: number) => number
  craters: Crater[]
}

export const TERRAIN_SIZE = 4400
/** 外圈地形半径（到地平线） */
export const OUTER_RADIUS = 30000

/** 镜阵所在的天然小环形山（手工放置，坐标对齐展品数据） */
const HELIOSTAT_CRATER: Crater = {
  x: ARTWORK_MAP['heliostat-terraces'].position.x,
  z: ARTWORK_MAP['heliostat-terraces'].position.z,
  r: 205,
  d: 34,
}

function buildCraters(): Crater[] {
  const rng = mulberry32(1107)
  const craters: Crater[] = [HELIOSTAT_CRATER, { x: -520, z: -1350, r: 260, d: 42 }]
  for (let i = 0; i < 26; i++) {
    craters.push({
      x: (rng() - 0.5) * 4000,
      z: (rng() - 0.5) * 4000,
      r: 50 + rng() * 170,
      d: 9 + rng() * 24,
    })
  }
  for (let i = 0; i < 70; i++) {
    craters.push({
      x: (rng() - 0.5) * 4200,
      z: (rng() - 0.5) * 4200,
      r: 8 + rng() * 46,
      d: 1.6 + rng() * 7,
    })
  }
  return craters
}

/** 远景巨型环形山（地平线剪影） */
function buildFarCraters(): Crater[] {
  const rng = mulberry32(8842)
  const far: Crater[] = [
    { x: 9500, z: 6800, r: 4200, d: 480 },
    { x: -12000, z: 5500, r: 5200, d: 560 },
    { x: -6000, z: -13000, r: 4600, d: 520 },
    { x: 8000, z: -11000, r: 3600, d: 420 },
  ]
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2
    const dist = 5000 + rng() * 18000
    far.push({
      x: Math.cos(a) * dist,
      z: Math.sin(a) * dist,
      r: 900 + rng() * 2600,
      d: 90 + rng() * 320,
    })
  }
  return far
}

const CRATERS = buildCraters()
const FAR_CRATERS = buildFarCraters()

/** 环形山剖面：内壁凹陷 + 坑缘隆起 + 中央小丘 */
export function craterProfile(dist: number, r: number, depth: number): number {
  const t = dist / r
  if (t >= 1.5) return 0
  const rim = Math.exp(-Math.pow((t - 1) * 3.2, 2)) * depth * 0.22
  let bowl = 0
  if (t < 1) {
    bowl = -depth * Math.pow(1 - t * t, 1.7)
  }
  const center = t < 0.3 ? Math.exp(-Math.pow(t / 0.18, 2)) * depth * 0.12 : 0
  return rim + bowl + center
}

/** 展品场地整平垫层 */
function padMask(x: number, z: number, cx: number, cz: number, radius: number): number {
  const d = Math.hypot(x - cx, z - cz)
  const t = clamp01(1 - d / radius)
  return t * t * (3 - 2 * t)
}

const PADS: { x: number; z: number; r: number; h: number }[] = []

function computeRawHeight(x: number, z: number): number {
  let h = fbm(x / 640, z / 640, 4) * 13 + fbm(x / 130, z / 130, 3) * 2.8
  for (const c of CRATERS) {
    const d = Math.hypot(x - c.x, z - c.z)
    if (d < c.r * 1.5) h += craterProfile(d, c.r, c.d)
  }
  return h
}

/** 外圈高度：低频起伏 + 远景环形山，无整平垫 */
function computeOuterHeight(x: number, z: number): number {
  let h = fbm(x / 2400, z / 2400, 4) * 60 + fbm(x / 700, z / 700, 3) * 14
  for (const c of FAR_CRATERS) {
    const d = Math.hypot(x - c.x, z - c.z)
    if (d < c.r * 1.5) h += craterProfile(d, c.r, c.d)
  }
  for (const c of CRATERS) {
    const d = Math.hypot(x - c.x, z - c.z)
    if (d < c.r * 1.5) h += craterProfile(d, c.r, c.d)
  }
  return h
}

function initPads(): void {
  if (PADS.length > 0) return
  for (const a of Object.values(ARTWORK_MAP)) {
    const r =
      a.id === 'he3-grid'
        ? 600
        : a.id === 'heliostat-terraces'
          ? 0
          : a.footprint * 1.12
    if (r > 0) {
      PADS.push({ x: a.position.x, z: a.position.z, r, h: computeRawHeight(a.position.x, a.position.z) })
    }
  }
  PADS.push({ x: 150, z: 130, r: 200, h: computeRawHeight(150, 130) })
  PADS.push({ x: -40, z: -170, r: 150, h: computeRawHeight(-40, -170) })
}

/** 全局地形高度采样 */
export function terrainHeight(x: number, z: number): number {
  initPads()
  let h = computeRawHeight(x, z)
  for (const p of PADS) {
    const m = padMask(x, z, p.x, p.z, p.r)
    if (m > 0) h = h * (1 - m) + p.h * m + m * fbm(x / 90, z / 90, 2) * 0.35
  }
  return h
}

/** 外圈环形地形（极坐标网格，内密外疏） */
function buildOuterGeometry(): THREE.BufferGeometry {
  const ANG = 220
  const RAD = 46
  const R_IN = 2000
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const radiusAt = (j: number): number => {
    const t = j / RAD
    return R_IN * Math.pow(OUTER_RADIUS / R_IN, t)
  }

  for (let j = 0; j <= RAD; j++) {
    const r = radiusAt(j)
    for (let i = 0; i <= ANG; i++) {
      const a = (i / ANG) * Math.PI * 2
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      // 与内圈交界处下沉，避免穿插
      const blend = clamp01((r - R_IN) / 2600)
      const y = computeOuterHeight(x, z) - (1 - blend) * 3.5
      positions.push(x, y, z)
      uvs.push(x / 900, z / 900)
    }
  }
  for (let j = 0; j < RAD; j++) {
    for (let i = 0; i < ANG; i++) {
      const a = j * (ANG + 1) + i
      const b = a + 1
      const c = a + ANG + 1
      const d = c + 1
      indices.push(a, b, c, b, d, c)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** 顶点位移噪声生成岩石几何变体 */
function rockGeometry(seed: number, detail: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i))
    const n =
      fbm(v.x * 1.6 + seed * 3.1, v.y * 1.6 - v.z * 1.2 + seed, 3) * 0.34 +
      fbm(v.z * 3.3 - seed, v.x * 3.3 + v.y, 2) * 0.14
    const disp = 1 + n
    pos.setXYZ(i, v.x * disp, v.y * disp * 0.82, v.z * disp)
  }
  geo.computeVertexNormals()
  return geo
}

/** 散布岩石（3 种几何变体 × InstancedMesh，环形山边缘加密） */
function createRocks(scene: THREE.Scene): void {
  const rng = mulberry32(2077)
  const mat = mkm({ color: '#847f73', roughness: 0.97, metalness: 0.02 })
  const variants = [
    { geo: rockGeometry(3, 1), count: 1500 },
    { geo: rockGeometry(11, 1), count: 1500 },
    { geo: rockGeometry(23, 0), count: 2600 },
  ]
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()

  for (const variant of variants) {
    const rocks = new THREE.InstancedMesh(variant.geo, mat, variant.count)
    for (let i = 0; i < variant.count; i++) {
      const a = rng() * Math.PI * 2
      const dist = 120 + Math.pow(rng(), 1.6) * 3600
      const x = Math.cos(a) * dist
      const z = Math.sin(a) * dist
      const s = 0.25 + Math.pow(rng(), 2.4) * 2.6
      dummy.position.set(x, terrainHeight(x, z) + s * 0.22, z)
      dummy.rotation.set(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6)
      dummy.scale.set(s * (0.7 + rng() * 0.6), s * (0.55 + rng() * 0.5), s * (0.7 + rng() * 0.6))
      dummy.updateMatrix()
      rocks.setMatrixAt(i, dummy.matrix)
      const v = 0.82 + rng() * 0.3
      color.setRGB(v, v * 0.985, v * 0.94)
      rocks.setColorAt(i, color)
    }
    rocks.castShadow = true
    rocks.receiveShadow = true
    scene.add(rocks)
  }

  // 环形山坑缘溅射石群
  const rimGeo = rockGeometry(41, 0)
  const RIM = 1400
  const rimRocks = new THREE.InstancedMesh(rimGeo, mat, RIM)
  const rimCraters = CRATERS.filter((c) => c.r > 40)
  for (let i = 0; i < RIM; i++) {
    const c = rimCraters[Math.floor(rng() * rimCraters.length)]
    const a = rng() * Math.PI * 2
    const dist = c.r * (0.75 + rng() * 0.75)
    const x = c.x + Math.cos(a) * dist
    const z = c.z + Math.sin(a) * dist
    const s = 0.3 + Math.pow(rng(), 2) * (c.r * 0.03 + 1.2)
    dummy.position.set(x, terrainHeight(x, z) + s * 0.2, z)
    dummy.rotation.set(rng() * 3, rng() * 6, rng() * 3)
    dummy.scale.setScalar(s)
    dummy.updateMatrix()
    rimRocks.setMatrixAt(i, dummy.matrix)
    const v = 0.75 + rng() * 0.35
    color.setRGB(v, v * 0.98, v * 0.92)
    rimRocks.setColorAt(i, color)
  }
  rimRocks.castShadow = true
  rimRocks.receiveShadow = true
  scene.add(rimRocks)
}

/** rover 车辙：着陆场通往各展品的暗色条带（贴地多边形偏移） */
function createTracks(scene: THREE.Scene): void {
  const routes: [number, number][][] = [
    [[150, 130], [-300, -200], [-700, -520], [-950, -700]],
    [[150, 130], [300, 250], [380, 350]],
    [[150, 130], [500, -300], [800, -700], [850, -950]],
    [[150, 130], [-200, 300], [-550, 300], [-750, 250]],
    [[150, 130], [0, 500], [-150, 750], [-300, 950]],
    [[150, 130], [500, 400], [850, 600], [1050, 750]],
  ]
  const positions: number[] = []
  const indices: number[] = []
  let base = 0
  const W = 2.6
  for (const route of routes) {
    for (let i = 0; i < route.length - 1; i++) {
      const [x1, z1] = route[i]
      const [x2, z2] = route[i + 1]
      const dx = x2 - x1
      const dz = z2 - z1
      const len = Math.hypot(dx, dz)
      const nx = -dz / len
      const nz = dx / len
      // 双轨（两条平行车辙）
      for (const off of [-1.1, 1.1]) {
        const cx1 = x1 + nx * off
        const cz1 = z1 + nz * off
        const cx2 = x2 + nx * off
        const cz2 = z2 + nz * off
        const y11 = terrainHeight(cx1 + nx * W, cz1 + nz * W) + 0.22
        const y12 = terrainHeight(cx1 - nx * W, cz1 - nz * W) + 0.22
        const y21 = terrainHeight(cx2 + nx * W, cz2 + nz * W) + 0.22
        const y22 = terrainHeight(cx2 - nx * W, cz2 - nz * W) + 0.22
        positions.push(
          cx1 + nx * W, y11, cz1 + nz * W,
          cx1 - nx * W, y12, cz1 - nz * W,
          cx2 + nx * W, y21, cz2 + nz * W,
          cx2 - nx * W, y22, cz2 - nz * W,
        )
        indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3)
        base += 4
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mat = new THREE.MeshBasicMaterial({
    color: '#3a3733',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.renderOrder = 1
  scene.add(mesh)
}

/** 15–25km 远山剪影环：低频起伏的深色脊线，遮挡外圈地形尽头、压住地平线 */
function createFarRidge(scene: THREE.Scene): void {
  const ANG = 200
  const positions: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= ANG; i++) {
    const a = (i / ANG) * Math.PI * 2
    const cx = Math.cos(a)
    const cz = Math.sin(a)
    const r = Math.max(15000, 17500 + fbm(cx * 2.6 + 7, cz * 2.6, 3) * 5000)
    const h = 220 + Math.max(0, fbm(cx * 4.2, cz * 4.2 + 3, 4)) * 980
    positions.push(cx * r, -160, cz * r)
    positions.push(cx * (r + 600), h, cz * (r + 600))
  }
  for (let i = 0; i < ANG; i++) {
    const b0 = i * 2
    const t0 = b0 + 1
    const b1 = b0 + 2
    const t1 = b0 + 3
    indices.push(b0, b1, t0, b1, t1, t0)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mat = mkm({
    color: '#5a564c',
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  })
  scene.add(new THREE.Mesh(geo, mat))
}

export function createTerrain(scene: THREE.Scene, anisotropy = 8): TerrainBundle {
  initPads()
  setHeightSampler(terrainHeight)

  // 内圈高精度展区地形
  const SEG = 288
  const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, SEG, SEG)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    pos.setY(i, terrainHeight(x, z))
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()

  // 内圈材质：程序化 PBR 三件套（软件渲染用 512 降启动成本）
  const maps = makeRegolithMaps(14, 7, anisotropy <= 1 ? 512 : 1024)
  for (const t of [maps.map, maps.normalMap, maps.roughnessMap]) t.anisotropy = anisotropy
  const mat = mkm({
    color: '#b5b0a4',
    map: maps.map,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: maps.roughnessMap,
    roughness: 1,
    metalness: 0.02,
    envMapIntensity: 0.4,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  mesh.castShadow = false
  scene.add(mesh)

  // 外圈地平线地形
  const outerGeo = buildOuterGeometry()
  const outerMaps = makeRegolithMaps(2.8, 19, 512)
  for (const t of [outerMaps.map, outerMaps.normalMap, outerMaps.roughnessMap]) t.anisotropy = 1
  const outerMat = mkm({
    color: '#b5b0a4',
    map: outerMaps.map,
    normalMap: outerMaps.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: outerMaps.roughnessMap,
    roughness: 1,
    metalness: 0.01,
    envMapIntensity: 0.35,
  })
  const outerMesh = new THREE.Mesh(outerGeo, outerMat)
  outerMesh.receiveShadow = false
  scene.add(outerMesh)

  createRocks(scene)
  createTracks(scene)
  createFarRidge(scene)

  return { mesh, outerMesh, heightAt: terrainHeight, craters: CRATERS }
}
