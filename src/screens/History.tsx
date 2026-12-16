import { useState } from 'react'
import { Confirm, Icon } from '../components/ui'
import { VolumeStats, WorkoutDetails } from '../components/WorkoutDetails'
import { formatDate } from '../lib/date'
import { plural } from '../lib/format'
import { byTime } from '../lib/training'
import { useStore } from '../store'
import type { CompletedWorkout } from '../types'

export function HistoryScreen() {
  const { data, update, notify } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const [removing, setRemoving] = useState<CompletedWorkout | null>(null)
  const list = byTime(data.workouts).reverse()

  return (
    <>
      <header className="flex items-baseline justify-between">
        <h1 className="font-display text-3xl font-bold">История</h1>
        {list.length > 0 && <span className="text-dim">{list.length} {plural(list.length, ['тренировка', 'тренировки', 'тренировок'])}</span>}
      </header>
      {list.length === 0 && <div className="glass p-8 text-center text-dim">Здесь появятся законченные тренировки.</div>}
      {list.map((w) => {
        const expanded = open === w.id
        return (
          <article key={w.id} className="glass p-4">
            <div className="mb-3 flex items-center gap-3">
              <span className={`font-display grid size-11 shrink-0 place-items-center rounded-xl border text-xl font-bold ${w.workoutId === 'A' ? 'glow-cyan border-cyan/40' : 'glow-pink border-pink/40'}`}>{w.workoutId}</span>
              <h2 className="flex-1 font-semibold first-letter:uppercase">{formatDate(w.date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
            </div>
            <VolumeStats workout={w} />
            <button type="button" className="btn mt-3 w-full" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : w.id)}>
              {expanded ? 'Свернуть' : 'Подходы'} <Icon name={expanded ? 'up' : 'down'} size={18} />
            </button>
            {expanded && (
              <div className="mt-4">
                <WorkoutDetails workout={w} />
                <button type="button" className="btn btn-danger mt-4 w-full" onClick={() => setRemoving(w)}><Icon name="trash" size={18} /> Удалить запись</button>
              </div>
            )}
          </article>
        )
      })}
      {removing && (
        <Confirm
          title="Удалить тренировку?" danger yes="Удалить"
          text={`Тренировка ${removing.workoutId} за ${formatDate(removing.date)} исчезнет из истории и рекордов. Вернуть её нельзя.`}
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
