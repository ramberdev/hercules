import { VolumeStats, WorkoutDetails } from '../components/WorkoutDetails'
import { formatDate } from '../lib/date'
import { recordsBroken, recordText } from '../lib/training'
import { useStore } from '../store'
import type { CompletedWorkout } from '../types'

export function Summary({ workout: w, onClose }: { workout: CompletedWorkout; onClose: () => void }) {
  const { data } = useStore()
  // Рекорды именно этой тренировки: сравниваем с тем, что было до неё.
  const records = recordsBroken(data.workouts.filter((x) => x.startedAt < w.startedAt && x.date !== w.date).concat(w), w.date, w.date)
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-void" role="dialog" aria-modal="true" aria-label="Итоги тренировки">
      <div className="mx-auto flex min-h-full max-w-[480px] flex-col gap-4 px-4 pt-[calc(env(safe-area-inset-top)+2rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <header className="text-center">
          <h1 className="font-display glow-acid text-3xl font-bold">Тренировка {w.workoutId} готова</h1>
          <p className="mt-1 text-dim">{formatDate(w.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </header>
        <div className="glass glass-hot p-4"><VolumeStats workout={w} /></div>
        {records.length > 0 && (
          <div className="rounded-2xl border border-acid/50 bg-acid/8 p-4">
            <h2 className="h2 text-acid">Новые рекорды</h2>
            <ul className="mt-2 space-y-1">
              {records.map((r) => (
                <li key={r.key}>{recordText(r.family, r.name, r.type, r.value)} {r.type !== 'time' && <span className="text-sm text-dim">{r.name}</span>}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="glass p-4"><WorkoutDetails workout={w} /></div>
        <div className="sticky bottom-4 mt-auto">
          <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={onClose}>На главный</button>
        </div>
      </div>
    </div>
  )
}
