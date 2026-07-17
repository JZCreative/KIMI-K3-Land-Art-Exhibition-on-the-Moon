import { Play, Square, Wrench, Eye } from 'lucide-react'
import { EXHIBITION, PHASES } from '../data/exhibition'
import { PhaseGlyph } from './PhaseGlyph'

export type ViewMode = 'visit' | 'curation'

interface TopBarProps {
  phaseInt: number
  mode: ViewMode
  onModeChange: (m: ViewMode) => void
  touring: boolean
  onToggleTour: () => void
  engineeringOpen: boolean
  onToggleEngineering: () => void
}

export function TopBar({
  phaseInt,
  mode,
  onModeChange,
  touring,
  onToggleTour,
  engineeringOpen,
  onToggleEngineering,
}: TopBarProps) {
  const phase = PHASES[phaseInt]

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-4 px-5 pt-4 md:px-8 md:pt-5">
      {/* 左：展览名 */}
      <div className="pointer-events-auto">
        <div className="lx-serif text-lg md:text-xl tracking-[0.28em]" style={{ color: 'var(--lx-bone)' }}>
          {EXHIBITION.titleZh}
        </div>
        <div className="lx-caps mt-1 hidden md:block" style={{ color: 'rgba(233,228,216,0.5)' }}>
          {EXHIBITION.titleEn}
        </div>
      </div>

      {/* 中：当前阶段 */}
      <div className="pointer-events-auto hidden flex-col items-center md:flex">
        <div className="flex items-center gap-2.5">
          <PhaseGlyph phaseId={phaseInt} size={13} color="var(--lx-amber)" />
          <span className="lx-serif text-sm tracking-[0.22em]" style={{ color: 'var(--lx-amber)' }}>
            {phase.code} · {phase.nameZh}
          </span>
        </div>
        <div className="lx-caps mt-1.5" style={{ color: 'rgba(233,228,216,0.45)' }}>
          {phase.dateRange}
        </div>
      </div>

      {/* 右：模式与导览 */}
      <div className="pointer-events-auto flex items-center gap-2">
        <button
          onClick={onToggleTour}
          className="flex h-8 items-center gap-2 border px-3 text-[11px] tracking-[0.2em] transition-colors"
          style={{
            borderColor: touring ? 'var(--lx-amber)' : 'var(--lx-line)',
            color: touring ? 'var(--lx-amber)' : 'rgba(233,228,216,0.75)',
            background: 'rgba(7,7,10,0.55)',
          }}
          title="导览模式：自动依次巡访六件展品"
        >
          {touring ? <Square size={11} /> : <Play size={11} />}
          <span className="hidden sm:inline">{touring ? '退出导览' : '导览'}</span>
        </button>

        <div
          className="flex h-8 items-stretch border"
          style={{ borderColor: 'var(--lx-line)', background: 'rgba(7,7,10,0.55)' }}
        >
          <button
            onClick={() => onModeChange('visit')}
            className="flex items-center gap-1.5 px-3 text-[11px] tracking-[0.2em] transition-colors"
            style={{
              color: mode === 'visit' ? 'var(--lx-amber)' : 'rgba(233,228,216,0.6)',
              background: mode === 'visit' ? 'rgba(216,162,74,0.12)' : 'transparent',
            }}
          >
            <Eye size={11} />
            <span className="hidden sm:inline">观展</span>
          </button>
          <button
            onClick={() => {
              onModeChange('curation')
              if (!engineeringOpen) onToggleEngineering()
            }}
            className="flex items-center gap-1.5 px-3 text-[11px] tracking-[0.2em] transition-colors"
            style={{
              color: mode === 'curation' ? 'var(--lx-amber)' : 'rgba(233,228,216,0.6)',
              background: mode === 'curation' ? 'rgba(216,162,74,0.12)' : 'transparent',
            }}
          >
            <Wrench size={11} />
            <span className="hidden sm:inline">策展工程</span>
          </button>
        </div>
      </div>
    </header>
  )
}
