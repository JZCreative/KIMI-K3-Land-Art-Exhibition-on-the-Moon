import { X, Rocket, Truck, HardHat, Map } from 'lucide-react'
import {
  ARTWORKS,
  ARTWORK_PROGRESS,
  LAUNCH_MANIFEST,
  LOGISTICS,
  type ArtworkId,
} from '../data/exhibition'
import { Minimap } from './Minimap'

interface EngineeringPanelProps {
  open: boolean
  onClose: () => void
  selectedId: ArtworkId | null
  onFocusArtwork: (id: ArtworkId) => void
  /** 实时建造进度（由场景相位驱动） */
  construction: Record<ArtworkId, number>
}

const STATUS_COLOR: Record<string, string> = {
  已就绪: '#7fb069',
  总装测试: '#d8a24a',
  推进剂加注: '#6a9fd8',
  方案复核: '#c9862b',
  待命: 'rgba(233,228,216,0.5)',
}

function SectionTitle({ icon, zh, en }: { icon: React.ReactNode; zh: string; en: string }) {
  return (
    <div className="mb-3 mt-8 flex items-center gap-2 first:mt-0">
      <span style={{ color: 'var(--lx-amber)' }}>{icon}</span>
      <span className="text-[12px] tracking-[0.3em]" style={{ color: 'var(--lx-bone)' }}>
        {zh}
      </span>
      <span className="lx-caps" style={{ color: 'rgba(233,228,216,0.35)' }}>
        {en}
      </span>
      <div className="ml-2 h-px flex-1" style={{ background: 'var(--lx-line)' }} />
    </div>
  )
}

