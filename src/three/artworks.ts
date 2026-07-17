import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ARTWORKS, ARTWORK_MAP, type Artwork, type ArtworkId } from '../data/exhibition'
import { terrainHeight } from './terrain'
import { valueNoise } from './math'
import { mkm } from './materials'
import { mulberry32, clamp01, easeOutCubic } from './utils'

/* ------------------------------------------------------------------ */
/* 阶段着色器补丁：uCp（建造进度）驱动生长，uP4 开幕暖光，uSelect 选中 */
/* ------------------------------------------------------------------ */

interface PhaseUniforms {
  uCp: { value: number }
  uP4: { value: number }
  uSelect: { value: number }
  uDim: { value: number }
}

type StaggerMode = 'none' | 'hash' | 'instY' | 'attrY'

interface PatchOptions {
  stagger: StaggerMode
  sink: number
  scale0: number
  rowMin?: number
  rowMax?: number
  growY?: boolean
}

function staggerExpr(mode: StaggerMode): string {
  switch (mode) {
    case 'none':
      return 'float scp = uCp;'
    case 'hash':
      return `#ifdef USE_INSTANCING
        float scp = clamp(uCp * 1.4 - fract(instanceMatrix[3][0] * 0.1713 + instanceMatrix[3][2] * 0.3117) * 0.4, 0.0, 1.0);
      #else
        float scp = uCp;
      #endif`
    case 'instY':
      return `#ifdef USE_INSTANCING
        float scp = clamp(uCp * 1.4 - clamp((instanceMatrix[3][1] - uRowMin) / max(uRowMax - uRowMin, 0.001), 0.0, 1.0) * 0.4, 0.0, 1.0);
      #else
        float scp = uCp;
      #endif`
    case 'attrY':
      return 'float scp = clamp(uCp * 1.45 - clamp((position.y - uRowMin) / max(uRowMax - uRowMin, 0.001), 0.0, 1.0) * 0.45, 0.0, 1.0);'
  }
}

