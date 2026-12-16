import { AdviceBanner } from '../components/AdviceBanner'
import { StepsCard } from '../components/StepsCard'
import { Card, Icon, Stat } from '../components/ui'
import { formatDate, weekday } from '../lib/date'
import { num, plural, range, signed, unit, weightLabel } from '../lib/format'
import { useToday } from '../lib/hooks'
import { nextTrainingDay, weekSummary } from '../lib/stats'
import { adviceFor, currentVariant, nextWorkoutId, recordText } from '../lib/training'
import { useStore } from '../store'
import type { Block, WorkoutId } from '../types'
import { taskText } from './Workout'

const WorkoutPlan = ({ blocks }: { blocks: Block[] }) => (
  <div className="space-y-3">
    {blocks.map((b) => (
      <div key={b.id}>
        <div className="text-sm text-cyan">
          {b.name} · {b.kind === 'circuit' ? `${b.rounds} ${plural(b.rounds, ['круг', 'круга', 'кругов'])}` : `${b.minutes} мин`}
        </div>
        <ul className="mt-1 space-y-1">
          {b.kind === 'circuit'
            ? b.exercises.map((e) => {
                const v = currentVariant(e)
                return (
                  <li key={e.id} className="flex justify-between gap-3">
                    <span>{v.name}</span>
                    <span className="shrink-0 text-right text-sm text-dim">{range(v.min, v.max)} {v.type === 'time' ? unit(v.type) : ''} · {weightLabel(v.weight)}</span>
                  </li>
                )
              })
            : [...b.odd, ...b.even].map((t) => <li key={t.id}>{taskText(t)}</li>)}
        </ul>
      </div>
    ))}
  </div>
)

export function TodayScreen({ onStart, onResume }: { onStart: (id: WorkoutId) => void; onResume: () => void }) {
  const { data } = useStore()
  const today = useToday()
  const next = nextWorkoutId(data.workouts)
  const doneToday = data.workouts.filter((w) => w.date === today)
  const trainingDay = data.settings.trainingDays.includes(weekday(today))
  const trainNow = trainingDay && doneToday.length === 0
  const blocks = data.program[next]
  const upcoming = nextTrainingDay(data.settings.trainingDays, today)
  const advised = blocks.flatMap((b) =>
    b.kind === 'circuit' ? b.exercises.filter((e) => adviceFor(data.workouts, e, b.restSec)).map((e) => ({ b, e })) : [],
  )

  return (
    <>
      <header>
        <p className="text-dim first-letter:uppercase">{formatDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 className="font-display text-3xl font-bold">
          {trainNow ? <>Тренировка <span className="glow-pink">{next}</span></> : doneToday.length ? 'Тренировка сделана' : 'День ходьбы'}
        </h1>
      </header>

      {data.active ? (
        <Card title={`Тренировка ${data.active.workoutId} не закончена`} hot>
          <p className="mb-4 text-dim">Подходов записано: {data.active.sets.length}. Продолжишь с того же места.</p>
          <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={onResume}><Icon name="play" /> Продолжить</button>
        </Card>
      ) : (
        trainNow && (
          <Card hot>
            <WorkoutPlan blocks={blocks} />
            <button type="button" className="btn btn-main mt-5 h-16 w-full text-xl" onClick={() => onStart(next)}>Начать</button>
          </Card>
        )
      )}
      {!data.active && advised.map(({ b, e }) => b.kind === 'circuit' && <AdviceBanner key={e.id} ex={e} blockId={b.id} blockRest={b.restSec} showName />)}

      <StepsCard hot={!trainNow && !data.active} />

      {!trainNow && !data.active && (
        <Card title={`Следующая: тренировка ${next}`} aside={upcoming && formatDate(upcoming, { weekday: 'short', day: 'numeric', month: 'short' })}>
          <WorkoutPlan blocks={blocks} />
          <button type="button" className="btn btn-on mt-5 w-full" onClick={() => onStart(next)}>Тренироваться всё равно</button>
        </Card>
      )}
      <WeekCard today={today} />
    </>
  )
}

const WeekCard = ({ today }: { today: string }) => {
  const { data } = useStore()
  const w = weekSummary(data, today)
  const short = { day: 'numeric', month: 'short' } as const
  return (
    <Card title="Итог недели" aside={`${formatDate(w.from, short)} – ${formatDate(w.to, short)}`}>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <Stat label="тренировки" value={`${w.workouts}/${w.planned}`} tone={w.planned > 0 && w.workouts >= w.planned ? 'glow-acid' : ''} />
        <Stat label="шагов в среднем" value={w.avgSteps === null ? '—' : num(w.avgSteps)} />
        <Stat label="вес за неделю" value={w.weightChange === null ? '—' : `${signed(w.weightChange)} кг`} />
        <Stat label={plural(w.records.length, ['рекорд', 'рекорда', 'рекордов'])} value={w.records.length} tone={w.records.length ? 'glow-acid' : ''} />
      </div>
      {w.records.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          {w.records.map((r) => <li key={r.key}>{recordText(r.family, r.name, r.type, r.value)}{r.type !== 'time' && <span className="text-dim"> · {r.name}</span>}</li>)}
        </ul>
      )}
    </Card>
  )
}