export function EngineeringPanel({
  open,
  onClose,
  selectedId,
  onFocusArtwork,
  construction,
}: EngineeringPanelProps) {
  const totalMass = LAUNCH_MANIFEST.reduce((s, m) => s + parseFloat(m.mass), 0)

  return (
    <aside
      className="absolute z-30 flex flex-col transition-transform duration-500 ease-out
        max-md:inset-x-0 max-md:bottom-0 max-md:h-[62vh]
        md:bottom-0 md:left-0 md:top-0 md:w-[520px]"
      style={{
        background: 'rgba(9,9,13,0.88)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        borderRight: '1px solid var(--lx-line)',
        borderTop: '1px solid var(--lx-line)',
        transform: open ? 'translate(0, 0)' : 'translate(-106%, 0)',
      }}
      aria-hidden={!open}
    >
      <div className="lx-scroll min-h-0 flex-1 overflow-y-auto px-6 pb-10 pt-5">
        <div className="mb-1 flex items-start justify-between">
          <div>
            <div className="lx-caps" style={{ color: 'var(--lx-amber)' }}>
              Curatorial Engineering
            </div>
            <h2 className="lx-serif mt-2 text-2xl tracking-[0.16em]" style={{ color: 'var(--lx-bone)' }}>
              策展工程总台
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center border transition-colors hover:border-[#d8a24a]"
            style={{ borderColor: 'var(--lx-line)', color: 'rgba(233,228,216,0.7)' }}
            aria-label="收起"
          >
            <X size={14} />
          </button>
        </div>

        {/* ---------- 发射计划 ---------- */}
        <SectionTitle icon={<Rocket size={12} />} zh="地月运输与发射计划" en="Launch Manifest" />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(216,162,74,0.3)' }}>
                {['任务', '火箭 / 发射场', '窗口', '载荷', '质量', 'Δv', '状态'].map((h) => (
                  <th
                    key={h}
                    className="whitespace-nowrap pb-2 pr-3 text-[9px] font-normal uppercase tracking-[0.2em]"
                    style={{ color: 'rgba(233,228,216,0.42)' }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {LAUNCH_MANIFEST.map((m) => (
                <tr key={m.id} style={{ borderBottom: '1px solid rgba(233,228,216,0.07)' }}>
                  <td className="py-2.5 pr-3 align-top">
                    <div className="text-[12px] tracking-[0.1em]" style={{ color: 'var(--lx-bone)' }}>
                      {m.name}
                    </div>
                    <div className="text-[9px] opacity-40">{m.id}</div>
                  </td>
                  <td className="py-2.5 pr-3 align-top text-[10px] leading-4" style={{ color: 'rgba(233,228,216,0.65)' }}>
                    {m.rocket}
                    <br />
                    <span className="opacity-60">{m.site}</span>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 align-top font-mono text-[10px]" style={{ color: 'rgba(233,228,216,0.65)' }}>
                    {m.window}
                  </td>
                  <td className="max-w-[130px] py-2.5 pr-3 align-top text-[10px] leading-4" style={{ color: 'rgba(233,228,216,0.6)' }}>
                    {m.payloads}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 align-top font-mono text-[10px]" style={{ color: 'var(--lx-bone)' }}>
                    {m.mass}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 align-top font-mono text-[10px]" style={{ color: 'rgba(233,228,216,0.65)' }}>
                    {m.deltaV}
                  </td>
                  <td className="whitespace-nowrap py-2.5 align-top">
                    <span
                      className="inline-block border px-1.5 py-0.5 text-[9px] tracking-[0.15em]"
                      style={{
                        color: STATUS_COLOR[m.status],
                        borderColor: `${STATUS_COLOR[m.status]}55`,
                      }}
                    >
                      {m.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-2 text-right text-[10px] tracking-[0.18em]" style={{ color: 'rgba(233,228,216,0.45)' }}>
          合计载荷 <span style={{ color: 'var(--lx-amber)' }}>{totalMass.toFixed(1)} t</span> · 5 次重型发射
        </div>

        {/* ---------- 物流清单 ---------- */}
        <SectionTitle icon={<Truck size={12} />} zh="关键物流清单" en="Logistics" />
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5">
          {LOGISTICS.map((row) => (
            <div
              key={row.item}
              className="flex items-baseline justify-between gap-2 py-1"
              style={{ borderBottom: '1px solid rgba(233,228,216,0.06)' }}
            >
              <span className="text-[11px]" style={{ color: 'rgba(233,228,216,0.75)' }}>
                {row.item}
              </span>
              <span className="text-right font-mono text-[10px]" style={{ color: 'rgba(216,162,74,0.85)' }}>
                {row.total}
              </span>
            </div>
          ))}
        </div>

        {/* ---------- 展区工程数据 ---------- */}
        <SectionTitle icon={<HardHat size={12} />} zh="展区工程数据" en="Site Works" />
        <div className="space-y-3">
          {ARTWORK_PROGRESS.map((p) => {
            const a = ARTWORKS.find((x) => x.id === p.id)!
            const live = construction[p.id]
            return (
              <div key={p.id}>
                <div className="mb-1 flex items-baseline justify-between gap-3">
                  <button
                    onClick={() => onFocusArtwork(p.id)}
                    className="text-[12px] tracking-[0.12em] transition-colors hover:text-[#ffe2ae]"
                    style={{ color: 'var(--lx-bone)' }}
                  >
                    {a.nameZh}
                    <span className="ml-2 text-[9px] uppercase tracking-[0.2em] opacity-40">{a.nameEn}</span>
                  </button>
                  <span className="font-mono text-[10px]" style={{ color: 'var(--lx-amber)' }}>
                    {Math.round(live * 100)}%
                  </span>
                </div>
                <div className="h-[3px] w-full" style={{ background: 'rgba(233,228,216,0.1)' }}>
                  <div
                    className="h-full transition-all duration-300"
                    style={{ width: `${live * 100}%`, background: a.accent }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[9px] tracking-[0.12em]" style={{ color: 'rgba(233,228,216,0.4)' }}>
                  <span>
                    rover 工时 {p.roverHours}/{p.roverHoursTotal} h · 月壤 {p.regolithM3.toLocaleString()} m³
                  </span>
                  <span>{p.note}</span>
                </div>
              </div>
            )
          })}
        </div>

        {/* ---------- 小地图 ---------- */}
        <SectionTitle icon={<Map size={12} />} zh="展区平面" en="Site Plan" />
        <Minimap selectedId={selectedId} onSelect={onFocusArtwork} />
        <div className="mt-2 text-[9px] tracking-[0.18em]" style={{ color: 'rgba(233,228,216,0.35)' }}>
          点击标记可聚焦对应展品
        </div>
      </div>
    </aside>
  )
}
