import * as THREE from 'three'

/**
 * 材质工厂：软件渲染（SwiftShader/llvmpipe）下用 MeshLambertMaterial 替代
 * MeshStandardMaterial。PBR 着色器体积大约是 Lambert 的 3-4 倍，SwiftShader
 * 的 LLVM JIT 每个程序编译 1-2 秒，是首帧 stall 的主因；Lambert 保留
 * 颜色/贴图/自发光/透明，丢掉金属度/粗糙度/法线贴图/env 反射。
 */

let softwareMode = false

export function setSoftwareMode(v: boolean): void {
  softwareMode = v
}

/** 按当前渲染模式创建标准/ Lambert 材质（返回类型伪装为 Standard，保持调用点类型不变） */
export function mkm(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  if (!softwareMode) return new THREE.MeshStandardMaterial(params)
  const lam = new THREE.MeshLambertMaterial({
    color: params.color,
    map: params.map ?? null,
    emissive: params.emissive,
    emissiveMap: params.emissiveMap ?? null,
    emissiveIntensity: params.emissiveIntensity,
    transparent: params.transparent,
    opacity: params.opacity,
    side: params.side,
    wireframe: params.wireframe,
    vertexColors: params.vertexColors,
    alphaTest: params.alphaTest,
    depthWrite: params.depthWrite,
    blending: params.blending,
    fog: params.fog,
  })
  return lam as unknown as THREE.MeshStandardMaterial
}
