/** three 层共享类型 */

export interface StageLerpers {
  /** 阶段插值系数：长度 5，总和恒为 1（每帧向目标 one-hot 阻尼） */
  lerp: Float32Array
  /** 原始阶段目标值（未归一化，支持小数滑杆） */
  rawTarget: Float32Array
}

export interface CameraFlight {
  px: number
  py: number
  pz: number
  tx: number
  ty: number
  tz: number
  duration: number
  elapsed: number
  fromPos: { x: number; y: number; z: number }
  fromTarget: { x: number; y: number; z: number }
}
