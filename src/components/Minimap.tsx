import { ARTWORKS, type ArtworkId } from '../data/exhibition'

interface MinimapProps {
  selectedId: ArtworkId | null
  onSelect: (id: ArtworkId) => void
}

/** 展区平面小地图：4km × 4km，标注六件展品与着陆场 */
export function Minimap({ selectedId, onSelect }: MinimapProps) {
  // 世界坐标 [-2200, 2200] → viewBox 220 见方
  const S = 220
  const toMap = (x: number, z: number) => ({
    x: ((x + 2200) / 4400) * S,
    y: ((z + 2200) / 4400) * S,
  })

  return (
    <svg
      viewBox={`0 0 ${S} ${S}`}
      className="h-auto w-full"
      style={{ background: 'rgba(233,228,216,0.03)', border: '1px solid rgba(233,228,216,0.1)' }}
      role="img"
      aria-label="展区平面小地图"
    >
      {/* 展区边界 4km */}
      {(() => {
        const a = toMap(-2000, -2000)
        const b = toMap(2000, 2000)
        return (
          <rect
            x={a.x}
            y={a.y}
            width={b.x - a.x}
            height={b.y - a.y}
            fill="none"
            stroke="rgba(216,162,74,0.35)"
            strokeWidth="0.6"
            strokeDasharray="3 2"
          />
        )
      })()}
      {/* 测绘网格 */}
      {[-1000, 0, 1000].map((c) => {
        const p1 = toMap(c, -2000)
        const p2 = toMap(c, 2000)
        const p3 = toMap(-2000, c)
        const p4 = toMap(2000, c)
        return (
          <g key={c} stroke="rgba(233,228,216,0.07)" strokeWidth="0.5">
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} />
            <line x1={p3.x} y1={p3.y} x2={p4.x} y2={p4.y} />
          </g>
        )
      })}

      {/* 着陆场 */}
      {(() => {
        const p = toMap(150, 130)
        return (
          <g>
            <circle cx={p.x} cy={p.y} r="5" fill="none" stroke="rgba(106,159,216,0.6)" strokeWidth="0.7" />
            <circle cx={p.x} cy={p.y} r="1.2" fill="rgba(106,159,216,0.9)" />
            <text x={p.x + 8} y={p.y + 2.5} fontSize="6" fill="rgba(106,159,216,0.75)" letterSpacing="1">
              着陆场
            </text>
          </g>
        )
      })()}

      {/* 展品 */}
      {ARTWORKS.map((a) => {
        const p = toMap(a.position.x, a.position.z)
        const sel = a.id === selectedId
        const color = sel ? '#ffe2ae' : a.accent
        const r = 3.2 + Math.min(3.5, a.footprint / 130)
        return (
          <g
            key={a.id}
            onClick={() => onSelect(a.id)}
            className="cursor-pointer"
            style={{ pointerEvents: 'auto' }}
          >
            <circle cx={p.x} cy={p.y} r="11" fill="transparent" />
            {a.mapShape === 'ring' && (
              <g stroke={color} strokeWidth={sel ? 1.6 : 1} fill="none">
                <line x1={p.x - r} y1={p.y} x2={p.x + r} y2={p.y} />
                {[-0.6, -0.2, 0.2, 0.6].map((k) => (
                  <line key={k} x1={p.x + r * k} y1={p.y - 1.6} x2={p.x + r * k} y2={p.y + 1.6} />
                ))}
                <line x1={p.x} y1={p.y - r * 0.9} x2={p.x} y2={p.y + r * 0.9} strokeDasharray="1.4 1.4" />
              </g>
            )}
            {a.mapShape === 'spiral' && (
              <path
                d={`M ${p.x - r} ${p.y + r * 0.4} C ${p.x - r * 0.3} ${p.y - r} ${p.x + r * 0.2} ${p.y + r * 0.7} ${p.x + r} ${p.y - r * 0.5}`}
                fill="none"
                stroke={color}
                strokeWidth={sel ? 2 : 1.4}
              />
            )}
            {a.mapShape === 'terraces' && (
              <g stroke={color} strokeWidth={sel ? 1.6 : 1} fill="none">
                <circle cx={p.x} cy={p.y} r={r} />
                <circle cx={p.x} cy={p.y} r={r * 0.45} />
                <circle cx={p.x} cy={p.y} r="0.8" fill={color} stroke="none" />
              </g>
            )}
            {a.mapShape === 'grid' && (
              <g fill={color} stroke="none">
                {[
                  [-0.7, -0.7], [0, -0.7], [0.7, -0.7],
                  [-0.7, 0], [0, 0], [0.7, 0],
                  [-0.7, 0.7], [0, 0.7], [0.7, 0.7],
                ].map(([dx, dy], i) => (
                  <circle key={i} cx={p.x + dx * r} cy={p.y + dy * r} r={i === 4 ? 1.3 : 0.8} opacity={i === 4 ? 1 : 0.75} />
                ))}
              </g>
            )}
            {a.mapShape === 'gnomon' && (
              <g stroke={color} strokeWidth={sel ? 1.6 : 1} fill="none">
                <path
                  d={`M ${p.x - r} ${p.y + r * 0.6} C ${p.x - r * 0.4} ${p.y - r * 0.3} ${p.x + r * 0.3} ${p.y + r * 0.9} ${p.x + r} ${p.y - r * 0.6}`}
                  strokeWidth={sel ? 2.2 : 1.8}
                />
                <circle cx={p.x + r * 0.7} cy={p.y - r * 0.4} r="1.1" fill={color} stroke="none" />
              </g>
            )}
            {a.mapShape === 'array' && (
              <g stroke={color} strokeWidth={sel ? 1.6 : 1} fill="none">
                <path d={`M ${p.x - r * 0.8} ${p.y + r} L ${p.x + r * 0.7} ${p.y - r}`} strokeDasharray="2 1.6" />
                {[0, 1, 2].map((i) => (
                  <circle key={i} cx={p.x - r * 0.45 + i * r * 0.45} cy={p.y + r * 0.55 - i * r * 0.55} r="0.9" fill={color} stroke="none" />
                ))}
              </g>
            )}
            {sel && (
              <circle cx={p.x} cy={p.y} r={r + 3.5} fill="none" stroke="rgba(255,226,174,0.5)" strokeWidth="0.6" />
            )}
            <text
              x={p.x + r + 3.5}
              y={p.y + 2}
              fontSize="6.2"
              fill={sel ? '#ffe2ae' : 'rgba(233,228,216,0.6)'}
              letterSpacing="0.8"
            >
              {a.nameZh}
            </text>
          </g>
        )
      })}

      {/* 方位 */}
      <text x="8" y="14" fontSize="6" fill="rgba(233,228,216,0.4)" letterSpacing="2">
        静海展区 · 4 KM
      </text>
      <g stroke="rgba(233,228,216,0.4)" strokeWidth="0.6">
        <line x1="206" y1="16" x2="206" y2="8" />
        <line x1="203" y1="11" x2="206" y2="8" />
        <line x1="209" y1="11" x2="206" y2="8" />
      </g>
      <text x="202" y="24" fontSize="5" fill="rgba(233,228,216,0.4)">
        N
      </text>
    </svg>
  )
}
