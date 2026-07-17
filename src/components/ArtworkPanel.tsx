import { X, MapPin, Ruler, Boxes, CalendarDays, ScrollText } from 'lucide-react'
import { ARTWORK_MAP, type ArtworkId } from '../data/exhibition'
import { ArtGlyph } from './ArtGlyph'

interface ArtworkPanelProps {
  id: ArtworkId | null
  /** 当前场景中的建造进度 0-1 */
  construction: number
  onClose: () => void
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2" style={{ borderBottom: '1px solid rgba(233,228,216,0.07)' }}>
      <span className="shrink-0 text-[10px] tracking-[0.28em] uppercase" style={{ color: 'rgba(233,228,216,0.42)' }}>
        {label}
      </span>
      <span className="text-right text-[12px] leading-5" style={{ color: 'rgba(233,228,216,0.85)' }}>
        {value}
      </span>
    </div>
  )
}

export function ArtworkPanel({ id, construction, onClose }: ArtworkPanelProps) {
  const a = id ? ARTWORK_MAP[id] : null
  return (
    <aside
      className="absolute z-30 flex flex-col transition-transform duration-500 ease-out
        max-md:inset-x-0 max-md:bottom-0 max-md:h-[58vh]
        md:bottom-0 md:right-0 md:top-0 md:w-[420px]"
      style={{
        background: 'rgba(9,9,13,0.86)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        borderLeft: '1px solid var(--lx-line)',
        borderTop: '1px solid var(--lx-line)',
        transform: a ? 'translate(0, 0)' : 'translate(105%, 0)',
      }}
      aria-hidden={!a}
    >
      {a && (
        <div className="lx-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-8 pt-5">
          {/* 头部 */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="lx-caps" style={{ color: 'var(--lx-amber)' }}>
                展品 {String(a.index + 1).padStart(2, '0')} / 06
              </div>
              <h2 className="lx-serif mt-2 text-3xl tracking-[0.14em]" style={{ color: 'var(--lx-bone)' }}>
                {a.nameZh}
              </h2>
              <div className="mt-1 text-[10px] uppercase tracking-[0.34em]" style={{ color: 'rgba(233,228,216,0.5)' }}>
                {a.nameEn}
              </div>
            </div>
            <button
              onClick={onClose}
              className="flex h-8 w-8 shrink-0 items-center justify-center border transition-colors hover:border-[#d8a24a]"
              style={{ borderColor: 'var(--lx-line)', color: 'rgba(233,228,216,0.7)' }}
              aria-label="关闭"
            >
              <X size={14} />
            </button>
          </div>

          {/* 示意图 + 艺术家 */}
          <div className="mt-5 flex items-center gap-5">
            <ArtGlyph artwork={a} size={132} />
            <div>
              <div className="lx-caps mb-1.5" style={{ color: 'rgba(233,228,216,0.42)' }}>艺术家</div>
              <div className="lx-serif text-base tracking-[0.1em]" style={{ color: 'var(--lx-bone)' }}>
                {a.artist}
              </div>
              <div className="mt-1 text-[11px]" style={{ color: 'rgba(233,228,216,0.55)' }}>
                {a.artistOrigin}
              </div>
              {/* 建造进度 */}
              <div className="mt-4">
                <div className="mb-1 flex justify-between text-[9px] tracking-[0.2em]" style={{ color: 'rgba(233,228,216,0.45)' }}>
                  <span>当前场景建造进度</span>
                  <span style={{ color: 'var(--lx-amber)' }}>{Math.round(construction * 100)}%</span>
                </div>
                <div className="h-[3px] w-full" style={{ background: 'rgba(233,228,216,0.12)' }}>
                  <div
                    className="h-full transition-all duration-300"
                    style={{ width: `${construction * 100}%`, background: 'var(--lx-amber)' }}
                  />
                </div>
              </div>
            </div>
          </div>

          <p className="lx-serif mt-6 text-[13px] leading-7" style={{ color: 'rgba(233,228,216,0.82)' }}>
            {a.description}
          </p>

          {/* 档案 */}
          <div className="mt-6">
            <Row label="尺寸" value={a.dimensions} />
            <Row label="材料" value={a.materials} />
            <Row label="建造周期" value={a.buildPeriod} />
            <Row label="坐标" value={a.coordinate} />
          </div>

          {/* 策展笔记 */}
          <div className="mt-7">
            <div className="mb-2.5 flex items-center gap-2">
              <ScrollText size={12} style={{ color: 'var(--lx-amber)' }} />
              <span className="lx-caps" style={{ color: 'var(--lx-amber)' }}>策展笔记</span>
            </div>
            <p className="text-[12px] leading-6" style={{ color: 'rgba(233,228,216,0.68)' }}>
              {a.curatorialNote}
            </p>
          </div>

          {/* 建造日志 */}
          <div className="mt-7">
            <div className="mb-2.5 flex items-center gap-2">
              <CalendarDays size={12} style={{ color: 'var(--lx-amber)' }} />
              <span className="lx-caps" style={{ color: 'var(--lx-amber)' }}>建造日志</span>
            </div>
            <div className="space-y-0">
              {a.constructionLog.map((log) => (
                <div
                  key={log.date}
                  className="flex gap-4 py-2"
                  style={{ borderBottom: '1px solid rgba(233,228,216,0.07)' }}
                >
                  <span className="shrink-0 font-mono text-[10px] leading-5 tracking-wider" style={{ color: 'rgba(216,162,74,0.8)' }}>
                    {log.date}
                  </span>
                  <span className="text-[12px] leading-5" style={{ color: 'rgba(233,228,216,0.7)' }}>
                    {log.entry}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 页脚图标行 */}
          <div className="mt-7 flex items-center gap-5 opacity-40">
            <span className="flex items-center gap-1.5 text-[10px] tracking-[0.2em]"><MapPin size={11} />静海展区</span>
            <span className="flex items-center gap-1.5 text-[10px] tracking-[0.2em]"><Ruler size={11} />大地尺度</span>
            <span className="flex items-center gap-1.5 text-[10px] tracking-[0.2em]"><Boxes size={11} />原位材料</span>
          </div>
        </div>
      )}
    </aside>
  )
}
