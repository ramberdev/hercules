import { useState } from 'react'
import { Bars, type BarItem } from '../components/Charts'
import { ExerciseSheet } from '../components/Exercises'
import { Figure } from '../components/Figure'
import { FriendsCard } from '../components/Friends'
import { Bar, Card, Icon, Modal, Ring, Rings, Segmented, Stat, type IconName } from '../components/ui'
import { addDays, formatDate } from '../lib/date'
import { num, plural, unit, weightLabel } from '../lib/format'
import { formatMinutes, insights, periodStats, sleepBank, sleepScore, sleepVerdict, type Insight } from '../lib/health'
import { useToday } from '../lib/hooks'
import { activeStreak, heatmap, type HeatCell } from '../lib/stats'
import { MUSCLE_IDS, MUSCLE_LABEL, type ExerciseRef } from '../lib/library'
import { personalRecords } from '../lib/training'
import { useNav } from '../nav'
import { useStore } from '../store'

const CLAY = 'var(--color-clay)'
const TEAL = 'var(--color-teal)'
const BROWN = 'var(--color-brown)'
type Range = '7' | '30' | '90'
const short = { day: 'numeric', month: 'short' } as const

export function StatsScreen() {
  const { data } = useStore()
  const today = useToday()
  const [range, setRange] = useState<Range>('7')
  const days = Number(range)
  const p = periodStats(data, today, days)
  const s = data.settings
  const { openPage } = useNav()
  const [reading, setReading] = useState(false)
  const rings = [
    { color: CLAY, icon: 'steps' as const, label: 'Шаги', value: p.avgSteps === null ? '0' : num(p.avgSteps, 0), note: 'шагов в день', ratio: (p.avgSteps ?? 0) / s.stepsGoal },
    { color: TEAL, icon: 'flame' as const, label: 'Активность', value: String(p.sessions), note: p.planned ? `из ${p.planned} занятий` : 'занятий', ratio: p.sessions / (p.planned || 1) },
    { color: BROWN, icon: 'moon' as const, label: 'Сон', value: p.avgSleep === null ? '—' : formatMinutes(p.avgSleep), note: 'в среднем', ratio: (p.avgSleep ?? 0) / s.sleepGoalMin },
  ]
  const list = insights(data, today, days)
  const span = `${formatDate(p.from, days > 7 ? short : undefined)} — ${formatDate(p.to, days > 7 ? short : undefined)}`

  return (
    <>
      <header className="topbar">
        <div className="flex items-center justify-between gap-3">
          <h1 className="h1 px-1">Статистика</h1>
          <div className="float flex rounded-full p-1">
            <ShareButton text={[`Hercules, ${span}`, ...rings.map((r) => `${r.label}: ${r.value} ${r.note}`), `Тренировок: ${p.workouts.length}, тоннаж ${num(p.tonnage, 0)} кг`].join('\n')} />
            <button type="button" className="grid size-12 place-items-center" onClick={() => openPage('settings')} aria-label="Настройки"><Icon name="menu" /></button>
          </div>
        </div>
        <p className="float mx-auto mt-2 w-fit rounded-full px-4 py-1.5 text-sm font-medium">{span} · {formatDate(today, { weekday: 'long' })}</p>
      </header>
      <Segmented label="Период" value={range} options={[['7', '7 дней'], ['30', '30 дней'], ['90', '90 дней']]} onChange={setRange} />

      <Card title="Кольца прогресса">
        <div className="grid grid-cols-[1.25fr_1fr] items-center gap-5">
          <Rings rings={rings} label={rings.map((r) => `${r.label}: ${r.value} ${r.note}`).join('; ')} />
          <ul className="space-y-3">
            {rings.map((r) => (
              <li key={r.label}>
                <span className="flex items-center gap-2 font-medium"><span className="size-2.5 shrink-0 rounded-full" style={{ background: r.color }} />{r.label}</span>
                <span className="big text-xl">{r.value}</span> <span className="inline-block text-xs font-medium whitespace-nowrap text-dim">{r.note}</span>
              </li>
            ))}
          </ul>
        </div>
        <button type="button" className="mt-4 -mb-3 flex min-h-14 w-full items-center justify-between gap-3 border-t border-line text-left" onClick={() => setReading(true)}>
          <span className="font-medium">{REVIEW[range]} <span className="font-normal text-dim">• {list.length} {plural(list.length, ['вывод', 'вывода', 'выводов'])}</span></span>
          <span className="flex items-center gap-2 font-medium">Читать <Icon name="right" size={18} /></span>
        </button>
      </Card>

      <StepsCard key={range} avg={p.avgSteps} items={group(p.dates, data.steps)} from={p.from} />

      <Card title="Тренировки">
        <div className="grid grid-cols-3 gap-3">
          <Stat label="тренировок" value={p.workouts.length} />
          <Stat label="тоннаж, кг" value={num(p.tonnage, 0)} />
          <Stat label="активных минут" value={num(p.minutes)} />
        </div>
        <Muscles sets={p.muscles} />
      </Card>
      <FriendsCard />
      <SleepCard today={today} />
      <HeatCard today={today} />
      <RecordsCard />
      {reading && <Modal title={REVIEW[range]} onClose={() => setReading(false)}><InsightsCard list={list} /></Modal>}
    </>
  )
}

