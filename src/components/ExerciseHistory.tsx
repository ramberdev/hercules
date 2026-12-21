import { lazy, Suspense, useState } from 'react'
import { dayNumber, formatDate } from '../lib/date'
import { num, unit, weightLabel } from '../lib/format'
import type { ExerciseRef } from '../lib/library'
import { exerciseHistory, personalRecords, type RecordEntry } from '../lib/training'
import { useStore } from '../store'
import { NoteField, setExerciseNote } from './Note'
import { RecordCard } from './RecordCard'
import { Icon, Segmented, Stat } from './ui'

const TrendChart = lazy(() => import('./TrendChart'))
const FIRST = 5

/** Прогресс по одному упражнению: график, максимум на раз, лучшие подходы, заметка и вся история. */
export function ExerciseHistory({ exercise: e }: { exercise: ExerciseRef }) {
  const { data, update } = useStore()
  const [metric, setMetric] = useState<'weight' | 'max'>('weight')
  const [all, setAll] = useState(false)
  const [card, setCard] = useState<RecordEntry | null>(null)
  const history = exerciseHistory(data.workouts, e.id)
  const weighted = history.some((h) => h.weight > 0)
  const best = history.reduce<number | null>((m, h) => (h.max !== null && h.max > (m ?? 0) ? h.max : m), null)
  const shown = weighted && metric === 'max' && best !== null ? 'max' : weighted ? 'weight' : 'value'
  const points = [...new Map(history.flatMap((h) => {
    const y = h[shown]
    return y === null ? [] : [[h.date, { date: h.date, day: dayNumber(h.date), kg: Math.round(y * 10) / 10, avg: 0 }] as const]
  })).values()]
  const records = personalRecords(data.workouts).filter((r) => r.key.split('|')[1] === e.id).sort((a, b) => b.weight - a.weight || b.value - a.value)
  const latest = [...history].reverse()

  return (
    <div className="space-y-3">
      <NoteField label="Заметка к упражнению" value={data.exerciseNotes[e.id] ?? ''} placeholder="Например, сиденье на 4" onChange={(t) => update((d) => setExerciseNote(d, e.id, t))} />
      {history.length === 0 ? (
        <p className="card p-4 text-dim">График и история появятся после первой тренировки с этим упражнением.</p>
      ) : (
        <>
          <section className="card space-y-4 p-4" aria-label="Прогресс">
            <div className="grid grid-cols-3 gap-3">
              {weighted ? <Stat label="лучший вес, кг" value={num(Math.max(...history.map((h) => h.weight)), 2)} /> : <Stat label={`лучший подход, ${unit(e.type)}`} value={Math.max(...history.map((h) => h.value))} />}
              {weighted && <Stat label="на раз, кг, расчёт" value={best === null ? '—' : `≈ ${num(best, 0)}`} />}
              <Stat label="тренировок" value={history.length} />
            </div>
            {weighted && best !== null && <Segmented label="Что показать на графике" value={metric} options={[['weight', 'Вес'], ['max', 'На раз']]} onChange={setMetric} />}
            <Suspense fallback={<div className="h-56" />}><TrendChart points={points} unit={weighted ? 'кг' : unit(e.type)} /></Suspense>
            {weighted && best !== null && metric === 'max' && <p className="text-sm text-dim">Оценка по формуле Эпли для подходов до 12 повторов. Проверять её настоящим подходом на раз не нужно.</p>}
          </section>
          <section className="card p-4" aria-label="Лучшие подходы">
            <h3 className="h2 mb-1">Лучшие подходы</h3>
            <ul className="divide-y divide-line">
              {records.map((r) => (
                <li key={r.key} className="flex items-center justify-between gap-3 py-1">
                  <span>{weightLabel(r.weight)} × <b>{num(r.value)}</b> {unit(r.type)}<span className="block text-sm text-dim">{formatDate(r.date)}</span></span>
                  <button type="button" className="grid size-12 place-items-center" aria-label={`Карточка рекорда: ${weightLabel(r.weight)} × ${r.value}`} onClick={() => setCard(r)}><Icon name="share" size={20} /></button>
                </li>
              ))}
            </ul>
          </section>
          <section className="card p-4" aria-label="История">
            <h3 className="h2 mb-1">История</h3>
            <ul className="divide-y divide-line">
              {(all ? latest : latest.slice(0, FIRST)).map((h) => (
                <li key={h.id} className="py-3">
                  <div className="flex justify-between gap-3 text-sm text-dim"><span>{formatDate(h.date, { day: 'numeric', month: 'long', year: 'numeric' })}</span>{h.max !== null && <span>на раз ≈ {num(h.max, 0)} кг</span>}</div>
                  <p className="mt-1">{h.sets.map((s) => `${s.kind === 'warmup' ? 'разм. ' : s.kind === 'drop' ? 'дроп ' : ''}${s.weight > 0 ? `${num(s.weight, 2)} × ` : ''}${s.value}`).join(' · ')}</p>
                  {h.note && <p className="mt-1 text-sm text-dim">{h.note}</p>}
                </li>
              ))}
            </ul>
            {latest.length > FIRST && !all && <button type="button" className="btn mt-1 w-full" onClick={() => setAll(true)}>Показать все: {latest.length}</button>}
          </section>
        </>
      )}
      {card && <RecordCard record={card} onClose={() => setCard(null)} />}
    </div>
  )
}
