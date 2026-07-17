import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { ARTWORKS, ARTWORK_MAP, PHASES, type ArtworkId } from '../data/exhibition'
import { createScene } from './scene'
import { createEarth } from './earth'
import { createTerrain, terrainHeight } from './terrain'
import { createArtworks } from './artworks'
import { createPhases } from './phases'
import { createLabels } from './labels'
import { createCameraRig } from './controls'
import { damp } from './utils'

export interface RuntimeCallbacks {
  onHover: (id: ArtworkId | null) => void
  onSelect: (id: ArtworkId | null) => void
  /** 导览到达第 index 站 */
  onTourStop: (index: number, id: ArtworkId) => void
  /** 用户手动介入（打断导览/飞行） */
  onUserInteract: () => void
}

export interface ExhibitRuntime {
  /** 设置 5 阶段原始权重（长度 5，内部归一化并阻尼过渡） */
  setStageTargets: (values: number[]) => void
  /** 立即将阶段插值收敛到目标（无过渡，用于阶段直达） */
  snapStageTargets: (values: number[]) => void
  /** 当前插值系数（只读引用） */
  readonly stageLerp: Float32Array
  /** 各艺术品建造进度 */
  readonly construction: Record<ArtworkId, number>
  focusArtwork: (id: ArtworkId, duration?: number) => void
  flyToPhase: (phaseId: number) => void
  /** 相机立即跳到某阶段预设机位（无动画） */
  jumpToPhase: (phaseId: number) => void
  /** 相机立即跳到某艺术品特写机位并选中（无动画，用于 ?artwork= 直达） */
  jumpToArtwork: (id: ArtworkId) => void
  selectArtwork: (id: ArtworkId | null) => void
  startTour: () => void
  stopTour: () => void
  playIntro: () => void
  resize: (w: number, h: number) => void
  dispose: () => void
}

