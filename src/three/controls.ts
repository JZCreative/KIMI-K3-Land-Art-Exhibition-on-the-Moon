import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { easeInOutCubic } from './utils'

export interface CameraRig {
  controls: OrbitControls
  /** 平滑飞往指定位置/目标点 */
  flyTo: (pos: THREE.Vector3, target: THREE.Vector3, duration?: number) => void
  /** 立即跳到指定位置/目标点（无动画） */
  jumpTo: (pos: THREE.Vector3, target: THREE.Vector3) => void
  /** 立即打断当前飞行 */
  cancelFlight: () => void
  readonly flying: boolean
  update: (dt: number) => void
}

export function createCameraRig(camera: THREE.PerspectiveCamera, dom: HTMLElement): CameraRig {
  const controls = new OrbitControls(camera, dom)
  controls.enableDamping = true
  controls.dampingFactor = 0.06
  controls.minDistance = 8
  controls.maxDistance = 10000
  controls.maxPolarAngle = 1.5 // 约 86°，防止钻到地下
  controls.minPolarAngle = 0.06
  controls.rotateSpeed = 0.55
  controls.zoomSpeed = 0.9

  let flight: {
    fromPos: THREE.Vector3
    toPos: THREE.Vector3
    fromTg: THREE.Vector3
    toTg: THREE.Vector3
    elapsed: number
    duration: number
  } | null = null

  const flyTo = (pos: THREE.Vector3, target: THREE.Vector3, duration = 2.4) => {
    flight = {
      fromPos: camera.position.clone(),
      toPos: pos.clone(),
      fromTg: controls.target.clone(),
      toTg: target.clone(),
      elapsed: 0,
      duration,
    }
  }

  const cancelFlight = () => {
    flight = null
  }

  const jumpTo = (pos: THREE.Vector3, target: THREE.Vector3) => {
    flight = null
    camera.position.copy(pos)
    controls.target.copy(target)
    controls.update()
  }

  // 用户一旦手动操作即打断飞行
  controls.addEventListener('start', cancelFlight)

  const update = (dt: number) => {
    if (flight) {
      flight.elapsed += dt
      const t = Math.min(1, flight.elapsed / flight.duration)
      const e = easeInOutCubic(t)
      camera.position.lerpVectors(flight.fromPos, flight.toPos, e)
      controls.target.lerpVectors(flight.fromTg, flight.toTg, e)
      if (t >= 1) flight = null
    }
    controls.update()
  }

  return {
    controls,
    flyTo,
    jumpTo,
    cancelFlight,
    get flying() {
      return flight !== null
    },
    update,
  }
}
