import { useState } from 'react'
import { dayNumber } from '../lib/date'

/** Маленький график-подложка для карточки показателя. */
export const MiniArea = ({ values, color }: { values: Record<string, number>; color: string }) => {
  const dates = Object.keys(values).sort().slice(-20)
  if (dates.length < 2) return null
  const xs = dates.map(dayNumber)
  const ys = dates.map((d) => values[d])
  const [x0, x1] = [xs[0], xs.at(-1)!]
  const lo = Math.min(...ys)
  const span = Math.max(...ys) - lo || 1
  const pts = xs.map((x, i) => `${((x - x0) / (x1 - x0)) * 100},${34 - ((ys[i] - lo) / span) * 26}`)
  return (
    <svg viewBox="0 0 100 48" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-16 w-full" aria-hidden="true">
      <path d={`M${pts.join('L')}L100,48L0,48Z`} fill={color} opacity=".16" />
      <path d={`M${pts.join('L')}`} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export interface BarItem {
  key: string
  /** подпись под столбцом, может быть пустой */
  tick: string
  label: string
  value: number
}

/** Столбцы с линией среднего. Касание столбца показывает его значение под графиком. */
export const Bars = ({ items, color, format }: { items: BarItem[]; color: string; format: (n: number) => string }) => {
  const [picked, setPicked] = useState<string | null>(null)
  const known = items.filter((i) => i.value > 0)
  const avg = known.length ? known.reduce((s, i) => s + i.value, 0) / known.length : 0
  const top = Math.max(1, avg * 1.35, ...items.map((i) => i.value))
  const cur = items.find((i) => i.key === picked)
  const gap = items.length > 14 ? 'gap-0.5' : 'gap-2.5'
  const round = items.length > 14 ? 'rounded' : 'rounded-xl'
  return (
    <div>
      <div className={`relative flex h-40 items-end ${gap}`}>
        {items.map((i, n) => (
          <button key={i.key} type="button" onClick={() => setPicked(i.key === picked ? null : i.key)} aria-pressed={i.key === picked} aria-label={`${i.label}: ${i.value ? format(i.value) : 'нет записи'}`} className="flex h-full min-w-0 flex-1 items-end">
            <span className={`grow-in w-full ${i.value ? round : 'rounded'}`} style={{ height: i.value ? `max(6px, ${(i.value / top) * 100}%)` : 6, background: i.value ? color : 'var(--color-mist)', opacity: cur && cur !== i ? 0.45 : 1, animationDelay: `${(n / items.length) * 220}ms` }} />
          </button>
        ))}
        {avg > 0 && (
          <div className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-ink/70" style={{ bottom: `${(avg / top) * 100}%` }}>
            <span className="float absolute right-0 bottom-1 rounded-full px-3 py-1.5 text-xs font-semibold">В среднем {format(avg)}</span>
          </div>
        )}
      </div>
      <div className={`mt-2 flex ${gap}`}>
        {items.map((i) => <span key={i.key} className={`min-w-0 flex-1 text-center whitespace-nowrap text-dim ${items.length > 14 ? 'text-[11px]' : 'text-sm'}`}>{i.tick}</span>)}
      </div>
      <p className="text-center text-sm" aria-live="polite">{cur && <span className="mt-2 block text-dim">{cur.label}: <span className="font-semibold text-ink">{cur.value ? format(cur.value) : 'нет записи'}</span></span>}</p>
    </div>
  )
}