/** 可补丁到 Standard / Lambert / Basic：三者都含 begin_vertex 与 color_fragment 块 */
function patchMaterial(
  mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | THREE.MeshBasicMaterial,
  opts: PatchOptions,
): PhaseUniforms {
  const u: PhaseUniforms = {
    uCp: { value: 0 },
    uP4: { value: 0 },
    uSelect: { value: 0 },
    uDim: { value: 0 },
  }
  const stagger = staggerExpr(opts.stagger)
  const sink = (opts.sink ?? 8).toFixed(2)
  const scale0 = (opts.scale0 ?? 0.6).toFixed(3)
  const grow = opts.growY
    ? 'transformed.y *= mix(0.02, 1.0, ecp);'
    : `transformed.y -= (1.0 - ecp) * ${sink};`
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCp = u.uCp
    shader.uniforms.uP4 = u.uP4
    shader.uniforms.uSelect = u.uSelect
    shader.uniforms.uDim = u.uDim
    shader.uniforms.uRowMin = { value: opts.rowMin ?? 0 }
    shader.uniforms.uRowMax = { value: opts.rowMax ?? 1 }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uCp;\nuniform float uRowMin;\nuniform float uRowMax;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${stagger}
        float ecp = scp * scp * (3.0 - 2.0 * scp);
        ${grow}
        transformed.xz *= mix(${scale0}, 1.0, ecp);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uP4;\nuniform float uSelect;\nuniform float uDim;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // 选中其他作品时：本作品降饱和、偏银灰
        float lxLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lxLum) * vec3(0.92, 0.95, 1.05), uDim * 0.82) * (1.0 - uDim * 0.28);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.62, 0.26) * (uP4 * 0.085 + uSelect * 0.20) * (1.0 - uDim * 0.9);`,
      )
  }
  mat.customProgramCacheKey = () =>
    `phased|${opts.stagger}|${sink}|${scale0}|${opts.growY ? 1 : 0}|${opts.rowMin ?? 0}|${opts.rowMax ?? 1}`
  return u
}

/* ------------------------------------------------------------------ */

export interface ArtworkEntry {
  id: ArtworkId
  def: Artwork
  group: THREE.Group
  anchor: THREE.Object3D
  baseY: number
  pickMesh: THREE.Mesh
  setSelected: (sel: boolean) => void
  update: (cp: number, p4: number, time: number) => void
}

export interface ArtworksBundle {
  entries: ArtworkEntry[]
  entryById: Map<ArtworkId, ArtworkEntry>
  pickMeshes: THREE.Mesh[]
  update: (
    progress: Record<ArtworkId, number>,
    p4: number,
    time: number,
    earthDirWorld: THREE.Vector3,
    sunDirWorld: THREE.Vector3,
  ) => void
  setSelected: (id: ArtworkId | null) => void
}

interface Ctx {
  earthDir: THREE.Vector3
  sunDir: THREE.Vector3
}

interface EntryInternal extends ArtworkEntry {
  uniforms: PhaseUniforms[]
  selectTarget: number
  selectValue: number
  dimTarget: number
  dimValue: number
  scaffold: THREE.Mesh
  scaffoldMat: THREE.MeshBasicMaterial
  selRing: THREE.Mesh
  selRingMat: THREE.MeshBasicMaterial
  custom?: (cp: number, p4: number, time: number) => void
}

const pickMaterial = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  colorWrite: false,
  depthWrite: false,
})

function makeBase(
  def: Artwork,
): { internal: EntryInternal; local: (wx: number, wz: number) => { x: number; y: number; z: number } } {
  const group = new THREE.Group()
  group.position.set(def.position.x, 0, def.position.z)
  const baseY = terrainHeight(def.position.x, def.position.z)

  const anchor = new THREE.Object3D()
  anchor.position.set(0, baseY + def.labelHeight, 0)
  group.add(anchor)

  const pickMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(def.pickRadius, def.pickRadius, 80, 12),
    pickMaterial,
  )
  pickMesh.position.set(0, baseY + 40, 0)
  pickMesh.userData.artworkId = def.id
  group.add(pickMesh)

  // 脚手架线框（P3 建造期间可见，随进度淡出）
  const scaffoldMat = new THREE.MeshBasicMaterial({
    color: '#d8a24a',
    wireframe: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const scaffold = new THREE.Mesh(
    new THREE.BoxGeometry(def.footprint * 1.7, def.footprint * 0.5, def.footprint * 1.7),
    scaffoldMat,
  )
  scaffold.position.set(0, baseY + def.footprint * 0.25, 0)
  group.add(scaffold)

  // 选中地环（细线圈，避免压住作品本体）
  const selRingMat = new THREE.MeshBasicMaterial({
    color: '#d8a24a',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const selR = Math.min(def.pickRadius, def.footprint * 0.8)
  const selRing = new THREE.Mesh(new THREE.RingGeometry(selR, selR * 1.025, 72), selRingMat)
  selRing.rotation.x = -Math.PI / 2
  selRing.position.y = baseY + 2.5
  group.add(selRing)

  const uniforms: PhaseUniforms[] = []
  const internal: EntryInternal = {
    id: def.id,
    def,
    group,
    anchor,
    baseY,
    pickMesh,
    uniforms,
    selectTarget: 0,
    selectValue: 0,
    dimTarget: 0,
    dimValue: 0,
    scaffold,
    scaffoldMat,
    selRing,
    selRingMat,
    setSelected: (sel: boolean) => {
      internal.selectTarget = sel ? 1 : 0
    },
    update: (cp: number, p4: number, time: number) => {
      internal.selectValue += (internal.selectTarget - internal.selectValue) * 0.12
      internal.dimValue += (internal.dimTarget - internal.dimValue) * 0.09
      for (const u of uniforms) {
        u.uCp.value = cp
        u.uP4.value = p4
        u.uSelect.value = internal.selectValue
        u.uDim.value = internal.dimValue
      }
      scaffoldMat.opacity = (1 - cp) * 0.22
      scaffold.visible = cp < 0.995 && scaffoldMat.opacity > 0.004
      selRingMat.opacity = internal.selectValue * (0.3 + Math.sin(time * 2.2) * 0.08)
      selRing.visible = internal.selectValue > 0.02
      internal.custom?.(cp, p4, time)
    },
  }
  const local = (wx: number, wz: number) => ({
    x: wx - def.position.x,
    y: terrainHeight(wx, wz),
    z: wz - def.position.z,
  })
  return { internal, local }
}

/* ------------------------------------------------------------------ */
/* 公共工具                                                            */
/* ------------------------------------------------------------------ */

/** 径向光晕纹理（sprite / 光点用） */
function makeGlowTex(rgb: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, `rgba(${rgb},0.9)`)
  g.addColorStop(0.35, `rgba(${rgb},0.3)`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 贴地条带几何：沿样条采样、宽度函数控制、y 由外部采样（支持局部坐标）；offsetFn 横向偏移（米） */
function ribbonFromCurve(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  widthFn: (t: number) => number,
  yOff: number,
  uRep: number,
  sampleY: (x: number, z: number) => number,
  offsetFn: (t: number) => number = () => 0,
): THREE.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const p = new THREE.Vector3()
  const pNext = new THREE.Vector3()
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    curve.getPoint(t, p)
    curve.getPoint(Math.min(1, t + 1 / segments), pNext)
    let tx = pNext.x - p.x
    let tz = pNext.z - p.z
    const tl = Math.hypot(tx, tz) || 1
    tx /= tl
    tz /= tl
    const nx = -tz
    const nz = tx
    const w = widthFn(t) / 2
    const off = offsetFn(t)
    const cx = p.x + nx * off
    const cz = p.z + nz * off
    positions.push(
      cx + nx * w, sampleY(cx + nx * w, cz + nz * w) + yOff, cz + nz * w,
      cx - nx * w, sampleY(cx - nx * w, cz - nz * w) + yOff, cz - nz * w,
    )
    uvs.push(t * uRep, 0, t * uRep, 1)
    if (i < segments) {
      const b0 = i * 2
      indices.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/* ---------------- 1. 地食缝阵（earthrise-ring） ---------------- */
/* 潮汐锁定：地球在静海天空位置固定。11 根玄武岩方柱排成一字列阵，
   缝隙宽度向中央收窄，中央缝对齐地球方位；P4 地光穿缝落在圆形祭坛。 */

function buildEclipseMeridian(ctx: Ctx): EntryInternal {
  const def = ARTWORK_MAP['earthrise-ring']
  const { internal, local } = makeBase(def)
  const rng = mulberry32(7001)
  const COLS = 11
  const LENGTH = 310
  const COL_W = 4.2

  // 地球方位角（潮汐锁定 → 永恒固定）；列阵轴线与地光方向垂直
  const dirH = new THREE.Vector3(ctx.earthDir.x, 0, ctx.earthDir.z).normalize()
  const axis = new THREE.Vector3(-dirH.z, 0, dirH.x)
  const axisYaw = Math.atan2(axis.x, axis.z)

  // 缝隙权重：中央最窄、两翼最宽（收窄指向地球）
  const gaps: number[] = []
  let gapSum = 0
  for (let i = 0; i < COLS - 1; i++) {
    const t = (i + 0.5) / (COLS - 1)
    const w = 0.3 + Math.abs(t - 0.5) * 2.2
    gaps.push(w)
    gapSum += w
  }
  const gapScale = (LENGTH - COLS * COL_W) / gapSum

  // 玄武岩方柱（InstancedMesh，growY 逐根立起）
  const colGeo = new THREE.BoxGeometry(COL_W, 40, 3.0, 1, 3, 1)
  colGeo.translate(0, 20, 0)
  const colMat = mkm({ color: '#211e1a', roughness: 0.96, metalness: 0.02 })
  internal.uniforms.push(patchMaterial(colMat, { stagger: 'hash', sink: 0, scale0: 0.9, growY: true }))
  const cols = new THREE.InstancedMesh(colGeo, colMat, COLS)
  {
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    let cursor = -LENGTH / 2 + COL_W / 2
    for (let i = 0; i < COLS; i++) {
      const wx = def.position.x + axis.x * cursor
      const wz = def.position.z + axis.z * cursor
      const p = local(wx, wz)
      dummy.position.set(p.x, p.y - 0.5, p.z)
      dummy.rotation.set((rng() - 0.5) * 0.02, axisYaw + (rng() - 0.5) * 0.03, (rng() - 0.5) * 0.03)
      // 中央柱略高，两翼略低（微妙的对称收分）
      const centerT = 1 - Math.abs(i - (COLS - 1) / 2) / ((COLS - 1) / 2)
      dummy.scale.set(1, 0.9 + centerT * 0.16 + rng() * 0.04, 1)
      dummy.updateMatrix()
      cols.setMatrixAt(i, dummy.matrix)
      const v = 0.82 + rng() * 0.3
      color.setRGB(v, v * 0.97, v * 0.92)
      cols.setColorAt(i, color)
      if (i < COLS - 1) cursor += COL_W + gaps[i] * gapScale
    }
  }
  cols.castShadow = true
  cols.receiveShadow = true
  internal.group.add(cols)

  // 圆形抛光祭坛（列阵背地球一侧，承接穿缝地光）
  const c = local(def.position.x - dirH.x * 62, def.position.z - dirH.z * 62)
  const altarMat = mkm({
    color: '#4a463e',
    roughness: 0.16,
    metalness: 0.22,
    emissive: new THREE.Color('#241a0c'),
    emissiveIntensity: 0,
  })
  internal.uniforms.push(patchMaterial(altarMat, { stagger: 'none', sink: 1.5, scale0: 0.6 }))
  const altar = new THREE.Mesh(new THREE.CylinderGeometry(11, 12.5, 1.4, 28), altarMat)
  altar.position.set(c.x, c.y + 0.7, c.z)
  altar.castShadow = true
  altar.receiveShadow = true
  internal.group.add(altar)

  // 地光束（低面数 additive 光锥：地球方向 → 中央缝 → 祭坛心）
  const beamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 1.5, 0.85),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  })
  const cc = local(def.position.x, def.position.z)
  const beamA = new THREE.Vector3(
    cc.x + dirH.x * 175,
    cc.y + 175 * (ctx.earthDir.y / Math.max(0.2, Math.hypot(ctx.earthDir.x, ctx.earthDir.z))),
    cc.z + dirH.z * 175,
  )
  const beamB = new THREE.Vector3(c.x, c.y + 1.5, c.z)
  const beamLen = beamA.distanceTo(beamB)
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.3, beamLen, 6, 1, true), beamMat)
  beam.position.copy(beamA).add(beamB).multiplyScalar(0.5)
  beam.lookAt(internal.group.localToWorld(beamB.clone()))
  beam.rotateX(Math.PI / 2)
  internal.group.add(beam)
  // 光束亮芯（更细的同心锥）
  const coreMat = beamMat.clone()
  coreMat.color = new THREE.Color(2.4, 2.0, 1.2)
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.45, beamLen, 5, 1, true), coreMat)
  core.position.copy(beam.position)
  core.quaternion.copy(beam.quaternion)
  internal.group.add(core)

  // 祭坛上的光斑
  const poolMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 1.5, 0.85),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const pool = new THREE.Mesh(new THREE.CircleGeometry(9.5, 24), poolMat)
  pool.rotation.x = -Math.PI / 2
  pool.position.set(c.x, c.y + 1.46, c.z)
  internal.group.add(pool)

  internal.custom = (_cp, p4, time) => {
    const breath = 0.85 + Math.sin(time * 0.8) * 0.15
    beamMat.opacity = p4 * 0.16 * breath
    coreMat.opacity = p4 * 0.3 * breath
    poolMat.opacity = p4 * 0.4 * breath
    altarMat.emissiveIntensity = p4 * (0.35 + Math.sin(time * 0.8) * 0.12)
  }
  return internal
}

/* ---------------- 2. 弹道书法（dark-spiral） ---------------- */
/* 低重力 + 真空尘埃书法：5–7 条狂草样条笔触（飞白颗粒纹理），一端履带
   抛射车，每 ~20s 抬臂抛出一道 1/6 g 抛物线月尘弧飞向落点区，落地扬尘。 */

/** 「飞白」笔触纹理：横向拉丝 + 飞白颗粒孔洞 + 纵向包络 + 两端淡出 */
function makeStrokeTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 64
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(W, H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W
      const v = y / H
      const streak = valueNoise(u * 46, v * 5.5) * 0.62 + valueNoise(u * 90 + 7, v * 11) * 0.38
      const env = Math.pow(Math.sin(Math.PI * v), 0.75)
      const taper = clamp01(Math.min(u, 1 - u) * 9)
      let a = clamp01((streak - 0.3) * 2.2) * env * taper
      // 飞白颗粒：高频噪点抠出孔洞
      const grain = valueNoise(u * 130 + 31, v * 40 + 17)
      if (grain > 0.76) a *= 0.2
      const i = (y * W + x) * 4
      img.data[i] = 22
      img.data[i + 1] = 19
      img.data[i + 2] = 15
      img.data[i + 3] = a * 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildBallisticCalligraphy(): EntryInternal {
  const def = ARTWORK_MAP['dark-spiral']
  const { internal, local } = makeBase(def)
  const rng = mulberry32(8842)
  const strokeTex = makeStrokeTexture()
  const sampleY = (lx: number, lz: number) => terrainHeight(lx + def.position.x, lz + def.position.z)

  // 6 条笔触（每条独立材质以支持逐条显影）
  const strokeMats: THREE.MeshBasicMaterial[] = []
  for (let k = 0; k < 6; k++) {
    const pts: THREE.Vector3[] = []
    let hx = (rng() - 0.5) * 480
    let hz = (rng() - 0.5) * 480
    let heading = rng() * Math.PI * 2
    const segs = 4 + Math.floor(rng() * 2)
    for (let s = 0; s <= segs; s++) {
      pts.push(new THREE.Vector3(hx, 0, hz))
      heading += (rng() - 0.35) * 0.9
      const step = 55 + rng() * 70
      hx += Math.sin(heading) * step
      hz += Math.cos(heading) * step
    }
    const curve = new THREE.CatmullRomCurve3(pts)
    const baseW = 11 + rng() * 15
    const geo = ribbonFromCurve(
      curve,
      64,
      (t) =>
        baseW *
        Math.pow(Math.sin(Math.PI * t), 0.42) *
        (0.42 + 0.58 * Math.abs(Math.sin(t * 4.6 + k * 1.7))),
      0.28,
      curve.getLength() / 26,
      sampleY,
    )
    const mat = new THREE.MeshBasicMaterial({
      map: strokeTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.renderOrder = 1
    internal.group.add(mesh)
    strokeMats.push(mat)
  }

  // 履带抛射车：双履带底盘 + 上车体 + 转台 + 可抬升抛射臂（白烤漆面）
  const vehicleMat = mkm({ color: '#e8e6e0', metalness: 0.3, roughness: 0.45 })
  internal.uniforms.push(
    patchMaterial(vehicleMat, { stagger: 'attrY', sink: 0, scale0: 0.7, rowMin: 0, rowMax: 30, growY: true }),
  )
  const trackMat = mkm({ color: '#45423a', metalness: 0.5, roughness: 0.62 })
  internal.uniforms.push(
    patchMaterial(trackMat, { stagger: 'attrY', sink: 0, scale0: 0.7, rowMin: 0, rowMax: 30, growY: true }),
  )
  const devPos = local(def.position.x - 240, def.position.z - 140)
  const devYaw = Math.atan2(290 - devPos.x, 180 - devPos.z)
  const vehicle = new THREE.Group()
  vehicle.position.set(devPos.x, devPos.y, devPos.z)
  vehicle.rotation.y = devYaw
  internal.group.add(vehicle)

  // 底盘（履带 ×2 + 路轮）
  const trackGeos: THREE.BufferGeometry[] = []
  for (const sz of [-1, 1]) {
    const tr = new THREE.BoxGeometry(9.5, 2.3, 2.4)
    tr.translate(0, 1.15, sz * 2.9)
    trackGeos.push(tr)
    for (let w = 0; w < 4; w++) {
      const wheel = new THREE.CylinderGeometry(0.85, 0.85, 2.5, 8)
      wheel.rotateX(Math.PI / 2)
      wheel.translate(-3.3 + w * 2.2, 1.1, sz * 2.9)
      trackGeos.push(wheel)
    }
  }
  const trackMerged = mergeGeometries(trackGeos)!
  trackGeos.forEach((g) => g.dispose())
  const tracks = new THREE.Mesh(trackMerged, trackMat)
  tracks.castShadow = true
  vehicle.add(tracks)

  // 上车体（甲板 + 驾驶室 + 转台 + 配重）
  const hullGeos: THREE.BufferGeometry[] = []
  const deck = new THREE.BoxGeometry(7.6, 1.1, 5.6)
  deck.translate(0, 2.85, 0)
  hullGeos.push(deck)
  const cab = new THREE.BoxGeometry(2.3, 1.9, 2.5)
  cab.translate(-2.3, 4.35, -1.3)
  hullGeos.push(cab)
  const turret = new THREE.CylinderGeometry(1.7, 1.9, 1.3, 10)
  turret.translate(1.0, 4.0, 0.4)
  hullGeos.push(turret)
  const counter = new THREE.BoxGeometry(2.6, 1.8, 3.4)
  counter.translate(-3.6, 4.0, 0.4)
  hullGeos.push(counter)
  const hullMerged = mergeGeometries(hullGeos)!
  hullGeos.forEach((g) => g.dispose())
  const hull = new THREE.Mesh(hullMerged, vehicleMat)
  hull.castShadow = true
  vehicle.add(hull)

  // 抛射臂（独立分组，绕枢轴抬升；臂端抛射碗）
  const ARM_LEN = 26
  const ARM_REST = -0.62 // 与竖直方向夹角（负 = 前倾）
  const ARM_LAUNCH = -0.34
  const armPivot = new THREE.Group()
  armPivot.position.set(1.0, 4.65, 0.4)
  armPivot.rotation.z = ARM_REST
  vehicle.add(armPivot)
  const armGeos: THREE.BufferGeometry[] = []
  const armBeam = new THREE.CylinderGeometry(0.32, 0.55, ARM_LEN, 6)
  armBeam.translate(0, ARM_LEN / 2, 0)
  armGeos.push(armBeam)
  const bowlPts: THREE.Vector2[] = []
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI * 0.5
    bowlPts.push(new THREE.Vector2(Math.sin(a) * 2.6, -Math.cos(a) * 1.4 + 1.4))
  }
  const bowl = new THREE.LatheGeometry(bowlPts, 10)
  bowl.translate(0, ARM_LEN, 0)
  armGeos.push(bowl)
  const armMerged = mergeGeometries(armGeos)!
  armGeos.forEach((g) => g.dispose())
  const arm = new THREE.Mesh(armMerged, vehicleMat)
  arm.castShadow = true
  armPivot.add(arm)

  // 月尘弧（Points，1/6 g 抛物线；全预分配，无每帧分配）
  const ARC_N = 220
  const arcPos = new Float32Array(ARC_N * 3)
  const arcJit = new Float32Array(ARC_N * 3)
  for (let i = 0; i < ARC_N; i++) {
    arcJit[i * 3] = (rng() - 0.5) * 2
    arcJit[i * 3 + 1] = (rng() - 0.5) * 2
    arcJit[i * 3 + 2] = (rng() - 0.5) * 2
  }
  const arcGeo = new THREE.BufferGeometry()
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPos, 3))
  const arcMat = new THREE.PointsMaterial({
    color: new THREE.Color(1.9, 1.45, 0.85),
    size: 1.7,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  })
  const arcPts = new THREE.Points(arcGeo, arcMat)
  arcPts.frustumCulled = false
  internal.group.add(arcPts)

  // 落地微尘
  const PUFF_N = 90
  const puffPos = new Float32Array(PUFF_N * 3)
  const puffDir = new Float32Array(PUFF_N * 3)
  for (let i = 0; i < PUFF_N; i++) {
    const a = rng() * Math.PI * 2
    const r = 0.5 + rng()
    puffDir[i * 3] = Math.cos(a) * r * 7
    puffDir[i * 3 + 1] = 2.5 + rng() * 5
    puffDir[i * 3 + 2] = Math.sin(a) * r * 7
  }
  const puffGeo = new THREE.BufferGeometry()
  puffGeo.setAttribute('position', new THREE.BufferAttribute(puffPos, 3))
  const puffMat = new THREE.PointsMaterial({
    color: new THREE.Color(0.75, 0.7, 0.6),
    size: 2.4,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  })
  const puff = new THREE.Points(puffGeo, puffMat)
  puff.frustumCulled = false
  internal.group.add(puff)

  // 抛射轨迹：碗口（随臂角变化，每帧重算）→ 落点
  const landP = new THREE.Vector3(290, 0, 180)
  landP.y = sampleY(landP.x, landP.z)
  const FLIGHT = 7
  const Z_AXIS = new THREE.Vector3(0, 0, 1)
  const Y_AXIS = new THREE.Vector3(0, 1, 0)
  const UP_150 = new THREE.Vector3(0, 150, 0)
  const arcP0 = new THREE.Vector3()
  const arcP1 = new THREE.Vector3()
  const arcP2 = landP
  const tipTmp = new THREE.Vector3()
  const bezTmp = new THREE.Vector3()
  const updateLaunchPoint = () => {
    tipTmp.set(0, ARM_LEN, 0).applyAxisAngle(Z_AXIS, armPivot.rotation.z)
    tipTmp.add(armPivot.position)
    tipTmp.applyAxisAngle(Y_AXIS, devYaw)
    tipTmp.add(vehicle.position)
    arcP0.copy(tipTmp)
    arcP1.copy(arcP0).lerp(landP, 0.5).add(UP_150)
  }
  const bez = (s: number, out: THREE.Vector3) => {
    const u = 1 - s
    out.set(0, 0, 0)
    out.addScaledVector(arcP0, u * u)
    out.addScaledVector(arcP1, 2 * u * s)
    out.addScaledVector(arcP2, s * s)
    return out
  }

  internal.custom = (cp, _p4, time) => {
    // 笔触逐条显影
    for (let i = 0; i < strokeMats.length; i++) {
      strokeMats[i].opacity = 0.8 * clamp01(cp * 1.7 - i * 0.14)
    }
    if (cp < 0.9) {
      arcMat.opacity = 0
      puffMat.opacity = 0
      return
    }
    // 每 ~20s 一次抛射；抬臂时序：18.3–19.8s 抬起，抛射后 2s 回落
    const tl = time % 20
    let armT: number
    if (tl < FLIGHT) armT = 1
    else if (tl < FLIGHT + 2) armT = 1 - (tl - FLIGHT) / 2
    else if (tl > 18.3) armT = clamp01((tl - 18.3) / 1.5)
    else armT = 0
    armT = armT * armT * (3 - 2 * armT)
    armPivot.rotation.z = ARM_REST + (ARM_LAUNCH - ARM_REST) * armT
    updateLaunchPoint()
    if (tl < FLIGHT) {
      arcMat.opacity = 0.85
      for (let j = 0; j < ARC_N; j++) {
        const age = j * 0.016
        const s = (tl - age) / FLIGHT
        if (s <= 0) {
          arcPos[j * 3 + 1] = -1000
          continue
        }
        bez(Math.min(1, s), bezTmp)
        const spread = age * 2.2
        arcPos[j * 3] = bezTmp.x + arcJit[j * 3] * spread
        arcPos[j * 3 + 1] = bezTmp.y + arcJit[j * 3 + 1] * spread
        arcPos[j * 3 + 2] = bezTmp.z + arcJit[j * 3 + 2] * spread
      }
      arcGeo.attributes.position.needsUpdate = true
      puffMat.opacity = 0
    } else {
      arcMat.opacity = 0
      // 落地扬尘 1.6s
      const pt = tl - FLIGHT
      if (pt < 1.6) {
        puffMat.opacity = 0.5 * (1 - pt / 1.6)
        for (let j = 0; j < PUFF_N; j++) {
          puffPos[j * 3] = landP.x + puffDir[j * 3] * pt
          puffPos[j * 3 + 1] = landP.y + 0.5 + puffDir[j * 3 + 1] * pt - pt * pt * 2
          puffPos[j * 3 + 2] = landP.z + puffDir[j * 3 + 2] * pt
        }
        puffGeo.attributes.position.needsUpdate = true
      } else {
        puffMat.opacity = 0
      }
    }
  }
  return internal
}

/* ---------------- 3. 地光灯塔（heliostat-terraces） ---------------- */
/* 月夜收集地球反照：75 面凹面镜立于坑壁基座、镜心亮蓝点，数十道蓝色
   光束汇聚到 36m 桁架塔顶的蓝色棱镜；棱镜自转呼吸，蓝光照亮坑底。 */

/** 两点间圆柱（桁架/光束合并用；+Y 对齐 p1→p2，底部在 p1） */
function tubeBetween(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  rBottom: number,
  rTop: number,
  seg = 5,
): THREE.BufferGeometry {
  const dir = p2.clone().sub(p1)
  const len = dir.length()
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, seg, 1, true)
  geo.translate(0, len / 2, 0)
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
  geo.translate(p1.x, p1.y, p1.z)
  return geo
}

function buildEarthlightBeacon(ctx: Ctx): EntryInternal {
  const def = ARTWORK_MAP['heliostat-terraces']
  const { internal, local } = makeBase(def)
  const rng = mulberry32(4402)
  const c = local(def.position.x, def.position.z)
  const TOWER_H = 36

  // 凹面镜（浅碟 LatheGeometry，InstancedMesh，姿态固定——地球不动）
  const profile: THREE.Vector2[] = []
  for (let i = 0; i <= 8; i++) {
    const r = (i / 8) * 4.2
    profile.push(new THREE.Vector2(r, (r * r) / 38))
  }
  const mirrorGeo = new THREE.LatheGeometry(profile, 14)
  const mirrorMat = mkm({
    color: '#7e93ac',
    metalness: 1,
    roughness: 0.28,
    emissive: new THREE.Color('#16345c'),
    emissiveIntensity: 1.0,
    envMapIntensity: 0.9,
    side: THREE.DoubleSide,
  })
  internal.uniforms.push(patchMaterial(mirrorMat, { stagger: 'hash', sink: 6, scale0: 0.25 }))
  const ROWS = [120, 140, 158, 175, 192]
  const PER_ROW = 15
  const M_N = ROWS.length * PER_ROW
  const mirrors = new THREE.InstancedMesh(mirrorGeo, mirrorMat, M_N)
  // 坑壁基座（外排更高，读出环形山内壁的层次）
  const pedGeos: THREE.BufferGeometry[] = []
  const mirrorPts = new Float32Array(M_N * 3)
  const beamGeos: THREE.BufferGeometry[] = []
  {
    const dummy = new THREE.Object3D()
    const up = new THREE.Vector3(0, 1, 0)
    const q = new THREE.Quaternion().setFromUnitVectors(up, ctx.earthDir)
    const prismPos = new THREE.Vector3(c.x, c.y + TOWER_H + 3.2, c.z)
    let mi = 0
    for (let r = 0; r < ROWS.length; r++) {
      const pedH = 2 + r * 1.9
      for (let k = 0; k < PER_ROW; k++) {
        const a = (k / PER_ROW) * Math.PI * 2 + r * 0.33 + rng() * 0.12
        const wx = def.position.x + Math.cos(a) * ROWS[r]
        const wz = def.position.z + Math.sin(a) * ROWS[r]
        const p = local(wx, wz)
        const my = p.y + pedH + 1.1
        dummy.position.set(p.x, my, p.z)
        dummy.quaternion.copy(q)
        dummy.rotateX((rng() - 0.5) * 0.05)
        dummy.rotateZ((rng() - 0.5) * 0.05)
        dummy.scale.setScalar(0.9 + rng() * 0.25)
        dummy.updateMatrix()
        mirrors.setMatrixAt(mi, dummy.matrix)
        // 基座
        const ped = new THREE.CylinderGeometry(0.55, 0.8, pedH + 1.2, 6)
        ped.translate(p.x, p.y + (pedH + 1.2) / 2 - 0.3, p.z)
        pedGeos.push(ped)
        // 镜心蓝光点
        mirrorPts[mi * 3] = p.x + ctx.earthDir.x * 1.2
        mirrorPts[mi * 3 + 1] = my + ctx.earthDir.y * 1.2
        mirrorPts[mi * 3 + 2] = p.z + ctx.earthDir.z * 1.2
        // 汇聚光束（镜 → 棱镜，顶亮底暗）
        const bg = tubeBetween(
          new THREE.Vector3(mirrorPts[mi * 3], mirrorPts[mi * 3 + 1], mirrorPts[mi * 3 + 2]),
          prismPos,
          0.85,
          0.16,
          5,
        )
        const bLen = bg.attributes.position.count
        const bCol = new Float32Array(bLen * 3)
        for (let vi = 0; vi < bLen; vi++) {
          const t = clamp01((bg.attributes.position.getY(vi) - my) / Math.max(1, prismPos.y - my))
          bCol[vi * 3] = 0.08 + t * 0.4
          bCol[vi * 3 + 1] = 0.14 + t * 0.62
          bCol[vi * 3 + 2] = 0.34 + t * 1.35
        }
        bg.setAttribute('color', new THREE.BufferAttribute(bCol, 3))
        beamGeos.push(bg)
        mi++
      }
    }
  }
  mirrors.castShadow = true
  internal.group.add(mirrors)
  const pedMerged = mergeGeometries(pedGeos)!
  pedGeos.forEach((g) => g.dispose())
  const pedMat = mkm({ color: '#2a2723', roughness: 0.95, metalness: 0.05 })
  internal.uniforms.push(patchMaterial(pedMat, { stagger: 'hash', sink: 6, scale0: 0.4 }))
  const peds = new THREE.Mesh(pedMerged, pedMat)
  peds.castShadow = true
  internal.group.add(peds)

  // 镜心蓝光点群
  const mptGeo = new THREE.BufferGeometry()
  mptGeo.setAttribute('position', new THREE.BufferAttribute(mirrorPts, 3))
  const mptMat = new THREE.PointsMaterial({
    color: new THREE.Color(0.5, 0.85, 1.9),
    size: 5.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  })
  const mpts = new THREE.Points(mptGeo, mptMat)
  mpts.frustumCulled = false
  internal.group.add(mpts)

  // 汇聚光束（75 条合并为单网格，vertexColors 顶亮底暗）
  const beamMerged = mergeGeometries(beamGeos)!
  beamGeos.forEach((g) => g.dispose())
  const beamMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  })
  const beams = new THREE.Mesh(beamMerged, beamMat)
  beams.frustumCulled = false
  internal.group.add(beams)

  // 桁架塔（36m：4 根收分主腿 + 每层横杆与斜撑，合并为单网格）
  const towerGeos: THREE.BufferGeometry[] = []
  const spread = (y: number) => 2.0 - (2.0 - 0.6) * (y / TOWER_H)
  const corner = (i: number, y: number) => {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    const s = spread(y)
    return new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s)
  }
  for (let i = 0; i < 4; i++) {
    towerGeos.push(tubeBetween(corner(i, 0), corner(i, TOWER_H), 0.17, 0.12, 5))
  }
  const LEVELS = 6
  for (let l = 0; l < LEVELS; l++) {
    const y0 = (l / LEVELS) * TOWER_H
    const y1 = ((l + 1) / LEVELS) * TOWER_H
    for (let i = 0; i < 4; i++) {
      towerGeos.push(tubeBetween(corner(i, y1), corner((i + 1) % 4, y1), 0.07, 0.07, 4))
      // 交替斜撑
      if (l % 2 === 0) towerGeos.push(tubeBetween(corner(i, y0), corner((i + 1) % 4, y1), 0.055, 0.055, 4))
      else towerGeos.push(tubeBetween(corner((i + 1) % 4, y0), corner(i, y1), 0.055, 0.055, 4))
    }
  }
  const deck = new THREE.CylinderGeometry(1.5, 1.5, 0.5, 10)
  deck.translate(0, TOWER_H + 0.25, 0)
  towerGeos.push(deck)
  const towerMerged = mergeGeometries(towerGeos)!
  towerGeos.forEach((g) => g.dispose())
  const towerMat = mkm({ color: '#9a958a', metalness: 0.65, roughness: 0.38 })
  internal.uniforms.push(
    patchMaterial(towerMat, { stagger: 'attrY', sink: 0, scale0: 0.8, rowMin: 0, rowMax: TOWER_H, growY: true }),
  )
  const tower = new THREE.Mesh(towerMerged, towerMat)
  tower.position.set(c.x, c.y, c.z)
  tower.castShadow = true
  internal.group.add(tower)

  // 蓝色棱镜（八面体，自转 + 呼吸）
  const prismMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1.35, 2.6), fog: false })
  const prism = new THREE.Mesh(new THREE.OctahedronGeometry(2.5), prismMat)
  prism.position.set(c.x, c.y + TOWER_H + 3.2, c.z)
  internal.group.add(prism)

  const glowMat = new THREE.SpriteMaterial({
    map: makeGlowTex('110,170,255'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const glow = new THREE.Sprite(glowMat)
  glow.scale.setScalar(46)
  glow.position.copy(prism.position)
  internal.group.add(glow)

  // 坑底蓝色光池
  const poolMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.3, 0.6, 1.4),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const pool = new THREE.Mesh(new THREE.CircleGeometry(58, 28), poolMat)
  pool.rotation.x = -Math.PI / 2
  pool.position.set(c.x, c.y + 0.6, c.z)
  internal.group.add(pool)

  // 棱镜蓝光（唯一一盏点光，不投影）
  const prismLight = new THREE.PointLight('#6fb7ff', 0, 320, 2)
  prismLight.position.copy(prism.position)
  prismLight.castShadow = false
  internal.group.add(prismLight)

  internal.custom = (cp, p4, time) => {
    const breath = 0.5 + Math.sin(time * 1.15) * 0.5
    prism.rotation.y = time * 0.4
    prism.rotation.x = Math.sin(time * 0.23) * 0.15
    mptMat.opacity = cp * (0.5 + p4 * 0.3 + breath * 0.2)
    beamMat.opacity = cp * (0.06 + p4 * 0.14 + breath * 0.05 * cp)
    glowMat.opacity = cp * (0.35 + p4 * 0.3 + breath * 0.2 * cp)
    poolMat.opacity = p4 * (0.1 + breath * 0.06)
    prismLight.intensity = p4 * (500 + 260 * breath)
  }
  return internal
}

/* ---------------- 4. 月震光原（he3-grid） ---------------- */
/* 2016 根拾震桩插满微凹盆地：桩顶冷白光点，每 7–12s 一圈圈同心
   月震光环扫过全阵，波峰处桩顶光显著增亮。 */

function buildSeismicMeadow(): EntryInternal {
  const def = ARTWORK_MAP['he3-grid']
  const { internal } = makeBase(def)
  const rng = mulberry32(6607)
  const GX = 56
  const GZ = 36
  const COUNT = GX * GZ
  const SPACING = 14

  // 拾震桩（InstancedMesh 细杆，growY 逐片升起）
  const stakeGeo = new THREE.CylinderGeometry(0.06, 0.1, 1, 4)
  stakeGeo.translate(0, 0.5, 0)
  const stakeMat = mkm({ color: '#54504a', roughness: 0.7, metalness: 0.4 })
  internal.uniforms.push(patchMaterial(stakeMat, { stagger: 'hash', sink: 0, scale0: 1, growY: true }))
  const stakes = new THREE.InstancedMesh(stakeGeo, stakeMat, COUNT)
  const tipPos = new Float32Array(COUNT * 3)
  const tipCol = new Float32Array(COUNT * 3)
  {
    const dummy = new THREE.Object3D()
    let si = 0
    for (let gx = 0; gx < GX; gx++) {
      for (let gz = 0; gz < GZ; gz++) {
        const lx = (gx - (GX - 1) / 2) * SPACING + (rng() - 0.5) * 9
        const lz = (gz - (GZ - 1) / 2) * SPACING + (rng() - 0.5) * 9
        const wx = def.position.x + lx
        const wz = def.position.z + lz
        const y = terrainHeight(wx, wz)
        const h = 2.6 + rng() * 2.6
        dummy.position.set(lx, y, lz)
        dummy.scale.set(1, h, 1)
        dummy.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.05)
        dummy.updateMatrix()
        stakes.setMatrixAt(si, dummy.matrix)
        tipPos[si * 3] = lx
        tipPos[si * 3 + 1] = y + h + 0.15
        tipPos[si * 3 + 2] = lz
        tipCol[si * 3] = 0.2
        tipCol[si * 3 + 1] = 0.24
        tipCol[si * 3 + 2] = 0.3
        si++
      }
    }
  }
  internal.group.add(stakes)

  // 桩顶冷白光点（Points + vertexColors，同心光环波扫过）
  const tipGeo = new THREE.BufferGeometry()
  tipGeo.setAttribute('position', new THREE.BufferAttribute(tipPos, 3))
  tipGeo.setAttribute('color', new THREE.BufferAttribute(tipCol, 3))
  const tipMat = new THREE.PointsMaterial({
    size: 2.6,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  })
  const tips = new THREE.Points(tipGeo, tipMat)
  tips.frustumCulled = false
  internal.group.add(tips)

  // 月震波（随机震中，周期 7–12s，30% 概率双波叠加）
  const waves: { x: number; z: number; t0: number }[] = []
  let nextWave = 4
  const waveRng = mulberry32(9182)
  const FIELD_X = (GX * SPACING) / 2
  const FIELD_Z = (GZ * SPACING) / 2

  internal.custom = (cp, _p4, time) => {
    const master = clamp01(cp * 1.6 - 0.5)
    tipMat.opacity = master * 0.95
    if (master <= 0.01) return
    if (time >= nextWave) {
      waves.push({
        x: (waveRng() - 0.5) * FIELD_X * 1.6,
        z: (waveRng() - 0.5) * FIELD_Z * 1.6,
        t0: time,
      })
      if (waveRng() < 0.3) {
        waves.push({
          x: (waveRng() - 0.5) * FIELD_X * 1.6,
          z: (waveRng() - 0.5) * FIELD_Z * 1.6,
          t0: time + 0.4,
        })
      }
      nextWave = time + 7 + waveRng() * 5
    }
    // 原地清理老波（无分配）
    for (let i = waves.length - 1; i >= 0; i--) {
      if (time - waves[i].t0 > 11) waves.splice(i, 1)
    }
    for (let i = 0; i < COUNT; i++) {
      const px = tipPos[i * 3]
      const pz = tipPos[i * 3 + 2]
      let v = 0
      for (const w of waves) {
        const d = Math.hypot(px - w.x, pz - w.z)
        const band = (d - (time - w.t0) * 110) / 20
        v += Math.exp(-band * band) * Math.exp(-(time - w.t0) / 8)
      }
      const e = clamp01(v * 1.5)
      tipCol[i * 3] = (0.2 + e * 1.4) * master
      tipCol[i * 3 + 1] = (0.24 + e * 1.75) * master
      tipCol[i * 3 + 2] = (0.3 + e * 2.1) * master
    }
    tipGeo.attributes.color.needsUpdate = true
  }
  return internal
}

/* ---------------- 5. 烧结玻璃河（dust-meridian） ---------------- */
/* 原位烧结玻璃河：600m 蜿蜒玻璃条带 + 6 台菲涅尔透镜架，
   明亮光斑沿河缓慢移动；P3 从月壤色渐变为玻璃质感。 */

function buildSinterRiver(ctx: Ctx): EntryInternal {
  const def = ARTWORK_MAP['dust-meridian']
  const { internal } = makeBase(def)
  const sampleY = (lx: number, lz: number) => terrainHeight(lx + def.position.x, lz + def.position.z)

  // 河身样条（局部坐标）
  const riverPts = [
    new THREE.Vector3(-320, 0, -110),
    new THREE.Vector3(-130, 0, -50),
    new THREE.Vector3(50, 0, 20),
    new THREE.Vector3(240, 0, -20),
    new THREE.Vector3(410, 0, 120),
    new THREE.Vector3(600, 0, 260),
  ]
  const curve = new THREE.CatmullRomCurve3(riverPts)
  const riverGeo = ribbonFromCurve(curve, 170, (t) => 11.5 + Math.sin(t * 8.3 + 1.2) * 3.5, 0.3, 46, sampleY)
  const riverMat = mkm({
    color: '#6e6a5e',
    metalness: 0.05,
    roughness: 0.95,
    envMapIntensity: 1.6,
    side: THREE.DoubleSide,
  })
  internal.uniforms.push(patchMaterial(riverMat, { stagger: 'none', sink: 1.5, scale0: 0.98 }))
  const river = new THREE.Mesh(riverGeo, riverMat)
  river.receiveShadow = true
  internal.group.add(river)

  // 菲涅尔透镜架 ×6（支架合并 + 半透明透镜合并）
  const frameGeos: THREE.BufferGeometry[] = []
  const lensGeos: THREE.BufferGeometry[] = []
  const sunAz = Math.atan2(ctx.sunDir.x, ctx.sunDir.z)
  const tmpP = new THREE.Vector3()
  for (let f = 0; f < 6; f++) {
    const t = 0.08 + f * 0.17
    curve.getPoint(t, tmpP)
    const side = f % 2 === 0 ? 1 : -1
    const fx = tmpP.x + side * 14
    const fz = tmpP.z + side * 6
    const fy = sampleY(fx, fz)
    // 三脚支架
    for (let leg = 0; leg < 3; leg++) {
      const a = (leg / 3) * Math.PI * 2 + sunAz
      const legGeo = new THREE.CylinderGeometry(0.1, 0.14, 6.4, 4)
      legGeo.translate(0, 3.2, 0)
      legGeo.rotateZ(0.34)
      legGeo.rotateY(a)
      legGeo.translate(fx, fy, fz)
      frameGeos.push(legGeo)
    }
    // 透镜框（朝向太阳倾斜）
    const rim = new THREE.TorusGeometry(2.3, 0.14, 6, 20)
    rim.rotateX(-0.62)
    rim.rotateY(sunAz)
    rim.translate(fx, fy + 6.6, fz)
    frameGeos.push(rim)
    const lens = new THREE.CylinderGeometry(2.2, 2.2, 0.09, 18)
    lens.rotateX(-0.62)
    lens.rotateY(sunAz)
    lens.translate(fx, fy + 6.6, fz)
    lensGeos.push(lens)
  }
  const frameMerged = mergeGeometries(frameGeos)!
  frameGeos.forEach((g) => g.dispose())
  const frameMat = mkm({ color: '#6b665b', roughness: 0.6, metalness: 0.5 })
  internal.uniforms.push(patchMaterial(frameMat, { stagger: 'none', sink: 5, scale0: 0.4 }))
  const frames = new THREE.Mesh(frameMerged, frameMat)
  frames.castShadow = true
  internal.group.add(frames)

  const lensMerged = mergeGeometries(lensGeos)!
  lensGeos.forEach((g) => g.dispose())
  const lensMat = mkm({
    color: '#cfe2ee',
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  internal.uniforms.push(patchMaterial(lensMat, { stagger: 'none', sink: 5, scale0: 0.4 }))
  internal.group.add(new THREE.Mesh(lensMerged, lensMat))

  // 移动光斑（模拟太阳角度变化的闪耀带）
  const glintMat = new THREE.SpriteMaterial({
    map: makeGlowTex('255,236,190'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const glint = new THREE.Sprite(glintMat)
  glint.scale.setScalar(24)
  internal.group.add(glint)

  const cRaw = new THREE.Color('#6e6a5e')
  const cGlass = new THREE.Color('#181a12')
  internal.custom = (cp, _p4, time) => {
    // P3：从月壤色渐变为玻璃质感（软件渲染下 roughness/metalness 惰性）
    const e = easeOutCubic(clamp01(cp))
    riverMat.color.copy(cRaw).lerp(cGlass, e)
    riverMat.roughness = 0.95 - 0.87 * e
    riverMat.metalness = 0.05 + 0.85 * e
    // 光斑沿河移动
    if (cp > 0.95) {
      const t = (time * 0.025) % 1
      curve.getPoint(t, tmpP)
      glint.position.set(tmpP.x, sampleY(tmpP.x, tmpP.z) + 1.4, tmpP.z)
      glintMat.opacity = 0.45 + Math.sin(time * 2.1) * 0.18
    } else {
      glintMat.opacity = 0
    }
  }
  return internal
}

/* ---------------- 6. 百万年小径（echo-array） ---------------- */
/* 保质期一百万年的足迹小径：约 3000 枚压痕从着陆场延伸到地平线，
   起点黑色玄武岩碑刻字；六件中唯一完全静止的作品。 */

function makeInscriptionTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 720
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#141218'
  ctx.fillRect(0, 0, 512, 720)
  ctx.strokeStyle = 'rgba(216,196,150,0.55)'
  ctx.lineWidth = 3
  ctx.strokeRect(26, 26, 460, 668)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#d8c896'
  ctx.font = '46px Georgia, "Songti SC", serif'
  ctx.fillText('这条路预计保存', 256, 160)
  ctx.font = '62px Georgia, "Songti SC", serif'
  ctx.fillText('1,000,000 年', 256, 262)
  ctx.font = '22px Georgia, serif'
  ctx.fillStyle = 'rgba(216,200,150,0.8)'
  ctx.fillText('THIS PATH IS EXPECTED TO LAST', 256, 350)
  ctx.fillText('ONE MILLION YEARS', 256, 388)
  ctx.font = '18px Georgia, "Songti SC", serif'
  ctx.fillStyle = 'rgba(216,200,150,0.55)'
  ctx.fillText('静海纪元 · 2029 — 1,002,029', 256, 630)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function buildMillionYearPath(): EntryInternal {
  const def = ARTWORK_MAP['echo-array']
  const { internal } = makeBase(def)

  // 路径：着陆场 → 穿过展区 → 地平线（局部坐标，起点在世界系 (150,130)）
  const dx = def.position.x
  const dz = def.position.z
  const pathPts = [
    new THREE.Vector3(150 - dx, 0, 130 - dz),
    new THREE.Vector3(-80 - dx, 0, 180 - dz),
    new THREE.Vector3(-350 - dx, 0, 240 - dz),
    new THREE.Vector3(-750 - dx, 0, 250 - dz),
    new THREE.Vector3(-1250 - dx, 0, 330 - dz),
    new THREE.Vector3(-1900 - dx, 0, 550 - dz),
    new THREE.Vector3(-2700 - dx, 0, 1000 - dz),
    new THREE.Vector3(-3400 - dx, 0, 1600 - dz),
  ]
  const curve = new THREE.CatmullRomCurve3(pathPts)
  const N = 2300
  const pts = curve.getSpacedPoints(N)
  const sampleY = (lx: number, lz: number) => terrainHeight(lx + dx, lz + dz)

  // 足迹压痕（InstancedMesh 扁平椭圆，远端渐隐）
  const footGeo = new THREE.CircleGeometry(0.38, 8)
  footGeo.rotateX(-Math.PI / 2)
  footGeo.scale(0.72, 1, 1.65)
  const footMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  internal.uniforms.push(patchMaterial(footMat, { stagger: 'hash', sink: 0.5, scale0: 0.5 }))
  const feet = new THREE.InstancedMesh(footGeo, footMat, N)
  {
    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    const tan = new THREE.Vector3()
    for (let i = 0; i < N; i++) {
      const p = pts[i]
      tan.copy(pts[Math.min(N - 1, i + 1)]).sub(p)
      const yaw = Math.atan2(tan.x, tan.z)
      const side = (i % 2 === 0 ? 1 : -1) * 0.36
      const x = p.x + Math.cos(yaw) * side
      const z = p.z - Math.sin(yaw) * side
      dummy.position.set(x, sampleY(x, z) + 0.07, z)
      dummy.rotation.set(0, yaw, 0)
      dummy.scale.setScalar(0.9 + (i % 5) * 0.05)
      dummy.updateMatrix()
      feet.setMatrixAt(i, dummy.matrix)
      // 远端渐隐（颜色向月壤靠拢）
      const t = i / N
      const f = clamp01((t - 0.45) / 0.5)
      col.setRGB(0.16 + f * 0.39, 0.15 + f * 0.38, 0.13 + f * 0.35)
      feet.setColorAt(i, col)
    }
  }
  feet.renderOrder = 1
  internal.group.add(feet)

  // 玄武岩碑（路径起点，growY）——夜间以一盏守夜灯照亮碑面
  const start = pts[0]
  const tan0 = new THREE.Vector3().copy(pts[1]).sub(pts[0])
  const yaw0 = Math.atan2(-tan0.x, -tan0.z)
  const steleMat = mkm({ color: '#16141a', roughness: 0.35, metalness: 0.2 })
  internal.uniforms.push(
    patchMaterial(steleMat, { stagger: 'attrY', sink: 0, scale0: 0.8, rowMin: 0, rowMax: 3.2, growY: true }),
  )
  const stele = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.2, 0.55), steleMat)
  const sx = start.x + Math.cos(yaw0) * 2.5
  const sz = start.z - Math.sin(yaw0) * 2.5
  const sy = sampleY(sx, sz)
  stele.position.set(sx, sy + 1.6, sz)
  stele.rotation.y = yaw0
  stele.castShadow = true
  internal.group.add(stele)

  // 刻字面
  const insc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.76, 2.48),
    new THREE.MeshBasicMaterial({ map: makeInscriptionTexture(), transparent: true }),
  )
  insc.position.set(sx + Math.sin(yaw0) * 0.29, sy + 1.72, sz + Math.cos(yaw0) * 0.29)
  insc.rotation.y = yaw0
  internal.group.add(insc)

  // 守夜灯：碑前地面一盏低亮度暖光点（六件作品中唯一照明碑体）
  const vigil = new THREE.PointLight('#ffca7a', 14, 16, 2)
  vigil.position.set(sx + Math.sin(yaw0) * 2.2, sy + 0.5, sz + Math.cos(yaw0) * 2.2)
  internal.group.add(vigil)
  // 灯座
  const lampBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.16, 0.5, 8),
    mkm({ color: '#3a3833', metalness: 0.5, roughness: 0.5 }),
  )
  lampBase.position.set(vigil.position.x, sy + 0.25, vigil.position.z)
  internal.group.add(lampBase)

  // 完全静止：无 custom
  return internal
}

/* ---------------- 汇总 ---------------- */

export function createArtworks(scene: THREE.Scene, ctx: Ctx): ArtworksBundle {
  const builders: (() => EntryInternal)[] = [
    () => buildEclipseMeridian(ctx),
    buildBallisticCalligraphy,
    () => buildEarthlightBeacon(ctx),
    buildSeismicMeadow,
    () => buildSinterRiver(ctx),
    buildMillionYearPath,
  ]
  const entries: EntryInternal[] = builders.map((b) => b())
  for (const e of entries) scene.add(e.group)

  const entryById = new Map<ArtworkId, ArtworkEntry>(entries.map((e) => [e.id, e]))
  const pickMeshes = entries.map((e) => e.pickMesh)

  return {
    entries,
    entryById,
    pickMeshes,
    update: (progress, p4, time) => {
      for (const e of entries) e.update(progress[e.id], p4, time)
    },
    setSelected: (id) => {
      for (const e of entries) {
        e.setSelected(e.id === id)
        // 选中某件时，其余作品降为银灰（teliabyen 式焦点处理）
        e.dimTarget = id === null ? 0 : e.id === id ? 0 : 0.85
      }
    },
  }
}

export const ARTWORK_ORDER: ArtworkId[] = ARTWORKS.map((a) => a.id)
