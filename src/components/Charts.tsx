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

/** Столбцы с линией нормы. Значение выбранного столбца показано текстом над графиком. */
export const Bars = ({ items, goal, color, format }: { items: BarItem[]; goal: number; color: string; format: (n: number) => string }) => {
  const [picked, setPicked] = useState<string | null>(null)
  const top = Math.max(goal * 1.15, ...items.map((i) => i.value))
  const cur = items.find((i) => i.key === picked) ?? items.at(-1)!
  return (
    <div>
      <p className="mb-2 text-sm text-dim" aria-live="polite">{cur.label}: <span className="font-semibold text-ink">{cur.value ? format(cur.value) : 'нет записи'}</span></p>
      <div className="relative flex h-28 items-end gap-0.5">
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-dim" style={{ bottom: `${(goal / top) * 100}%` }}>
          <span className="absolute -top-5 right-0 bg-card/80 px-1 text-xs text-dim">{format(goal)}</span>
        </div>
        {items.map((i) => (
          <button key={i.key} type="button" onClick={() => setPicked(i.key)} aria-label={`${i.label}: ${i.value ? format(i.value) : 'нет записи'}`} className="flex h-full min-w-0 flex-1 items-end justify-center">
            <span className="w-full max-w-6 rounded-t" style={{ height: `${Math.max(1.5, (i.value / top) * 100)}%`, background: i.value ? color : 'var(--color-line)', opacity: i.key === cur.key ? 1 : 0.55 }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5">
        {items.map((i) => <span key={i.key} className="min-w-0 flex-1 text-center text-[11px] whitespace-nowrap text-dim">{i.tick}</span>)}
      </div>
    </div>
  )
}
