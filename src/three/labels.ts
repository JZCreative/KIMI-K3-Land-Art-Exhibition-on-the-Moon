import * as THREE from 'three'
import type { ArtworkEntry } from './artworks'

export interface LabelItem {
  id: string
  el: HTMLDivElement
  dot: HTMLDivElement
  text: HTMLDivElement
}

export interface LabelsBundle {
  element: HTMLDivElement
  items: LabelItem[]
  setActive: (id: string | null) => void
  /** 每帧投影：相机后方 / 过远自动淡出 */
  update: (camera: THREE.PerspectiveCamera, w: number, h: number) => void
  dispose: () => void
}

const NEAR = 220
const FAR = 7200

export function createLabels(
  container: HTMLElement,
  entries: ArtworkEntry[],
  onPick: (id: string) => void,
): LabelsBundle {
  const root = document.createElement('div')
  root.className = 'label-layer'
  container.appendChild(root)

  const items: LabelItem[] = entries.map((e) => {
    const el = document.createElement('div')
    el.className = 'art-label'
    el.dataset.id = e.id

    const dot = document.createElement('div')
    dot.className = 'art-label-dot'
    el.appendChild(dot)

    const text = document.createElement('div')
    text.className = 'art-label-text'
    const zh = document.createElement('div')
    zh.className = 'art-label-zh'
    zh.textContent = e.def.nameZh
    const en = document.createElement('div')
    en.className = 'art-label-en'
    en.textContent = e.def.nameEn.toUpperCase()
    text.appendChild(zh)
    text.appendChild(en)
    el.appendChild(text)

    el.addEventListener('click', (ev) => {
      ev.stopPropagation()
      onPick(e.id)
    })
    root.appendChild(el)
    return { id: e.id, el, dot, text }
  })

  const world = new THREE.Vector3()
  const ndc = new THREE.Vector3()
  const toAnchor = new THREE.Vector3()
  const camDir = new THREE.Vector3()

  const update = (camera: THREE.PerspectiveCamera, w: number, h: number) => {
    camera.getWorldDirection(camDir)
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]
      const item = items[i]
      entry.anchor.getWorldPosition(world)
      const dist = world.distanceTo(camera.position)
      toAnchor.copy(world).sub(camera.position).normalize()
      const facing = toAnchor.dot(camDir)
      ndc.copy(world).project(camera)
      const behind = ndc.z > 1 || ndc.z < -1 || facing < 0.05
      if (behind || dist > FAR * 1.35) {
        item.el.style.opacity = '0'
        item.el.style.pointerEvents = 'none'
        continue
      }
      const x = (ndc.x * 0.5 + 0.5) * w
      const y = (-ndc.y * 0.5 + 0.5) * h
      const distF = 1 - THREE.MathUtils.smoothstep(dist, NEAR, FAR)
      const faceF = THREE.MathUtils.smoothstep(facing, 0.05, 0.25)
      // 远距离淡出不归零：保持最低 0.3 可读亮度
      const op = Math.max(0, Math.min(1, (0.3 + 0.7 * distF) * faceF))
      item.el.style.opacity = op.toFixed(3)
      item.el.style.pointerEvents = op > 0.35 ? 'auto' : 'none'
      item.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`
    }
  }

  const setActive = (id: string | null) => {
    for (const item of items) {
      item.el.classList.toggle('active', item.id === id)
    }
  }

  const dispose = () => {
    root.remove()
  }

  return { element: root, items, setActive, update, dispose }
}
