import { num } from '../lib/format'
import { BARS, platesFor } from '../lib/plates'
import { useStore } from '../store'

const sideText = (side: number[]) => (side.length ? side.map((p) => num(p, 2)).join(' + ') : 'пустой гриф')

/** Одна строка для карточки подхода. */
export const PlatesLine = ({ weight }: { weight: number }) => {
  const { barKg, plates } = useStore().data.settings
  const set = platesFor(weight, barKg, plates)
  if (!set || set.rest) return null
  return <p className="mt-1.5 text-center text-sm text-dim">{set.side.length ? 'На сторону: ' : ''}<span className="font-semibold text-ink">{sideText(set.side)}</span></p>
}

/** Рисунок половины грифа и расклад. Меняется вместе с барабаном веса. */
export const PlatesPanel = ({ weight }: { weight: number }) => {
  const { data, update } = useStore()
  const { barKg, plates } = data.settings
  const set = platesFor(weight, barKg, plates)
  return (
    <section className="card mt-3 p-4" aria-label="Блины на гриф">
      <div className="relative flex h-16 items-center" aria-hidden="true">
        <span className="absolute inset-x-0 h-2 rounded-full bg-edge-strong" />
        <span className="relative ml-6 h-6 w-2 rounded-sm bg-edge-strong" />
        <span className="relative ml-1 flex items-center gap-1">
          {set?.side.map((p, i) => <span key={i} className="rounded-md bg-ink" style={{ width: 8 + Math.min(p, 20) / 3, height: 22 + Math.sqrt(p) * 8.4 }} />)}
        </span>
      </div>
      <p className="mt-2 text-center" aria-live="polite">
        {!set ? `Меньше грифа: он весит ${barKg} кг` : <>{set.side.length > 0 && 'На сторону: '}<b>{sideText(set.side)}</b></>}
        {!!set?.rest && <span className="block text-sm text-rust">Ровно не набрать, не хватает {num(set.rest, 2)} кг</span>}
      </p>
      <div className="mt-3 flex items-center justify-center gap-2" role="group" aria-label="Вес грифа">
        <span className="text-sm text-dim">Гриф</span>
        {BARS.map((b) => (
          <button key={b} type="button" aria-pressed={b === barKg} className={`btn px-4 ${b === barKg ? 'btn-on' : ''}`} onClick={() => update((d) => ({ ...d, settings: { ...d.settings, barKg: b } }))}>{b} кг</button>
        ))}
      </div>
    </section>
  )
}
