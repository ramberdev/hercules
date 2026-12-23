import { useState } from 'react'
import { AdviceBanner } from '../components/AdviceBanner'
import { addWater } from '../components/Sheets'
import { Card, Gauge, Icon, Section, Stat } from '../components/ui'
import { addDays, formatDate, weekday, weekStart } from '../lib/date'
import { num, plural, signed } from '../lib/format'
import { ACTIVITIES, activityKcal, dayActivity, formatMinutes, sleepMinutes, sleepScore, workoutKcal } from '../lib/health'
import { useToday } from '../lib/hooks'
import { plansInOrder } from '../lib/plans'
import { activeStreak, latestWeight, stepsStreak, weekSummary } from '../lib/stats'
import { adviceFor, recordDetail, recordText } from '../lib/training'
import { useNav } from '../nav'
import { useStore } from '../store'
import { usePlanNote } from './Workouts'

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
      <header className="topbar flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tighter">Hercules</h1>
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

        <PlansCard date={date} today={today} />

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

export const WeekStrip = ({ date, today }: { date: string; today: string }) => {
  const { data } = useStore()
  const start = weekStart(date)
  return (
    <ol className="grid grid-cols-7">
      {['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((t, i) => {
        const d = addDays(start, i)
        const done = data.workouts.some((w) => w.date === d)
        const planned = data.settings.trainingDays.includes(weekday(d))
        return (
          <li key={d} className={`flex flex-col items-center gap-1.5 text-sm ${d === today ? 'font-bold' : 'text-dim'}`}>
            {t}
            <span className={`grid size-7 place-items-center rounded-full ${done ? 'bg-ink text-on' : d < today ? 'text-dim' : planned ? 'border-2 border-edge-strong' : 'border border-edge'} ${d === today && !done ? 'bg-mist' : ''}`}>
              {done ? <Icon name="dumbbell" size={17} /> : d < today && <Icon name="moon" size={17} />}
              <span className="sr-only">{done ? 'тренировка сделана' : planned ? 'тренировка по плану' : 'без тренировки'}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

const PlansCard = ({ date, today }: { date: string; today: string }) => {
  const { data } = useStore()
  const { startWorkout, resumeWorkout, openPage, goTo, createPlan } = useNav()
  const note = usePlanNote()
  const done = data.workouts.filter((w) => w.date === date)
  const trainingDay = data.settings.trainingDays.includes(weekday(date))
  const anyDay = !data.settings.trainingDays.length
  const isToday = date === today
  const plans = plansInOrder(data.plans, data.workouts)
  const first = plans[0]
  const advised = isToday && !data.active && first
    ? first.blocks.flatMap((b) => (b.kind === 'circuit' ? b.exercises.filter((e) => adviceFor(data.workouts, e, b.restSec)).map((e) => ({ b, e })) : []))
    : []
  const title = data.active && isToday
    ? `«${data.active.name}» на паузе`
    : done.length ? `Готово: ${done.map((w) => w.name).join(', ')}`
    : date < today ? (trainingDay || anyDay ? 'Тренировки не было' : 'День отдыха')
    : trainingDay ? 'По плану тренировка' : anyDay ? 'Можно потренироваться' : 'День отдыха'

  return (
    <Section title="Тренировка" aside={<button type="button" className="btn btn-quiet -my-2 px-3 text-sm text-dim" onClick={() => goTo('workouts')}>Все <Icon name="right" size={16} /></button>}>
      <div className="card p-4">
        <h3 className="text-xl font-bold tracking-tight">{title}</h3>
        {data.active && isToday && <button type="button" className="btn btn-main mt-4 h-14 w-full text-lg" onClick={resumeWorkout}><Icon name="play" size={20} /> Продолжить</button>}
        {date >= today && !(data.active && isToday) && plans.length > 0 && (
          <ul className="mt-2 divide-y divide-line">
            {plans.slice(0, 3).map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <button type="button" className="min-h-12 min-w-0 flex-1 text-left" onClick={() => openPage({ plan: p.id })}>
                  <span className="block leading-snug font-semibold">{p.name}</span>
                  <span className="block text-sm text-dim">{note(p)}</span>
                </button>
                {isToday && <button type="button" className="btn btn-icon btn-main" aria-label={`Начать: ${p.name}`} onClick={() => startWorkout(p.id)}><Icon name="play" size={18} /></button>}
              </li>
            ))}
          </ul>
        )}
        {isToday && !data.active && !plans.length && (
          <>
            <p className="mt-1 text-dim">Собери свою тренировку: название, упражнения из базы, подходы и вес.</p>
            <button type="button" className="btn btn-main mt-4 h-14 w-full text-lg" onClick={createPlan}><Icon name="plus" size={20} /> Создать тренировку</button>
          </>
        )}
        <div className="mt-4 border-t border-line pt-4"><WeekStrip date={date} today={today} /></div>
      </div>
      {advised.map(({ b, e }) => <AdviceBanner key={e.id} ex={e} blockId={b.id} blockRest={b.restSec} showName />)}
    </Section>
  )
}

const ActivityList = ({ date }: { date: string }) => {
  const { data, update } = useStore()
  const kg = latestWeight(data.weights) ?? data.settings.startWeight
  const { workouts, activities } = dayActivity(data, date)
  if (!workouts.length && !activities.length) return null
  return (
    <ul className="mt-4 divide-y divide-line border-y border-line">
      {workouts.map((w) => (
        <li key={w.id} className="flex min-h-12 items-center gap-3">
          <Icon name="dumbbell" /><span className="flex-1">{w.name}</span>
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
        <Stat label="тренировки" value={w.planned ? `${w.workouts}/${w.planned}` : String(w.workouts)} />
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
