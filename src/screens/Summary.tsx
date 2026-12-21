import { useRef, useState } from 'react'
import { NoteField, setWorkoutNote } from '../components/Note'
import { RecordCard } from '../components/RecordCard'
import { Icon } from '../components/ui'
import { VolumeStats, WorkoutDetails } from '../components/WorkoutDetails'
import { formatDate } from '../lib/date'
import { useLeave } from '../lib/motion'
import { useBack } from '../lib/telegram'
import { recordDetail, recordsBroken, recordText, type RecordEntry } from '../lib/training'
import { useStore } from '../store'
import type { CompletedWorkout } from '../types'

export function Summary({ workout: w, onClose }: { workout: CompletedWorkout; onClose: () => void }) {
  const { data, update } = useStore()
  const [card, setCard] = useState<RecordEntry | null>(null)
  const root = useRef<HTMLDivElement>(null)
  useLeave(root, 'screen')
  useBack(onClose)
  // Рекорды именно этой тренировки: сравниваем с тем, что было до неё.
  const records = recordsBroken(data.workouts.filter((x) => x.startedAt < w.startedAt && x.date !== w.date).concat(w), w.date, w.date)
  return (
    <div ref={root} className="screen-in fixed inset-0 z-40 overflow-y-auto bg-bg" role="dialog" aria-modal="true" aria-label="Итоги тренировки">
      <div className="mx-auto flex min-h-full max-w-[480px] flex-col gap-4 px-4 pt-[calc(var(--safe-t)+2rem)] pb-[calc(var(--safe-b)+1rem)]">
        <header className="text-center">
          <span className="pop-in mx-auto mb-4 grid size-16 place-items-center rounded-full bg-green text-on"><Icon name="check" size={34} /></span>
          <h1 className="h1">{w.name}: готово</h1>
          <p className="mt-1 text-dim">{formatDate(w.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </header>
        <div className="card p-4"><VolumeStats workout={w} /></div>
        {records.length > 0 && (
          <div className="rounded-3xl bg-leaf p-4">
            <h2 className="h2 text-green">Новые рекорды</h2>
            <ul className="mt-2 space-y-1">
              {records.map((r) => (
                <li key={r.key} className="flex items-center justify-between gap-3">
                  <span>{recordText(r.family, r.name, r.type, r.value)} <span className="text-sm text-dim">{recordDetail(r.family, r.name, r.type)}</span></span>
                  <button type="button" className="grid size-12 shrink-0 place-items-center" aria-label={`Карточка рекорда: ${r.name}`} onClick={() => setCard(r)}><Icon name="share" size={20} /></button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="card p-4"><WorkoutDetails workout={w} /></div>
        <div className="card p-4"><NoteField label="Заметка к тренировке" value={w.note} placeholder="Например, болело плечо" onChange={(t) => update((d) => setWorkoutNote(d, w.id, t))} /></div>
        <div className="sticky bottom-4 mt-auto">
          <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={onClose}>На главный</button>
        </div>
      </div>
      {card && <RecordCard record={card} onClose={() => setCard(null)} />}
    </div>
  )
}
