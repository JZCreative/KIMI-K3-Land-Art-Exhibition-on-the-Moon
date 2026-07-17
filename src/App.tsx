import { useCallback, useEffect, useRef, useState, Component, type ReactNode } from 'react'
import { Compass } from 'lucide-react'
import { createRuntime, type ExhibitRuntime } from './three/main'
import { ARTWORKS, PHASES, type ArtworkId } from './data/exhibition'
import { IntroOverlay } from './components/IntroOverlay'
import { TopBar, type ViewMode } from './components/TopBar'
import { Timeline } from './components/Timeline'
import { ArtworkPanel } from './components/ArtworkPanel'
import { EngineeringPanel } from './components/EngineeringPanel'
import { HelpHint } from './components/HelpHint'

/** 兜底错误边界：3D 初始化异常时显示信息而非全黑 */
export class SceneErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null as string | null }
  static getDerivedStateFromError(err: unknown) {
    return { message: err instanceof Error ? err.message : String(err) }
  }
  componentDidCatch(err: unknown) {
    console.error('[lunar] 场景初始化失败', err)
  }
  render() {
    if (this.state.message) {
      return (
        <div className="lx-root flex items-center justify-center">
          <div className="max-w-md border px-8 py-6 text-center" style={{ borderColor: 'rgba(216,162,74,0.4)' }}>
            <div className="lx-serif mb-3 text-xl tracking-[0.2em]" style={{ color: 'var(--lx-amber)' }}>
              场景加载失败
            </div>
            <div className="text-xs leading-6" style={{ color: 'rgba(233,228,216,0.6)' }}>
              {this.state.message}
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

/** 连续相位 → 5 阶段原始权重（线性混合，供 3D 场景阻尼过渡） */
function weightsFor(phase: number): number[] {
  const w = [0, 0, 0, 0, 0]
  for (let i = 0; i < 5; i++) w[i] = Math.max(0, 1 - Math.abs(phase - i))
  return w
}

const ZERO_CONSTRUCTION: Record<ArtworkId, number> = {
  'earthrise-ring': 0,
  'dark-spiral': 0,
  'heliostat-terraces': 0,
  'he3-grid': 0,
  'dust-meridian': 0,
  'echo-array': 0,
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const labelHostRef = useRef<HTMLDivElement>(null)
  const runtimeRef = useRef<ExhibitRuntime | null>(null)

  const [entered, setEntered] = useState(false)
  const [phase, setPhase] = useState(0)
  const [mode, setMode] = useState<ViewMode>('visit')
  const [selectedId, setSelectedId] = useState<ArtworkId | null>(null)
  const [touring, setTouring] = useState(false)
  const [tourIndex, setTourIndex] = useState(-1)
  const [engineeringOpen, setEngineeringOpen] = useState(false)
  const [construction, setConstruction] = useState<Record<ArtworkId, number>>(ZERO_CONSTRUCTION)

  /* ---------------- 3D 运行时 ---------------- */
  useEffect(() => {
    const canvas = canvasRef.current
    const host = labelHostRef.current
    if (!canvas || !host) return

    const rt = createRuntime(canvas, host, {
      onHover: () => {},
      onSelect: (id) => setSelectedId(id),
      onTourStop: (index) => setTourIndex(index),
      onUserInteract: () => {
        setTouring(false)
        setTourIndex(-1)
      },
    })
    runtimeRef.current = rt

    // 阶段直达链接：?phase=0..4 跳过开场、立即呈现该阶段最终状态
    const q = new URLSearchParams(window.location.search)
    const p = q.get('phase')
    const deepPhase = p === null ? null : Math.min(4, Math.max(0, Number(p) || 0))
    if (deepPhase !== null) {
      rt.snapStageTargets(weightsFor(deepPhase))
      rt.jumpToPhase(deepPhase)
      setPhase(deepPhase)
      setEntered(true)
    } else {
      rt.setStageTargets(weightsFor(0))
    }

    // 艺术品直达链接：?artwork=<新 slug 或旧 id>（可与 ?phase= 组合；
    // 未给 phase 时按最终阶段呈现，保证作品已完工）
    const a = q.get('artwork')
    if (a) {
      const alias: Record<string, ArtworkId> = {
        'eclipse-meridian': 'earthrise-ring',
        'ballistic-calligraphy': 'dark-spiral',
        'earthlight-beacon': 'heliostat-terraces',
        'seismic-meadow': 'he3-grid',
        'sinter-river': 'dust-meridian',
        'million-year-path': 'echo-array',
      }
      const id = (alias[a] ?? a) as ArtworkId
      if (ARTWORKS.some((x) => x.id === id)) {
        if (deepPhase === null) {
          rt.snapStageTargets(weightsFor(4))
          setPhase(4)
          setEntered(true)
        }
        rt.jumpToArtwork(id)
      }
    }

    const ro = new ResizeObserver(() => {
      rt.resize(host.clientWidth, host.clientHeight)
    })
    ro.observe(host)

    return () => {
      ro.disconnect()
      rt.dispose()
      runtimeRef.current = null
    }
  }, [])

  /* 相位变化 → 驱动 3D 阶段系统 */
  useEffect(() => {
    runtimeRef.current?.setStageTargets(weightsFor(phase))
  }, [phase])

  /* 轮询建造进度（供工程面板 / 详情面板进度条） */
  useEffect(() => {
    const t = window.setInterval(() => {
      const rt = runtimeRef.current
      if (!rt) return
      setConstruction({ ...rt.construction })
    }, 400)
    return () => window.clearInterval(t)
  }, [])

  /* ---------------- 交互 ---------------- */
  const handleEnter = useCallback(() => {
    setEntered(true)
    runtimeRef.current?.playIntro()
  }, [])

  const handleNodeClick = useCallback((idx: number) => {
    setPhase(idx)
    runtimeRef.current?.flyToPhase(idx)
  }, [])

  const handleToggleTour = useCallback(() => {
    const rt = runtimeRef.current
    if (!rt) return
    if (touring) {
      rt.stopTour()
      setTouring(false)
      setTourIndex(-1)
    } else {
      rt.startTour()
      setTouring(true)
    }
  }, [touring])

  const handleFocusArtwork = useCallback((id: ArtworkId) => {
    const rt = runtimeRef.current
    if (!rt) return
    rt.selectArtwork(id)
    rt.focusArtwork(id)
  }, [])

  const handleClosePanel = useCallback(() => {
    runtimeRef.current?.selectArtwork(null)
  }, [])

  const phaseInt = Math.min(4, Math.max(0, Math.round(phase)))
  const tourArtwork = tourIndex >= 0 ? ARTWORKS[tourIndex] : null

  return (
    <div className="lx-root">
      {/* 3D 画布 + 标签层宿主 */}
      <div className="lx-canvas-wrap">
        <canvas ref={canvasRef} />
        <div ref={labelHostRef} className="absolute inset-0" style={{ pointerEvents: 'none' }} />
      </div>

      {entered && (
        <>
          <TopBar
            phaseInt={phaseInt}
            mode={mode}
            onModeChange={(m) => {
              setMode(m)
              if (m === 'curation') setEngineeringOpen(true)
            }}
            touring={touring}
            onToggleTour={handleToggleTour}
            engineeringOpen={engineeringOpen}
            onToggleEngineering={() => setEngineeringOpen((v) => !v)}
          />

          {/* 导览站提示 */}
          {touring && tourArtwork && (
            <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2 md:top-[70px]">
              <div
                className="flex items-center gap-3 border px-4 py-2"
                style={{
                  background: 'rgba(7,7,10,0.62)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  borderColor: 'rgba(216,162,74,0.35)',
                }}
              >
                <Compass size={12} style={{ color: 'var(--lx-amber)' }} />
                <span className="text-[11px] tracking-[0.22em]" style={{ color: 'var(--lx-bone)' }}>
                  导览 {tourIndex + 1}/6 · {tourArtwork.nameZh}
                </span>
                <span className="lx-caps" style={{ color: 'rgba(233,228,216,0.4)' }}>
                  {PHASES[phaseInt].code}
                </span>
              </div>
            </div>
          )}

          <Timeline phase={phase} onPhaseChange={setPhase} onNodeClick={handleNodeClick} />

          <ArtworkPanel
            id={selectedId}
            construction={selectedId ? construction[selectedId] : 0}
            onClose={handleClosePanel}
          />

          <EngineeringPanel
            open={engineeringOpen}
            onClose={() => {
              setEngineeringOpen(false)
              setMode('visit')
            }}
            selectedId={selectedId}
            onFocusArtwork={handleFocusArtwork}
            construction={construction}
          />

          {/* 工程模式快捷开关（收起后） */}
          {!engineeringOpen && (
            <button
              onClick={() => {
                setEngineeringOpen(true)
                setMode('curation')
              }}
              className="absolute left-5 top-20 z-20 hidden border px-3 py-2 text-[10px] tracking-[0.25em] transition-colors hover:border-[#d8a24a] md:block"
              style={{
                borderColor: 'var(--lx-line)',
                color: 'rgba(233,228,216,0.6)',
                background: 'rgba(7,7,10,0.55)',
              }}
            >
              策展工程 →
            </button>
          )}

          <HelpHint />
        </>
      )}

      {!entered && <IntroOverlay onEnter={handleEnter} />}
    </div>
  )
}
