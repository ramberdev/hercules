import { useMemo } from 'react'
import { useStore } from '../store'

const COLORS = ['#00f0ff', '#ff2bd6', '#39ff14', '#eef1ff']

const Confetti = () => {
  const bits = useMemo(
    () =>
      Array.from({ length: 44 }, (_, i) => {
        const angle = Math.random() * Math.PI * 2
        const dist = 120 + Math.random() * 260
        return {
          '--x': `${Math.cos(angle) * dist}px`,
          '--y': `${Math.sin(angle) * dist + 180}px`,
          '--r': `${Math.random() * 900 - 450}deg`,
          '--t': `${1 + Math.random() * 0.9}s`,
          background: COLORS[i % COLORS.length],
          boxShadow: `0 0 8px ${COLORS[i % COLORS.length]}`,
        } as React.CSSProperties
      }),
    [],
  )
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden" aria-hidden="true">
      <div className="flash absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 40%, rgb(57 255 20 / .4), rgb(0 240 255 / .15) 45%, transparent 75%)' }} />
      {bits.map((style, i) => (
        <i key={i} className="confetti absolute top-[38%] left-1/2 h-3 w-1.5 rounded-sm" style={style} />
      ))}
    </div>
  )
}

/** Тост, а для рекорда ещё вспышка и конфетти. */
export const Toasts = () => {
  const { toast } = useStore()
  const tone = { info: 'border-cyan/50', error: 'border-danger', record: 'border-acid shadow-[0_0_30px_rgb(57_255_20/.35)]' }
  return (
    <>
      {toast?.tone === 'record' && <Confetti key={toast.id} />}
      <div role="status" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.5rem)] z-[70] mx-auto max-w-[480px] px-4">
        {toast && (
          <div key={toast.id} className={`toast-in rounded-2xl border bg-panel px-4 py-3 text-center ${tone[toast.tone]}`}>
            <div className={`font-semibold ${toast.tone === 'record' ? 'glow-acid text-lg' : ''}`}>{toast.text}</div>
            {toast.detail && <div className="text-sm text-dim">{toast.detail}</div>}
          </div>
        )}
      </div>
    </>
  )
}
