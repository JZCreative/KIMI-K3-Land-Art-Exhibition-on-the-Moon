import { useEffect, useState } from 'react'
import { MousePointer2, Move, ZoomIn } from 'lucide-react'

/** 首次进入的操作提示，数秒后自动淡出 */
export function HelpHint() {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const t = window.setTimeout(() => setVisible(false), 9000)
    return () => window.clearTimeout(t)
  }, [])

  return (
    <div
      className="pointer-events-none absolute bottom-32 left-5 z-20 transition-opacity duration-1000 md:bottom-28 md:left-8"
      style={{ opacity: visible ? 1 : 0 }}
    >
      <div
        className="border px-4 py-3"
        style={{
          background: 'rgba(7,7,10,0.6)',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          borderColor: 'var(--lx-line)',
        }}
      >
        <div className="flex items-center gap-2.5 py-0.5 text-[11px] tracking-[0.15em]" style={{ color: 'rgba(233,228,216,0.75)' }}>
          <Move size={12} style={{ color: 'var(--lx-amber)' }} /> 拖拽旋转视角
        </div>
        <div className="flex items-center gap-2.5 py-0.5 text-[11px] tracking-[0.15em]" style={{ color: 'rgba(233,228,216,0.75)' }}>
          <ZoomIn size={12} style={{ color: 'var(--lx-amber)' }} /> 滚轮缩放 0.3 – 10 km
        </div>
        <div className="flex items-center gap-2.5 py-0.5 text-[11px] tracking-[0.15em]" style={{ color: 'rgba(233,228,216,0.75)' }}>
          <MousePointer2 size={12} style={{ color: 'var(--lx-amber)' }} /> 点击展品查看详情
        </div>
      </div>
    </div>
  )
}