const REVIEW: Record<Range, string> = { 7: 'Разбор недели', 30: 'Разбор месяца', 90: 'Разбор 90 дней' }

const ShareButton = ({ text }: { text: string }) => {
  const { notify } = useStore()
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        notify('Итоги скопированы')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify('Не получилось поделиться', 'error')
    }
  }
  return <button type="button" className="grid size-12 place-items-center" onClick={() => void share()} aria-label="Поделиться"><Icon name="share" /></button>
}

/** Совет по шагам: примерно сто шагов в минуту обычной ходьбы. */
const stepsTip = (avg: number | null, min: number, goal: number): [string, string] => {
  if (avg === null) return ['Пока нет записей', 'Внеси шаги за сегодня, и здесь появится среднее за период.']
  const walk = (n: number) => `${num(n, 0)} ${plural(Math.round(n), ['шаг', 'шага', 'шагов'])} в день, это около ${Math.max(1, Math.round(n / 100))} мин ходьбы`
  if (avg < min) return ['Чуть больше ходьбы', `До минимума не хватает ${walk(min - avg)}.`]
  if (avg < goal) return ['Минимум есть', `До цели осталось ${walk(goal - avg)}.`]
  return ['Цель взята', 'Среднее за период не ниже цели. Держи темп.']
}

const TIP_KEY = 'hercules-steps-tip'

const StepsCard = ({ avg, items, from }: { avg: number | null; items: BarItem[]; from: string }) => {
  const { data } = useStore()
  const { openSheet } = useNav()
  const { stepsMin, stepsGoal } = data.settings
  const [title, text] = stepsTip(avg, stepsMin, stepsGoal)
  // Прочитанный совет не возвращается, пока не начнётся новый период или не изменится сам вывод.
  const tip = `${items.length}|${from}|${title}`
  const [read, setRead] = useState(() => localStorage.getItem(TIP_KEY))
  return (
    <Card title="Шаги" aside={<button type="button" className="-my-3 flex min-h-12 items-center gap-2 text-base font-medium text-ink" onClick={() => openSheet('steps')}>Записать <Icon name="right" size={18} /></button>}>
      <p className="mb-4"><span className="big text-3xl">{avg === null ? '0' : num(avg, 0)}</span> <span className="text-sm font-medium text-dim">/ {num(stepsGoal)} шагов в день</span></p>
      <Bars items={items} color={CLAY} format={(n) => num(n, 0)} />
      {read !== tip && (
        <div className="mt-4 rounded-3xl bg-note px-5 pt-4 text-center text-note-ink">
          <p className="font-semibold">{title}</p>
          <p className="mt-1">{text}</p>
          <button type="button" className="min-h-12 px-6 text-sm font-semibold" onClick={() => { localStorage.setItem(TIP_KEY, tip); setRead(tip) }}>Понятно</button>
        </div>
      )}
    </Card>
  )
}

