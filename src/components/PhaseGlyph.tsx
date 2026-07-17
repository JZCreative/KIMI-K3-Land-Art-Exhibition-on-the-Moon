import { Globe, Rocket, ArrowDownToLine, Hammer, MoonStar } from 'lucide-react'
import { PHASES } from '../data/exhibition'

interface PhaseGlyphProps {
  phaseId: number
  size?: number
  color?: string
}

/** 阶段图标（模块级组件，避免渲染期动态创建组件） */
export function PhaseGlyph({ phaseId, size = 12, color }: PhaseGlyphProps) {
  const style = { color }
  const icon = PHASES[phaseId]?.icon
  switch (icon) {
    case 'globe':
      return <Globe size={size} strokeWidth={1.5} style={style} />
    case 'rocket':
      return <Rocket size={size} strokeWidth={1.5} style={style} />
    case 'lander':
      return <ArrowDownToLine size={size} strokeWidth={1.5} style={style} />
    case 'crane':
      return <Hammer size={size} strokeWidth={1.5} style={style} />
    case 'moon':
      return <MoonStar size={size} strokeWidth={1.5} style={style} />
    default:
      return null
  }
}
