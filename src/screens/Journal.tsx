import { useState } from 'react'
import { NoteField, setWorkoutNote } from '../components/Note'
import { Confirm, Icon, PageHeader } from '../components/ui'
import { VolumeStats, WorkoutDetails } from '../components/WorkoutDetails'
import { addDays, formatDate, fromKey, toKey, weekStart } from '../lib/date'
import { num, plural } from '../lib/format'
import { useToday } from '../lib/hooks'
import { byTime } from '../lib/training'
import { useStore } from '../store'
import type { CompletedWorkout } from '../types'

export function JournalScreen({ onBack }: { onBack: () => void }) {
  const { data, update, notify } = useStore()
  const today = useToday()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [day, setDay] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [removing, setRemoving] = useState<CompletedWorkout | null>(null)
  const first = `${month}-01`
  const start = weekStart(first)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i)).filter((_, i, all) => i < 35 || all[35].startsWith(month))
  const list = byTime(data.workouts).reverse().filter((w) => (day ? w.date === day : w.date.startsWith(month)))
  const shift = (n: number) => {
    const d = fromKey(first)
    setMonth(toKey(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7))
    setDay(null)
  }

  return (
    <>
      <PageHeader title="Журнал" onBack={onBack} />
      <section className="card p-4">
        <div className="mb-2 flex items-center justify-between">
          <button type="button" className="btn btn-icon btn-quiet shadow-none" onClick={() => shift(-1)} aria-label="Предыдущий месяц"><Icon name="back" /></button>
          <h2 className="h2 first-letter:uppercase">{formatDate(first, { month: 'long', year: 'numeric' })}</h2>
          <button type="button" className="btn btn-icon btn-quiet shadow-none" disabled={month >= today.slice(0, 7)} onClick={() => shift(1)} aria-label="Следующий месяц"><Icon name="right" /></button>
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center">
          {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((t) => <span key={t} className="text-xs text-dim">{t}</span>)}
          {cells.map((d) => {
            const w = data.workouts.find((x) => x.date === d)
            const walked = (data.steps[d] ?? 0) >= data.settings.stepsMin
            return d.startsWith(month) ? (
              <button key={d} type="button" disabled={d > today} aria-pressed={d === day} onClick={() => setDay(d === day ? null : d)} aria-label={`${formatDate(d)}${w ? `, тренировка «${w.name}»` : ''}${walked ? ', норма шагов' : ''}`} className="grid h-12 place-items-center disabled:opacity-35">
                <span className={`grid size-10 place-items-center rounded-full text-[15px] ${w ? 'bg-green font-semibold text-on' : walked ? 'bg-walk' : ''} ${d === day ? 'ring-2 ring-ink ring-offset-2' : ''} ${d === today && !w ? 'font-bold underline' : ''}`}>{Number(d.slice(8))}</span>
              </button>
            ) : <span key={d} />
          })}
        </div>
      </section>

      <div className="flex min-h-12 items-center justify-between px-3 text-dim">
        <span>{day ? `${formatDate(day)}${data.steps[day] ? ` · ${num(data.steps[day])} шагов` : ''}` : `${list.length} ${plural(list.length, ['тренировка', 'тренировки', 'тренировок'])} за месяц`}</span>
        {day && <button type="button" className="btn btn-quiet px-3 text-sm" onClick={() => setDay(null)}>Весь месяц</button>}
      </div>
      {list.length === 0 && <div className="card p-8 text-center text-dim">{day ? 'В этот день тренировки не было.' : 'В этом месяце тренировок нет.'}</div>}
      {list.map((w) => {
        const expanded = open === w.id
        return (
          <article key={w.id} className="card p-4">
            <div className="mb-3 flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sage"><Icon name="dumbbell" /></span>
              <div className="min-w-0 flex-1"><h2 className="leading-snug font-semibold">{w.name}</h2><p className="text-sm text-dim">{formatDate(w.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
            </div>
            <VolumeStats workout={w} />
            {w.note && !expanded && <p className="mt-3 whitespace-pre-wrap text-dim">{w.note}</p>}
            <button type="button" className="btn mt-3 w-full" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : w.id)}>
              {expanded ? 'Свернуть' : 'Подходы'} <Icon name={expanded ? 'up' : 'down'} size={18} />
            </button>
            {expanded && (
              <div className="mt-4">
                <WorkoutDetails workout={w} />
                <div className="mt-4"><NoteField label="Заметка к тренировке" value={w.note} placeholder="Например, болело плечо" onChange={(t) => update((d) => setWorkoutNote(d, w.id, t))} /></div>
                <button type="button" className="btn btn-danger mt-4 w-full" onClick={() => setRemoving(w)}><Icon name="trash" size={18} /> Удалить запись</button>
              </div>
            )}
          </article>
        )
      })}
      {removing && (
        <Confirm
          title="Удалить тренировку?" danger yes="Удалить"
          text={`«${removing.name}» за ${formatDate(removing.date)} исчезнет из журнала и рекордов. Вернуть её нельзя.`}
          onYes={() => {
            update((d) => ({ ...d, workouts: d.workouts.filter((w) => w.id !== removing.id) }))
            setRemoving(null)
            notify('Тренировка удалена')
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  )
}
