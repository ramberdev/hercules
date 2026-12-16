import { useState } from 'react'
import { AdviceBanner } from '../components/AdviceBanner'
import { addWater } from '../components/Sheets'
import { Card, Gauge, Icon, Section, Stat } from '../components/ui'
import { addDays, formatDate, weekday, weekStart } from '../lib/date'
import { num, plural, range, signed, weightLabel } from '../lib/format'
import { ACTIVITIES, activityKcal, dayActivity, formatMinutes, sleepMinutes, sleepScore, workoutKcal } from '../lib/health'
import { useToday } from '../lib/hooks'
import { activeStreak, latestWeight, nextTrainingDay, stepsStreak, weekSummary } from '../lib/stats'
import { adviceFor, currentVariant, nextWorkoutId, recordDetail, recordText } from '../lib/training'
import { useNav } from '../nav'
import { useStore } from '../store'
import type { Block, EmomTask } from '../types'

export const taskText = (t: EmomTask) => `${t.reps} ${t.name}`

export function HomeScreen() {
  const { data } = useStore()
  const { openSheet, openPage } = useNav()
  const today = useToday()
  const [shift, setShift] = useState(0)
  const date = addDays(today, shift)
  const s = data.settings
  const steps = data.steps[date] ?? 0
  const night = data.sleep[date]
  const score = sleepScore(data.sleep, date, s.sleepGoalMin)
  const day = dayActivity(data, date)
  const water = data.water[date] ?? 0
  const days = activeStreak(data.workouts, data.steps, s.stepsMin, today)

  return (
    <>
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-extrabold tracking-tighter">NEON GYM</h1>
        <div className="float flex items-center rounded-full p-1">
          <span className="flex h-10 items-center gap-1 rounded-full bg-sage px-3 font-semibold" aria-label={`Активных дней подряд: ${days}`}><Icon name="flame" size={19} />{days}</span>
          <button type="button" className="grid size-12 place-items-center" onClick={() => openPage('journal')} aria-label="Журнал"><Icon name="calendar" /></button>
          <button type="button" className="grid size-12 place-items-center" onClick={() => openPage('settings')} aria-label="Настройки"><Icon name="menu" /></button>
        </div>
      </header>

      <div className="grid grid-cols-3 border-b border-line" role="group" aria-label="День">
        {([[-1, 'Вчера'], [0, 'Сегодня'], [1, 'Завтра']] as const).map(([n, t]) => (
          <button key={n} type="button" aria-pressed={n === shift} onClick={() => setShift(n)} className={`-mb-px h-12 border-b-[3px] ${n === shift ? 'border-ink font-semibold' : 'border-transparent text-dim'}`}>{t}</button>
        ))}
      </div>

      <div key={date} className="card-in space-y-5">
        <p className="px-3 text-sm text-dim first-letter:uppercase">{formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        {shift <= 0 && (
          <div className="grid grid-cols-4 gap-2">
            <Gauge label="шаги" icon="steps" value={num(steps)} ratio={steps / s.stepsGoal} onClick={() => openSheet('steps', date)} />
            <Gauge label="сон" icon="moon" value={score ? String(score.total) : '—'} ratio={(score?.total ?? 0) / 100} onClick={() => openSheet('sleep', date)} />
            <Gauge label="активность" icon="flame" value={`${day.minutes} м`} ratio={day.minutes / s.activityGoalMin} onClick={() => openSheet('activity', date)} />
            <Gauge label="вода" icon="drop" value={`${num(water / 1000, 2)} л`} ratio={water / s.waterGoalMl} onClick={() => openSheet('water', date)} />
          </div>
        )}

        <ProgramCard date={date} today={today} />

        {shift <= 0 && (
          <>
            <Section title="Активность">
              <div className="card p-4">
                <div className="grid grid-cols-3 gap-3">
                  <Stat label="минут" value={day.minutes} />
                  <Stat label="ккал, оценка" value={num(day.kcal)} />
                  <Stat label="дней ≥ минимума шагов" value={stepsStreak(data.steps, s.stepsMin, today)} />
                </div>
                <ActivityList date={date} />
                <button type="button" className="btn mt-3 w-full" onClick={() => openSheet('activity', date)}><Icon name="plus" size={18} /> Добавить активность</button>
              </div>
            </Section>
            <div className="grid grid-cols-2 gap-3">
              <WaterCard date={date} />
              <button type="button" className="card flex flex-col items-start p-4 text-left" onClick={() => openSheet('sleep', date)}>
                <span className="flex items-center gap-2 text-dim"><Icon name="moon" size={18} /> Сон</span>
                <span className="big mt-3 block text-2xl">{night ? formatMinutes(sleepMinutes(night)) : '—'}</span>
                <span className="mt-1 block text-sm text-dim">{night ? `${night.bed} – ${night.wake}` : 'записать ночь'}</span>
              </button>
            </div>
          </>
        )}
        {shift === 0 && <WeekCard today={today} />}
      </div>
    </>
  )
}

const WeekStrip = ({ date, today }: { date: string; today: string }) => {
  const { data } = useStore()
  const start = weekStart(date)
  return (
    <ol className="grid grid-cols-7">
      {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((t, i) => {
        const d = addDays(start, i)
        const done = data.workouts.some((w) => w.date === d)
        const planned = data.settings.trainingDays.includes(weekday(d))
        return (
          <li key={d} className={`flex flex-col items-center gap-1.5 text-sm ${d === today ? 'font-bold' : 'text-dim'}`}>
            {t}
            <span className={`grid size-7 place-items-center rounded-full ${done ? 'bg-green text-white' : planned ? 'border-2 border-[#7c7e6b]' : 'border border-line'} ${d === today && !done ? 'bg-mist' : ''}`}>
              {done && <Icon name="check" size={16} />}
              <span className="sr-only">{done ? 'тренировка сделана' : planned ? 'тренировка по плану' : 'без тренировки'}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

const ProgramCard = ({ date, today }: { date: string; today: string }) => {
  const { data } = useStore()
  const { startWorkout, resumeWorkout, openPage } = useNav()
  const [open, setOpen] = useState(false)
  const next = nextWorkoutId(data.workouts)
  const blocks = data.program[next]
  const done = data.workouts.filter((w) => w.date === date)
  const trainingDay = data.settings.trainingDays.includes(weekday(date))
  const isToday = date === today
  const upcoming = nextTrainingDay(data.settings.trainingDays, today)
  const count = blocks.reduce((n, b) => n + (b.kind === 'circuit' ? b.exercises.length : 1), 0)
  const advised = blocks.flatMap((b) => (b.kind === 'circuit' ? b.exercises.filter((e) => adviceFor(data.workouts, e, b.restSec)).map((e) => ({ b, e })) : []))

  const title = data.active && isToday
    ? `Тренировка ${data.active.workoutId} на паузе`
    : done.length ? `Тренировка ${done.map((w) => w.workoutId).join(' и ')} сделана`
    : date < today ? (trainingDay ? 'Тренировки не было' : 'День ходьбы')
    : trainingDay ? `Тренировка ${next}` : 'День ходьбы'

  return (
    <Section title="Тренировка" aside={<button type="button" className="btn btn-quiet -my-2 px-3 text-sm text-dim" onClick={() => openPage('program')}>Программа <Icon name="right" size={16} /></button>}>
      <div className="card p-4">
        <h3 className="text-xl font-bold tracking-tight">{title}</h3>
        {data.active && isToday ? (
          <button type="button" className="btn btn-main mt-4 h-14 w-full text-lg" onClick={resumeWorkout}><Icon name="play" size={20} /> Продолжить</button>
        ) : (
          date >= today && (
            <>
              <p className="mt-1 text-dim">
                {!trainingDay || done.length
                  ? `Дальше тренировка ${next}${upcoming && isToday ? `, ${formatDate(upcoming, { weekday: 'long', day: 'numeric', month: 'long' })}` : ''}.`
                  : `${count} ${plural(count, ['упражнение', 'упражнения', 'упражнений'])}, около 40 минут.`}
              </p>
              <button type="button" className="btn btn-quiet -ml-3 px-3 text-dim" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? 'Скрыть упражнения' : 'Показать упражнения'} <Icon name={open ? 'up' : 'down'} size={18} />
              </button>
              {open && <Plan blocks={blocks} />}
              {isToday && (
                <button type="button" className={`btn mt-2 w-full ${trainingDay && !done.length ? 'btn-main h-14 text-lg' : ''}`} onClick={() => startWorkout(next)}>
                  {trainingDay && !done.length ? 'Начать' : 'Тренироваться всё равно'}
                </button>
              )}
            </>
          )
        )}
        <div className="mt-4 border-t border-line pt-4"><WeekStrip date={date} today={today} /></div>
      </div>
      {isToday && !data.active && advised.map(({ b, e }) => b.kind === 'circuit' && <AdviceBanner key={e.id} ex={e} blockId={b.id} blockRest={b.restSec} showName />)}
    </Section>
  )
}

const Plan = ({ blocks }: { blocks: Block[] }) => (
  <div className="mb-3 space-y-3">
    {blocks.map((b) => (
      <div key={b.id}>
        <div className="text-sm text-dim">{b.name} · {b.kind === 'circuit' ? `${b.rounds} ${plural(b.rounds, ['круг', 'круга', 'кругов'])}` : `${b.minutes} мин`}</div>
        <ul className="mt-1 space-y-1">
          {b.kind === 'circuit'
            ? b.exercises.map((e) => {
                const v = currentVariant(e)
                return (
                  <li key={e.id} className="flex justify-between gap-3">
                    <span>{v.name}</span>
                    <span className="shrink-0 text-sm text-dim">{range(v.min, v.max)}{v.type === 'time' ? ' с' : ''} · {weightLabel(v.weight)}</span>
                  </li>
                )
              })
            : [...b.odd, ...b.even].map((t) => <li key={t.id}>{taskText(t)}</li>)}
        </ul>
      </div>
    ))}
  </div>
)

const ActivityList = ({ date }: { date: string }) => {
  const { data, update } = useStore()
  const kg = latestWeight(data.weights) ?? data.settings.startWeight
  const { workouts, activities } = dayActivity(data, date)
  if (!workouts.length && !activities.length) return null
  return (
    <ul className="mt-4 divide-y divide-line border-y border-line">
      {workouts.map((w) => (
        <li key={w.id} className="flex min-h-12 items-center gap-3">
          <Icon name="dumbbell" /><span className="flex-1">Тренировка {w.workoutId}</span>
          <span className="text-sm text-dim">{Math.round(w.durationSec / 60)} мин · {workoutKcal(w.durationSec, kg)} ккал</span>
        </li>
      ))}
      {activities.map((a) => (
        <li key={a.id} className="flex min-h-12 items-center gap-3">
          <Icon name="flame" /><span className="flex-1">{ACTIVITIES[a.kind].label}</span>
          <span className="text-sm text-dim">{a.minutes} мин · {activityKcal(a, kg)} ккал</span>
          <button type="button" className="btn btn-quiet -mr-3 px-2 text-dim" aria-label={`Удалить: ${ACTIVITIES[a.kind].label}`} onClick={() => update((d) => ({ ...d, activities: d.activities.filter((x) => x.id !== a.id) }))}><Icon name="trash" size={18} /></button>
        </li>
      ))}
    </ul>
  )
}

const WaterCard = ({ date }: { date: string }) => {
  const { data, update } = useStore()
  const ml = data.water[date] ?? 0
  return (
    <div className="card flex flex-col p-4">
      <span className="flex items-center gap-2 text-dim"><Icon name="drop" size={18} /> Вода</span>
      <span className="big mt-3 text-2xl">{num(ml / 1000, 2)} л</span>
      <button type="button" className="btn btn-on mt-2 px-2" onClick={() => update((d) => addWater(d, date, 250))}>+250 мл</button>
    </div>
  )
}

const WeekCard = ({ today }: { today: string }) => {
  const { data } = useStore()
  const w = weekSummary(data, today)
  const short = { day: 'numeric', month: 'short' } as const
  return (
    <Card title="Итог недели" aside={`${formatDate(w.from, short)} – ${formatDate(w.to, short)}`}>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <Stat label="тренировки" value={`${w.workouts}/${w.planned}`} />
        <Stat label="шагов в среднем" value={w.avgSteps === null ? '—' : num(w.avgSteps)} />
        <Stat label="вес за неделю" value={w.weightChange === null ? '—' : `${signed(w.weightChange)} кг`} />
        <Stat label={plural(w.records.length, ['рекорд', 'рекорда', 'рекордов'])} value={w.records.length} />
      </div>
      {w.records.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          {w.records.map((r) => <li key={r.key}>{recordText(r.family, r.name, r.type, r.value)}{recordDetail(r.family, r.name, r.type) && <span className="text-dim"> · {r.name}</span>}</li>)}
        </ul>
      )}
    </Card>
  )
}
