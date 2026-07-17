import { useEffect, useState } from 'react'
import { EXHIBITION } from '../data/exhibition'

export function IntroOverlay({ onEnter }: { onEnter: () => void }) {
  const [leaving, setLeaving] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 120)
    return () => window.clearTimeout(t)
  }, [])

  const handleEnter = () => {
    if (leaving) return
    setLeaving(true)
    window.setTimeout(onEnter, 950)
  }

  return (
    <div
      className="absolute inset-0 z-40 flex flex-col items-center justify-center px-6 text-center transition-opacity duration-1000"
      style={{
        background:
          'radial-gradient(ellipse at 50% 68%, rgba(7,7,10,0.25) 0%, rgba(7,7,10,0.88) 78%)',
        opacity: leaving ? 0 : 1,
        pointerEvents: leaving ? 'none' : 'auto',
      }}
    >
      <div
        className="transition-all duration-1000"
        style={{
          opacity: ready ? 1 : 0,
          transform: ready ? 'translateY(0)' : 'translateY(18px)',
        }}
      >
        <div className="lx-caps mb-5" style={{ color: 'var(--lx-earth)' }}>
          {EXHIBITION.location}
        </div>
        <h1
          className="lx-serif text-5xl md:text-7xl font-normal tracking-[0.18em]"
          style={{ color: 'var(--lx-bone)' }}
        >
          {EXHIBITION.titleZh}
        </h1>
        <div
          className="mt-4 text-sm md:text-base tracking-[0.55em] uppercase"
          style={{ color: 'var(--lx-amber)' }}
        >
          {EXHIBITION.titleEn}
        </div>
        <div className="lx-caps mt-3 opacity-50">{EXHIBITION.subtitle} · {EXHIBITION.area}</div>

        <div className="mx-auto mt-8 h-px w-24" style={{ background: 'var(--lx-line)' }} />

        <p
          className="lx-serif mx-auto mt-8 max-w-xl text-sm md:text-[15px] leading-8"
          style={{ color: 'rgba(233,228,216,0.78)' }}
        >
          {EXHIBITION.curatorStatement}
        </p>
        <div className="lx-caps mt-5 opacity-45">{EXHIBITION.curator}</div>

        <button
          onClick={handleEnter}
          className="group mt-12 inline-flex items-center gap-4 border px-10 py-3.5 text-sm tracking-[0.4em] uppercase transition-all duration-500 hover:tracking-[0.5em]"
          style={{
            borderColor: 'rgba(216,162,74,0.55)',
            color: 'var(--lx-amber)',
            background: 'rgba(216,162,74,0.06)',
          }}
        >
          进入展览
          <span className="inline-block transition-transform duration-500 group-hover:translate-x-1.5">
            →
          </span>
        </button>

        <div className="lx-caps mt-10 opacity-35">五个阶段 · 从地球集结到地出之夜</div>
      </div>
    </div>
  )
}
