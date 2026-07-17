import type { Artwork } from '../data/exhibition'

/** 用 SVG 为每件作品绘制示意小图（无外部图片），图形对应六件月球原生作品 */
export function ArtGlyph({ artwork, size = 120 }: { artwork: Artwork; size?: number }) {
  const stroke = artwork.accent
  const common = {
    fill: 'none',
    stroke,
    strokeWidth: 1.1,
    strokeLinecap: 'round' as const,
  }
  return (
    <svg
      width={size}
      height={size * 0.72}
      viewBox="0 0 120 86"
      className="shrink-0 opacity-90"
      aria-hidden
    >
      <rect x="0.5" y="0.5" width="119" height="85" fill="none" stroke="rgba(233,228,216,0.12)" />

      {/* 地食缝阵：一排石柱，中央缝隙落下光束，地球悬于正上方 */}
      {artwork.mapShape === 'ring' && (
        <g {...common}>
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <line
              key={i}
              x1={24 + i * 9}
              y1={i === 4 ? 30 : 34}
              x2={24 + i * 9}
              y2={62}
              strokeWidth={i === 4 ? 0 : 2.4}
              opacity={i === 4 ? 0 : 1}
            />
          ))}
          <line x1="60" y1="20" x2="60" y2="66" strokeDasharray="3 2.4" opacity="0.85" />
          <ellipse cx="60" cy="68" rx="12" ry="3" opacity="0.8" />
          <circle cx="60" cy="13" r="3.2" fill={stroke} stroke="none" opacity="0.9" />
          <line x1="16" y1="62" x2="104" y2="62" opacity="0.5" />
        </g>
      )}

      {/* 弹道书法：狂草笔触 + 抛射尘弧 */}
      {artwork.mapShape === 'spiral' && (
        <g {...common}>
          <path
            d="M 26 60 C 40 30 52 58 64 38 C 72 26 84 34 94 24"
            strokeWidth={3.2}
          />
          <path d="M 34 66 C 48 52 66 62 86 50" strokeWidth={1.8} opacity="0.75" />
          <path d="M 88 62 A 26 14 0 0 1 104 34" strokeDasharray="1.6 2.6" opacity="0.7" />
          <circle cx="88" cy="62" r="1.8" fill={stroke} stroke="none" />
        </g>
      )}

      {/* 地光灯塔：环形山壁上镜阵光束汇聚中央塔顶棱镜 */}
      {artwork.mapShape === 'terraces' && (
        <g {...common}>
          <path d="M 18 66 A 42 26 0 0 1 102 66" opacity="0.7" />
          <line x1="60" y1="46" x2="60" y2="66" strokeWidth={1.6} />
          <path d="M 56 46 L 64 46 L 60 38 Z" strokeWidth={1} />
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const x = 26 + i * 13.6
            const y = 58 - Math.sin((i / 5) * Math.PI) * 14
            return (
              <g key={i}>
                <circle cx={x} cy={y} r="1.6" fill={stroke} stroke="none" />
                <line x1={x} y1={y} x2="60" y2="42" strokeDasharray="2 2" opacity="0.6" />
              </g>
            )
          })}
          <circle cx="60" cy="41" r="2.4" fill={stroke} stroke="none" opacity="0.95" />
        </g>
      )}

      {/* 月震光原：密集桩阵 + 同心涟漪波 */}
      {artwork.mapShape === 'grid' && (
        <g {...common}>
          {[26, 38, 50].map((r) => (
            <circle key={r} cx="60" cy="48" r={r * 0.62} strokeDasharray="1.6 3" opacity={1 - r / 60} />
          ))}
          {[
            [34, 56], [44, 62], [54, 66], [66, 66], [76, 62], [86, 56],
            [40, 44], [50, 48], [70, 48], [80, 44],
            [46, 34], [58, 32], [70, 34],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1" fill={stroke} stroke="none" opacity="0.85" />
          ))}
          <circle cx="60" cy="48" r="2" fill={stroke} stroke="none" />
        </g>
      )}

      {/* 烧结玻璃河：蜿蜒玻璃河 + 菲涅尔透镜发射光束 */}
      {artwork.mapShape === 'gnomon' && (
        <g {...common}>
          <path
            d="M 16 62 C 34 40 44 66 62 50 C 76 38 84 52 104 30"
            strokeWidth={4}
            opacity="0.85"
          />
          <path d="M 16 62 C 34 40 44 66 62 50 C 76 38 84 52 104 30" strokeWidth={1} stroke="#e9e4d8" opacity="0.5" />
          <circle cx="98" cy="56" r="6" strokeDasharray="2 2" />
          <line x1="98" y1="56" x2="104" y2="32" strokeDasharray="2.4 2" opacity="0.8" />
          <circle cx="104" cy="30" r="1.8" fill={stroke} stroke="none" />
        </g>
      )}

      {/* 百万年小径：碑 + 伸向远方的车辙与脚印 */}
      {artwork.mapShape === 'array' && (
        <g {...common}>
          <path d="M 26 66 L 30 34 L 42 30 L 44 66 Z" strokeWidth={1.2} />
          <line x1="52" y1="66" x2="72" y2="22" opacity="0.8" />
          <line x1="62" y1="66" x2="76" y2="22" opacity="0.8" />
          {[0, 1, 2, 3, 4].map((i) => (
            <circle
              key={i}
              cx={57 + i * 3.4}
              cy={62 - i * 8.4}
              r={1.2 - i * 0.12}
              fill={stroke}
              stroke="none"
              opacity={0.9 - i * 0.12}
            />
          ))}
          <circle cx="76" cy="18" r="2" fill={stroke} stroke="none" opacity="0.8" />
        </g>
      )}
    </svg>
  )
}
