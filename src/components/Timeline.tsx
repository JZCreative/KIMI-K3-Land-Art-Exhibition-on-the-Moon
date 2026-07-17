import { Slider } from '@/components/ui/slider'
import { PHASES } from '../data/exhibition'
import { PhaseGlyph } from './PhaseGlyph'

interface TimelineProps {
  /** 连续相位 0-4 */
  phase: number
  onPhaseChange: (v: number) => void
  /** 点击节点（除设置相位外还触发相机飞行） */
  onNodeClick: (idx: number) => void
}

export function Timeline({ phase, onPhaseChange, onNodeClick }: TimelineProps) {
  const activeInt = Math.round(phase)
  const phaseDesc = PHASES[activeInt]

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-4 md:pb-6">
      <div
        className="pointer-events-auto w-full max-w-3xl border px-5 pb-4 pt-3.5 md:px-7"
        style={{
          background: 'rgba(7,7,10,0.68)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          borderColor: 'var(--lx-line)',
        }}
      >
        {/* 当前阶段描述 */}
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <div className="min-w-0 truncate text-[11px] tracking-[0.14em]" style={{ color: 'rgba(233,228,216,0.72)' }}>
            {phaseDesc.shortDesc}
          </div>
          <div className="lx-caps hidden shrink-0 md:block" style={{ color: 'rgba(233,228,216,0.4)' }}>
            搭建阶段 {Math.round(phase) + 1} / 5
          </div>
        </div>

        {/* 节点 */}
        <div className="relative mb-1 flex items-start justify-between">
          {/* 连接线 */}
          <div
            className="absolute left-0 right-0 top-[13px] h-px"
            style={{ background: 'var(--lx-line)' }}
          />
          <div
            className="absolute left-0 top-[13px] h-px transition-all duration-300"
            style={{
              width: `${(phase / 4) * 100}%`,
              background: 'linear-gradient(to right, rgba(216,162,74,0.25), var(--lx-amber))',
            }}
          />
          {PHASES.map((p, i) => {
            const active = i === activeInt
            const passed = i < phase
            return (
              <button
                key={p.id}
                onClick={() => onNodeClick(i)}
                className="group relative z-10 flex w-16 flex-col items-center gap-1.5 md:w-24"
                title={`${p.nameZh} · ${p.dateRange}`}
              >
                <span
                  className="flex h-[27px] w-[27px] items-center justify-center rounded-full border transition-all duration-300"
                  style={{
                    borderColor: active ? 'var(--lx-amber)' : passed ? 'rgba(216,162,74,0.5)' : 'rgba(233,228,216,0.25)',
                    background: active ? 'rgba(216,162,74,0.18)' : 'rgba(7,7,10,0.9)',
                    color: active || passed ? 'var(--lx-amber)' : 'rgba(233,228,216,0.5)',
                    boxShadow: active ? '0 0 14px rgba(216,162,74,0.35)' : 'none',
                  }}
                >
                  <PhaseGlyph phaseId={i} size={12} />
                </span>
                <span
                  className="text-[10px] tracking-[0.18em] transition-colors md:text-[11px]"
                  style={{ color: active ? 'var(--lx-bone)' : 'rgba(233,228,216,0.55)' }}
                >
                  <span className="mr-1 opacity-60">{p.code}</span>
                  {p.nameZh}
                </span>
                <span
                  className="hidden text-[9px] tracking-[0.12em] md:block"
                  style={{ color: 'rgba(233,228,216,0.35)' }}
                >
                  {p.dateRange.split(' — ')[0]}
                </span>
              </button>
            )
          })}
        </div>

        {/* 滑杆 */}
        <div className="mt-3 px-1">
          <Slider
            value={[phase]}
            min={0}
            max={4}
            step={0.01}
            onValueChange={(v) => onPhaseChange(v[0])}
            aria-label="阶段进度"
            className="[&_[data-slot=slider-range]]:bg-[#d8a24a] [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:border-[#d8a24a] [&_[data-slot=slider-thumb]]:bg-[#e9e4d8] [&_[data-slot=slider-track]]:bg-[rgba(233,228,216,0.14)]"
          />
        </div>
      </div>
    </div>
  )
}