export function createRuntime(
  canvas: HTMLCanvasElement,
  overlay: HTMLElement,
  cb: RuntimeCallbacks,
): ExhibitRuntime {
  const lxT0 = performance.now()
  const lxMark = (name: string) =>
    console.debug(`[lx] ${name} +${((performance.now() - lxT0) / 1000).toFixed(2)}s`)
  lxMark('runtime start')
  const bundle = createScene(canvas)
  const { scene, camera, renderer } = bundle
  lxMark('scene created')

  const terrain = createTerrain(scene, bundle.software ? 1 : renderer.capabilities.getMaxAnisotropy())
  lxMark('terrain created')
  const earth = createEarth()
  scene.add(earth.group)
  lxMark('earth created')

  /* ---------------- 环境反射：程序化天空 → PMREM ---------------- */
  // 软件渲染跳过：PMREM 预滤波要多趟立方体贴图绘制与着色器编译，SwiftShader 上极慢
  if (!bundle.software) {
    const pmrem = new THREE.PMREMGenerator(renderer)
    const skyScene = new THREE.Scene()
    skyScene.add(new THREE.Mesh(
      new THREE.SphereGeometry(100, 16, 12),
      new THREE.MeshBasicMaterial({ color: '#050508', side: THREE.BackSide }),
    ))
    // 太阳（亮盘，给镜面高光；强度压在 bloom 阈值附近避免镜阵过曝）
    const sunBall = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 12, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(11, 9.2, 7), fog: false }),
    )
    sunBall.position.copy(bundle.sunDir).multiplyScalar(80)
    skyScene.add(sunBall)
    // 地球（蓝色反射源）
    const earthBall = new THREE.Mesh(
      new THREE.SphereGeometry(6, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.2, 4.5), fog: false }),
    )
    earthBall.position.copy(earth.worldPosition).normalize().multiplyScalar(75)
    skyScene.add(earthBall)
    const envRT = pmrem.fromScene(skyScene, 0.12)
    scene.environment = envRT.texture
    scene.environmentIntensity = 0.5
    pmrem.dispose()
  }

  const earthDir = earth.worldPosition.clone().normalize()
  const ctx = { earthDir, sunDir: bundle.sunDir }

  const artworks = createArtworks(scene, ctx)
  const phases = createPhases(scene, earth.worldPosition)
  lxMark('artworks+phases created')

  const rig = createCameraRig(camera, canvas)

  /* ---------------- 后处理（MSAA + bloom + 胶片分级） ---------------- */
  // 软件渲染：无 MSAA、bloom 降分辨率——SwiftShader 每帧填充成本数百倍于硬件
  const rt = new THREE.WebGLRenderTarget(1, 1, {
    samples: bundle.software ? 0 : 4,
    type: THREE.HalfFloatType,
  })
  const composer = new EffectComposer(renderer, rt)
  composer.addPass(new RenderPass(scene, camera))
  // 软件渲染跳过 bloom：5 级 mip 模糊在 SwiftShader 是每帧主要填充成本之一
  if (!bundle.software) {
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(720, 450), 0.32, 0.35, 1.0)
    composer.addPass(bloomPass)
  }
  composer.addPass(new OutputPass())
  // 胶片颗粒 + 暗角 + 冷调分级
  const gradePass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      varying vec2 vUv;
      float lxHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      void main() {
        vec3 col = texture2D(tDiffuse, vUv).rgb;
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        // 冷调分级：阴影偏蓝、高光偏暖
        col = mix(col, col * vec3(0.95, 0.99, 1.07), (1.0 - smoothstep(0.0, 0.42, lum)) * 0.45);
        col = mix(col, col * vec3(1.05, 1.0, 0.93), smoothstep(0.55, 1.0, lum) * 0.3);
        // 暗角
        vec2 q = vUv - 0.5;
        col *= 1.0 - dot(q, q) * 0.52;
        // 胶片颗粒
        float g = lxHash(vUv * 913.0 + fract(uTime * 0.37) * 7.0) - 0.5;
        col += g * 0.026;
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
  composer.addPass(gradePass)

  /* ---------------- 阶段插值 ---------------- */
  const stageLerp = new Float32Array([1, 0, 0, 0, 0])
  const rawTarget = new Float32Array([1, 0, 0, 0, 0])
  const normalized = new Float32Array(5)

  const setStageTargets = (values: number[]) => {
    for (let i = 0; i < 5; i++) rawTarget[i] = Math.max(0, values[i] ?? 0)
  }

  const snapStageTargets = (values: number[]) => {
    setStageTargets(values)
    let sum = 0
    for (let i = 0; i < 5; i++) sum += rawTarget[i]
    if (sum < 1e-4) sum = 1
    for (let i = 0; i < 5; i++) stageLerp[i] = rawTarget[i] / sum
  }

  /* ---------------- 拾取 ---------------- */
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  let pointerDirty = false
  let hoverId: ArtworkId | null = null
  let downX = 0
  let downY = 0

  const pickAt = (clientX: number, clientY: number): ArtworkId | null => {
    const rect = canvas.getBoundingClientRect()
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    const hits = raycaster.intersectObjects(artworks.pickMeshes, false)
    if (hits.length > 0) {
      return (hits[0].object.userData.artworkId as ArtworkId) ?? null
    }
    return null
  }

  const onPointerMove = (e: PointerEvent) => {
    pointer.x = e.clientX
    pointer.y = e.clientY
    pointerDirty = true
  }
  const onPointerDown = (e: PointerEvent) => {
    downX = e.clientX
    downY = e.clientY
  }
  const onPointerUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return
    const id = pickAt(e.clientX, e.clientY)
    if (id) {
      selectArtwork(id)
      focusArtwork(id)
    } else {
      selectArtwork(null)
    }
  }
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)

  /* ---------------- 选中 ---------------- */
  const labels = createLabels(
    overlay,
    artworks.entries,
    (id) => {
      selectArtwork(id as ArtworkId)
      focusArtwork(id as ArtworkId)
    },
  )

  const selectArtwork = (id: ArtworkId | null) => {
    artworks.setSelected(id)
    labels.setActive(id)
    cb.onSelect(id)
  }

  /* ---------------- 聚焦 / 飞行 ---------------- */
  const computeFocusPose = (id: ArtworkId) => {
    const def = ARTWORK_MAP[id]
    const fx = def.focusPoint?.x ?? def.position.x
    const fz = def.focusPoint?.z ?? def.position.z
    const baseY = terrainHeight(fx, fz)
    const centerDir = new THREE.Vector3(fx, 0, fz)
    if (centerDir.lengthSq() < 1) centerDir.set(1, 0, 0.6)
    centerDir.normalize()
    // 微缩模型式取景：低俯角、作品充满画面，构图带上天空与地球
    const side = new THREE.Vector3(-centerDir.z, 0, centerDir.x)
    const dist = def.focusDist ?? def.footprint * 1.45 + 130
    const pos = new THREE.Vector3(
      fx + centerDir.x * dist + side.x * dist * 0.38,
      baseY + (def.focusHeight ?? def.footprint * 0.58 + 55),
      fz + centerDir.z * dist + side.z * dist * 0.38,
    )
    const target = new THREE.Vector3(fx, baseY + (def.focusTargetHeight ?? def.footprint * 0.08), fz)
    return { pos, target }
  }

  const focusArtwork = (id: ArtworkId, duration = 2.6) => {
    const { pos, target } = computeFocusPose(id)
    rig.flyTo(pos, target, duration)
  }

  const jumpToArtwork = (id: ArtworkId) => {
    const { pos, target } = computeFocusPose(id)
    rig.jumpTo(pos, target)
    selectArtwork(id)
  }

  const flyToPhase = (phaseId: number) => {
    const p = PHASES[phaseId]
    if (!p) return
    rig.flyTo(
      new THREE.Vector3(...p.camera.position),
      new THREE.Vector3(...p.camera.target),
      3.0,
    )
  }

  const jumpToPhase = (phaseId: number) => {
    const p = PHASES[phaseId]
    if (!p) return
    rig.jumpTo(
      new THREE.Vector3(...p.camera.position),
      new THREE.Vector3(...p.camera.target),
    )
  }

  const playIntro = () => {
    const p = PHASES[0].camera
    rig.flyTo(new THREE.Vector3(...p.position), new THREE.Vector3(...p.target), 4.2)
  }

  /* ---------------- 导览 ---------------- */
  let touring = false
  let tourIndex = -1
  let dwellTimer = 0

  const gotoTourStop = (index: number) => {
    tourIndex = index
    const a = ARTWORKS[index]
    focusArtwork(a.id, 3.0)
    selectArtwork(a.id)
    dwellTimer = a.tourDwell
    cb.onTourStop(index, a.id)
  }

  const startTour = () => {
    touring = true
    gotoTourStop(0)
  }
  const stopTour = () => {
    touring = false
    tourIndex = -1
  }

  rig.controls.addEventListener('start', () => {
    if (touring) {
      stopTour()
      cb.onUserInteract()
    }
  })

  /* ---------------- 主循环 ---------------- */
  const clock = new THREE.Clock()
  let raf = 0
  let time = 0
  let w = overlay.clientWidth || 1
  let h = overlay.clientHeight || 1

  // 性能探针：无头验证 / 工程模式读数共用
  const perf = {
    frames: 0,
    lastFrameMs: 0,
    avgFrameMs: 0,
    info: { calls: 0, triangles: 0 },
  }
  ;(window as unknown as { __lxPerf: typeof perf }).__lxPerf = perf

  const frame = () => {
    raf = requestAnimationFrame(frame)
    const ft0 = performance.now()
    const dt = Math.min(clock.getDelta(), 0.05)
    time += dt
    renderer.info.reset()
    // 静态场景：阴影贴图按 45 帧间隔刷新即可（软件渲染下阴影整体关闭）
    if (!bundle.software && (perf.frames < 2 || perf.frames % 45 === 0)) {
      renderer.shadowMap.needsUpdate = true
    }

    // 阶段阻尼（归一化后向目标收敛）
    let sum = 0
    for (let i = 0; i < 5; i++) sum += rawTarget[i]
    if (sum < 1e-4) sum = 1
    for (let i = 0; i < 5; i++) {
      normalized[i] = rawTarget[i] / sum
      stageLerp[i] = damp(stageLerp[i], normalized[i], 2.4, dt)
    }

    rig.update(dt)
    phases.update(dt, time, stageLerp)
    artworks.update(phases.construction, phases.p4, time, earthDir, bundle.sunDir)
    earth.update(dt, camera.position, stageLerp)

    // 导览状态机
    if (touring && !rig.flying) {
      dwellTimer -= dt
      if (dwellTimer <= 0) {
        const next = (tourIndex + 1) % ARTWORKS.length
        gotoTourStop(next)
      }
    }

    // 悬停拾取（每帧最多一次）
    if (pointerDirty) {
      pointerDirty = false
      const id = pickAt(pointer.x, pointer.y)
      if (id !== hoverId) {
        hoverId = id
        canvas.style.cursor = id ? 'pointer' : 'grab'
        cb.onHover(id)
      }
    }

    labels.update(camera, w, h)
    gradePass.uniforms.uTime.value = time
    composer.render()
    if (perf.frames === 0) lxMark('first frame rendered')

    // 性能采样（renderer.info 在 composer.render 后反映全管线）
    perf.frames++
    perf.lastFrameMs = performance.now() - ft0
    perf.avgFrameMs = perf.avgFrameMs * 0.94 + perf.lastFrameMs * 0.06
    perf.info.calls = renderer.info.render.calls
    perf.info.triangles = renderer.info.render.triangles
  }

  const resize = (nw: number, nh: number) => {
    w = Math.max(1, nw)
    h = Math.max(1, nh)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
  }
  resize(w, h)
  frame()

  const dispose = () => {
    cancelAnimationFrame(raf)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointerup', onPointerUp)
    labels.dispose()
    rig.controls.dispose()
    terrain.mesh.geometry.dispose()
    terrain.outerMesh.geometry.dispose()
    composer.dispose()
    bundle.dispose()
  }

  return {
    setStageTargets,
    snapStageTargets,
    stageLerp,
    construction: phases.construction,
    focusArtwork,
    flyToPhase,
    jumpToPhase,
    jumpToArtwork,
    selectArtwork,
    startTour,
    stopTour,
    playIntro,
    resize,
    dispose,
  }
}
