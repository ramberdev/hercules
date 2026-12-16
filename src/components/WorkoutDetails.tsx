import { formatClock } from '../lib/date'
import { num, unit, weightLabel } from '../lib/format'
import { RIR_LABEL, workoutVolume } from '../lib/training'
import type { CompletedWorkout, Rir } from '../types'
import { Stat } from './ui'

const RIR_TONE: Record<Rir, string> = { easy: 'text-acid', ok: 'text-cyan', fail: 'text-[#ff8be8]' }

export const VolumeStats = ({ workout: w }: { workout: CompletedWorkout }) => {
  const vol = workoutVolume(w)
  return (
    <div className="grid grid-cols-3 gap-3">
      <Stat label="длительность" value={formatClock(w.durationSec)} />
      <Stat label="объём, кг" value={num(vol.kg, 0)} tone="text-cyan" />
      <Stat label="повторы со своим весом" value={vol.bodyweightReps} />
    </div>
  )
}

export const WorkoutDetails = ({ workout: w }: { workout: CompletedWorkout }) => (
  <div className="divide-y divide-line">
    {w.exercises.map((e) => (
      <div key={e.exerciseId} className="py-3 first:pt-0 last:pb-0">
        <div className="flex justify-between gap-3">
          <span className="font-semibold">{e.name}</span>
          <span className="shrink-0 text-sm text-dim">{weightLabel(e.weight)}</span>
        </div>
        <ol className="mt-1.5 flex flex-wrap gap-2">
          {e.sets.map((s, i) => (
            <li key={i} className="rounded-lg bg-white/5 px-2.5 py-1 text-sm">
              <span className="font-semibold">{s.value}</span> <span className="text-dim">{unit(e.type)}</span>
              {s.rir && <span className={`ml-1.5 ${RIR_TONE[s.rir]}`}>{RIR_LABEL[s.rir]}</span>}
            </li>
          ))}
        </ol>
      </div>
    ))}
    {w.emoms.map((e, i) => (
      <div key={i} className="py-3 first:pt-0 last:pb-0">
        <span className="font-semibold">{e.name}</span>
        <p className="mt-1 text-sm text-dim">
          Выполнено минут: {e.results.filter((r) => r === 'done').length} из {e.results.length}
        </p>
      </div>
    ))}
  </div>
)
