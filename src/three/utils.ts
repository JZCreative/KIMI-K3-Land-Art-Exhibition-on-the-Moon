/** three 层通用小工具：随机数、缓动、地形采样接口 */

/** mulberry32 确定性伪随机 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** 帧率无关阻尼系数（Freya Holmér） */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(target, current, Math.exp(-lambda * dt))
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

/** 阶梯进度：total 份中的第 index 份在 progress 下的 0-1 局部进度 */
export function stagedProgress(progress: number, index: number, total: number, spanRatio = 0.5): number {
  const span = Math.max(1 / total, spanRatio)
  const start = (index / total) * (1 - span)
  return clamp01((progress - start) / span)
}

/** 地形高度采样函数签名（由 terrain 模块注入，避免循环依赖） */
export type HeightSampler = (x: number, z: number) => number

let sampler: HeightSampler = () => 0

export function setHeightSampler(fn: HeightSampler): void {
  sampler = fn
}

export function groundY(x: number, z: number): number {
  return sampler(x, z)
}

/** 临时矩阵工作区：调用方在同一句表达式内使用，避免逐帧分配 */
import { Matrix4, Quaternion, Vector3 } from 'three'

const _p = new Vector3()
const _s = new Vector3()
const _q = new Quaternion()
const _m = new Matrix4()

/** 以 position + yaw + 统一缩放构造矩阵（零分配快速路径） */
export function composeYawMatrix(px: number, py: number, pz: number, yaw: number, scale: number): Matrix4 {
  _p.set(px, py, pz)
  _q.setFromAxisAngle(new Vector3(0, 1, 0), yaw)
  _s.set(scale, scale, scale)
  return _m.compose(_p, _q, _s)
}
