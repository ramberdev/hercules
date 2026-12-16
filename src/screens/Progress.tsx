import { lazy, Suspense, useState } from 'react'
import { StepsCard } from '../components/StepsCard'
import { Bar, Card, Icon, NumberInput } from '../components/ui'
import { formatDate } from '../lib/date'
import { num, plural, signed, unit, weightLabel } from '../lib/format'
import { useToday } from '../lib/hooks'
import { activeStreak, heatmap, latestWeight, weightPace, weightProgress, weightSeries, type HeatCell } from '../lib/stats'
import { personalRecords } from '../lib/training'
import { useStore } from '../store'

const WeightChart = lazy(() => import('../components/WeightChart'))

export const ProgressScreen = () => (
  <>
    <h1 className="font-display text-3xl font-bold">Прогресс</h1>
    <WeightCard />
    <StepsCard />
    <HeatCard />
    <RecordsCard />
  </>
)

function WeightCard() {
  const { data, update, notify } = useStore()
  const today = useToday()
  const [draft, setDraft] = useState<number | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const day = date ?? today
  const value = draft ?? data.weights[day] ?? latestWeight(data.weights) ?? data.settings.startWeight
  const points = weightSeries(data.weights)
  const pace = weightPace(data.weights, today)
  const { lost, goal, ratio, current } = weightProgress(data.weights, data.settings)
  const list = [...points].reverse()

  const set = (n: number) => setDraft(Math.min(500, Math.max(20, Math.round(n * 10) / 10)))
  const save = () => {
    update((d) => ({ ...d, weights: { ...d.weights, [day]: value } }))
    setDraft(null)
    setDate(null)
    notify(`Вес сохранён: ${num(value)} кг`)
  }
  const remove = (d: string) =>
    update((x) => {
      const weights = { ...x.weights }
      delete weights[d]
      return { ...x, weights }
    })

  return (
    <Card title="Вес" aside={`цель ${num(goal)} кг`}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="font-display text-2xl font-bold">
          <span className={lost > 0 ? 'glow-acid' : ''}>{signed(-lost)} кг</span> <span className="text-base font-medium text-dim">из {num(data.settings.loseKg)}</span>
        </span>
        <span className="text-dim">сейчас {num(current)} кг</span>
      </div>
      <Bar ratio={ratio} done={ratio >= 1} label="Прогресс к цели по весу" />
      <p className="mt-2 text-sm text-dim">
        {pace === null ? 'Темп появится после недели взвешиваний.' : <>Темп за 3 недели: <span className="font-semibold text-ink">{signed(pace, 2)} кг/нед</span></>}
      </p>

      <div className="mt-4 grid grid-cols-[3.5rem_1fr_3.5rem] items-center gap-2">
        <button type="button" className="btn h-14 px-0" onClick={() => set(value - 0.1)} aria-label="Меньше на 0,1 кг"><Icon name="minus" /></button>
        <NumberInput label="Вес, кг" value={value} onCommit={set} min={20} max={500} decimals className="field font-display h-14 text-center text-2xl font-bold" />
        <button type="button" className="btn h-14 px-0" onClick={() => set(value + 0.1)} aria-label="Больше на 0,1 кг"><Icon name="plus" /></button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <input type="date" aria-label="Дата взвешивания" className="field" value={day} max={today} onChange={(e) => { if (e.target.value && e.target.value <= today) { setDate(e.target.value); setDraft(null) } }} />
        <button type="button" className="btn btn-main" onClick={save}>Сохранить</button>
      </div>

      <div className="mt-5">
        {points.length ? (
          <Suspense fallback={<div className="h-60" />}><WeightChart points={points} goal={goal} /></Suspense>
        ) : (
          <p className="rounded-xl border border-dashed border-line p-6 text-center text-dim">График появится после первого взвешивания.</p>
        )}
      </div>
      {list.length > 0 && (
        <div className="mt-4 border-t border-line">
          <ul className="divide-y divide-line">
            {(all ? list : list.slice(0, 3)).map((p) => (
              <li key={p.date} className="flex items-center justify-between">
                <span className="text-dim">{formatDate(p.date)}</span>
                <span className="flex items-center gap-1 font-semibold">
                  {num(p.kg)} кг
                  <button type="button" className="btn border-transparent bg-transparent px-2 text-dim" onClick={() => remove(p.date)} aria-label={`Удалить вес за ${formatDate(p.date)}`}><Icon name="trash" size={18} /></button>
                </span>
              </li>
            ))}
          </ul>
          {list.length > 3 && <button type="button" className="btn w-full" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Все записи: ${list.length}`}</button>}
        </div>
      )}
    </Card>
  )
}

const HEAT = ['rgb(255 255 255 / .06)', 'rgb(0 240 255 / .38)', '#00f0ff']
const heatText = (c: HeatCell) =>
  `${formatDate(c.date)}: ${[c.workouts ? 'тренировка' : '', c.steps ? `${num(c.steps)} шагов` : ''].filter(Boolean).join(', ') || 'нет активности'}`

function HeatCard() {
  const { data } = useStore()
  const today = useToday()
  const [picked, setPicked] = useState<string | null>(null)
  const weeks = heatmap(data.workouts, data.steps, data.settings.stepsMin, today)
  const days = activeStreak(data.workouts, data.steps, data.settings.stepsMin, today)
  const cells = weeks.flat()
  const cell = cells.find((c) => c.date === (picked ?? today))
  const monthOf = (i: number) => (weeks[i] ? formatDate(weeks[i][0].date, { month: 'short' }).replace('.', '') : '')
  // Подпись над первой неделей месяца. Если первый месяц занимает одну колонку, его подпись не влезет.
  const month = (i: number) =>
    i === 0 ? (monthOf(0) === monthOf(2) ? monthOf(0) : '') : monthOf(i) !== monthOf(i - 1) ? monthOf(i) : ''
  const trained = cells.filter((c) => c.level === 2).length
  const walked = cells.filter((c) => c.level === 1).length

  return (
    <Card title="Активность" aside={`${days} ${plural(days, ['день', 'дня', 'дней'])} подряд`}>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `1.4rem repeat(${weeks.length}, minmax(0, 1fr))` }} role="img" aria-label={`За 16 недель: дней с тренировкой ${trained}, дней с нормой шагов ${walked}`}>
        <span />
        {weeks.map((_, i) => <span key={i} className="h-4 text-[11px] whitespace-nowrap text-dim">{month(i)}</span>)}
        {['Пн', '', 'Ср', '', 'Пт', '', 'Вс'].flatMap((label, d) => [
          <span key={`l${d}`} className="self-center text-[11px] leading-none text-dim">{label}</span>,
          ...weeks.map((w) => {
            const c = w[d]
            return (
              <span
                key={c.date} title={c.future ? undefined : heatText(c)} onClick={() => !c.future && setPicked(c.date)}
                className={`aspect-square rounded-[4px] ${c.future ? 'invisible' : 'cursor-pointer'} ${c.date === cell?.date ? 'outline-2 outline-ink' : ''}`}
                style={{ background: HEAT[c.level], boxShadow: c.level === 2 ? '0 0 7px rgb(0 240 255 / .55)' : undefined }}
              />
            )
          }),
        ])}
      </div>
      {cell && <p className="mt-3 text-sm" aria-live="polite">{heatText(cell)}</p>}
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-dim">
        {['ничего', `шаги ≥ ${num(data.settings.stepsMin)}`, 'тренировка'].map((t, i) => (
          <span key={t} className="inline-flex items-center gap-1.5"><span className="size-3 rounded-[3px]" style={{ background: HEAT[i] }} />{t}</span>
        ))}
      </div>
    </Card>
  )
}

function RecordsCard() {
  const { data } = useStore()
  const records = personalRecords(data.workouts)
  return (
    <Card title="Личные рекорды">
      {records.length === 0 ? (
        <p className="text-dim">Рекорды появятся после первой тренировки.</p>
      ) : (
        <ul className="divide-y divide-line">
          {records.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div>{r.name}</div>
                <div className="text-sm text-dim">{weightLabel(r.weight)} · {formatDate(r.date)}</div>
              </div>
              <div className="shrink-0 text-right">
                <span className="font-display glow-acid text-2xl font-bold">{r.value}</span>
                <div className="text-sm text-dim">{unit(r.type)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
