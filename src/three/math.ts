/**
 * 确定性值噪声 + FBM（分形布朗运动），用于程序化月面地形。
 * 全部基于整数格点哈希，保证多次运行地形一致。
 */

function hash2(ix: number, iz: number): number {
  let n = (ix * 374761393 + iz * 668265263) | 0
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  n = n ^ (n >>> 16)
  return (n >>> 0) / 4294967296
}

function smootherstep01(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

/** 值噪声，返回 [-1, 1] */
export function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)
  const ux = smootherstep01(fx)
  const uz = smootherstep01(fz)
  const v =
    a * (1 - ux) * (1 - uz) + b * ux * (1 - uz) + c * (1 - ux) * uz + d * ux * uz
  return v * 2 - 1
}

/** FBM 叠加，返回大致 [-1, 1] */
export function fbm(x: number, z: number, octaves: number, lacunarity = 2.02, gain = 0.5): number {
  let amp = 1
  let freq = 1
  let sum = 0
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq) * amp
    norm += amp
    amp *= gain
    freq *= lacunarity
  }
  return sum / norm
}