/** Неделя и месяц по дням, 90 дней — средние по неделям, иначе столбцы слишком тонкие. */
const group = (dates: string[], values: Record<string, number>): BarItem[] => {
  if (dates.length <= 31)
    return dates.map((d, i) => ({
      key: d,
      label: formatDate(d, { weekday: 'short', day: 'numeric', month: 'long' }),
      tick: dates.length <= 7 ? formatDate(d, { weekday: 'short' }) : i % 7 === 1 ? formatDate(d, { day: 'numeric' }) : '',
      value: values[d] ?? 0,
    }))
  const out: BarItem[] = []
  for (let end = dates.length; end > 0; end -= 7) {
    const part = dates.slice(Math.max(0, end - 7), end)
    const known = part.map((d) => values[d] ?? 0).filter((n) => n > 0)
    out.unshift({
      key: part[0],
      label: `${formatDate(part[0], short)} – ${formatDate(part.at(-1)!, short)}, в среднем`,
      tick: '',
      value: known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0,
    })
  }
  return out.map((b, i) => ({ ...b, tick: i % 4 === 0 ? formatDate(b.key, short).replace('.', '') : '' }))
}

const TONE: Record<Insight['tone'], [IconName, string]> = {
  good: ['check', 'bg-leaf text-green'], warn: ['flame', 'bg-blush text-rust'], info: ['stats', 'bg-mist text-ink'],
}

const InsightsCard = ({ list }: { list: Insight[] }) => (
  <Card>
    {list.length === 0 ? (
      <p className="text-dim">Появятся, когда накопятся шаги, тренировки или сон за этот период.</p>
    ) : (
      <ul className="space-y-4">
        {list.map((i) => (
          <li key={i.title} className="flex gap-3">
            <span className={`grid size-9 shrink-0 place-items-center rounded-full ${TONE[i.tone][1]}`}><Icon name={TONE[i.tone][0]} size={19} /></span>
            <div><div className="font-semibold">{i.title}</div><p className="text-sm text-dim">{i.text}</p></div>
          </li>
        ))}
      </ul>
    )}
  </Card>
)

const Muscles = ({ sets }: { sets: ReturnType<typeof periodStats>['muscles'] }) => {
  const top = Math.max(1, ...Object.values(sets))
  const list = [...MUSCLE_IDS].sort((a, b) => sets[b] - sets[a])
  return (
    <div className="mt-5 border-t border-line pt-4">
      <h3 className="mb-3 text-sm text-dim">Рабочие подходы по мышцам, без EMOM</h3>
      <ul className="space-y-3">
        {list.map((m) => (
          <li key={m} className="grid grid-cols-[2.5rem_1fr_2rem] items-center gap-3">
            <Figure muscle={m} view="6 0 108 200" className="h-14" />
            <div><div className="mb-1 text-sm">{MUSCLE_LABEL[m]}</div><Bar ratio={(sets[m] / top) * 0.999} label={`${MUSCLE_LABEL[m]}: ${sets[m]}`} color={CLAY} /></div>
            <span className="big text-right">{sets[m]}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

const SleepCard = ({ today }: { today: string }) => {
  const { data } = useStore()
  const { openSheet } = useNav()
  const date = Object.keys(data.sleep).filter((d) => d <= today).sort().at(-1)
  const score = date ? sleepScore(data.sleep, date, data.settings.sleepGoalMin) : null
  const bank = sleepBank(data.sleep, today, data.settings.sleepGoalMin)
  return (
    <Card title="Сон" aside={date && formatDate(date)}>
      {score ? (
        <>
          <div className="flex items-center gap-4">
            <Ring ratio={score.total / 100} size={84} width={9} color={BROWN}><span className="big text-xl">{score.total}</span></Ring>
            <div><div className="h1">{sleepVerdict(score.total)}</div><p className="text-sm text-dim">{score.total} из 100</p></div>
          </div>
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {score.parts.map((p) => (
              <li key={p.label} className="flex items-center justify-between py-2.5">
                <div><div className="font-medium">{p.label}</div><div className="text-sm text-dim">{p.detail}</div></div>
                <span className="text-sm text-dim">{Math.round(p.score * 100)} %</span>
              </li>
            ))}
          </ul>
          {bank !== null && (
            <p className="border-t border-line pt-3 text-sm text-dim">За 7 дней {Math.abs(bank) < 30 ? 'сна ровно столько, сколько нужно' : <><span className="font-semibold text-ink">{formatMinutes(bank)}</span> {bank < 0 ? 'недосыпа' : 'сверх цели'}</>}.</p>
          )}
        </>
      ) : (
        <p className="text-dim">Запиши первую ночь, и здесь появится балл сна.</p>
      )}
      <button type="button" className="btn mt-3 w-full" onClick={() => openSheet('sleep')}>Записать сон</button>
    </Card>
  )
}

const HEAT = ['var(--color-mist)', 'var(--color-heat)', 'var(--color-green)']
const heatText = (c: HeatCell) =>
  `${formatDate(c.date)}: ${[c.workouts ? 'тренировка' : '', c.steps ? `${num(c.steps)} шагов` : ''].filter(Boolean).join(', ') || 'нет активности'}`

const HeatCard = ({ today }: { today: string }) => {
  const { data } = useStore()
  const [picked, setPicked] = useState<string | null>(null)
  const weeks = heatmap(data.workouts, data.steps, data.settings.stepsMin, today)
  const days = activeStreak(data.workouts, data.steps, data.settings.stepsMin, today)
  const cells = weeks.flat()
  const cell = cells.find((c) => c.date === (picked ?? today))
  const monthOf = (i: number) => (weeks[i] ? formatDate(weeks[i][0].date, { month: 'short' }).replace('.', '') : '')
  // Подпись над первой неделей месяца. Если первый месяц занимает одну колонку, его подпись не влезет.
  const month = (i: number) => (i === 0 ? (monthOf(0) === monthOf(2) ? monthOf(0) : '') : monthOf(i) !== monthOf(i - 1) ? monthOf(i) : '')
  return (
    <Card title="Активные дни" aside={`${days} ${plural(days, ['день', 'дня', 'дней'])} подряд`}>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `1.4rem repeat(${weeks.length}, minmax(0, 1fr))` }} role="img" aria-label={`За 16 недель: дней с тренировкой ${cells.filter((c) => c.level === 2).length}, дней с нормой шагов ${cells.filter((c) => c.level === 1).length}`}>
        <span />
        {weeks.map((_, i) => <span key={i} className="h-4 text-[11px] whitespace-nowrap text-dim">{month(i)}</span>)}
        {['Пн', '', 'Ср', '', 'Пт', '', 'Вс'].flatMap((label, d) => [
          <span key={`l${d}`} className="self-center text-[11px] leading-none text-dim">{label}</span>,
          ...weeks.map((w) => {
            const c = w[d]
            return (
              <span
                key={c.date} title={c.future ? undefined : heatText(c)} onClick={() => !c.future && setPicked(c.date)}
                className={`aspect-square rounded-[5px] ${c.future ? 'invisible' : 'cursor-pointer'} ${c.date === cell?.date ? 'outline-2 outline-ink' : ''}`}
                style={{ background: HEAT[c.level] }}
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

const RecordsCard = () => {
  const { data } = useStore()
  const today = useToday()
  const [open, setOpen] = useState<ExerciseRef | null>(null)
  const records = personalRecords(data.workouts)
  return (
    <Card title="Личные рекорды">
      {records.length === 0 ? (
        <p className="text-dim">Рекорды появятся после первой тренировки.</p>
      ) : (
        <ul className="divide-y divide-line">
          {records.map((r) => (
            <li key={r.key}><button type="button" className="flex w-full items-center justify-between gap-3 py-2.5 text-left" onClick={() => setOpen({ id: r.key.split('|')[1], name: r.name, type: r.type, muscle: 'core' })}>
              <div className="min-w-0">
                <div className="font-medium">{r.name}</div>
                <div className="text-sm text-dim">{weightLabel(r.weight)} · {formatDate(r.date)}{r.date > addDays(today, -7) && <span className="font-semibold text-green"> · новый</span>}</div>
              </div>
              <div className="shrink-0 text-right"><span className="big text-2xl">{r.value}</span><div className="text-sm text-dim">{unit(r.type)}</div></div>
            </button></li>
          ))}
        </ul>
      )}
      {open && <ExerciseSheet exercise={open} onClose={() => setOpen(null)} />}
    </Card>
  )
}
