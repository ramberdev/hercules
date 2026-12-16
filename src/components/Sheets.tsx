import { useState, type ReactNode } from 'react'
import { addDays, formatDate } from '../lib/date'
import { ACTIVITIES, activityKcal, formatMinutes, lastEntry, MEASURE_IDS, MEASURES, sleepMinutes, sleepScore, sleepVerdict } from '../lib/health'
import { num } from '../lib/format'
import { useToday } from '../lib/hooks'
import { latestWeight } from '../lib/stats'
import type { SheetKind } from '../nav'
import { useStore } from '../store'
import type { ActivityKind, AppData, MeasureId } from '../types'
import { Field, Icon, Modal, NumberInput } from './ui'

const DatePicker = ({ date, onChange }: { date: string; onChange: (d: string) => void }) => {
  const today = useToday()
  return (
    <div className="grid grid-cols-[1fr_1fr_1.5fr] gap-2">
      {([[today, 'Сегодня'], [addDays(today, -1), 'Вчера']] as const).map(([d, t]) => (
        <button key={d} type="button" aria-pressed={d === date} className={`btn px-2 text-sm ${d === date ? 'btn-on' : ''}`} onClick={() => onChange(d)}>{t}</button>
      ))}
      <input type="date" aria-label="Дата" className="field rounded-full text-sm" value={date} max={today} onChange={(e) => e.target.value && e.target.value <= today && onChange(e.target.value)} />
    </div>
  )
}

const withKey = <T,>(dict: Record<string, T>, key: string, value: T | null): Record<string, T> => {
  const next = { ...dict }
  if (value === null) delete next[key]
  else next[key] = value
  return next
}

interface SheetProps {
  date: string
  onDate: (d: string) => void
  onClose: () => void
}

export function Sheet({ kind, date: initial, onClose }: { kind: SheetKind; date: string; onClose: () => void }) {
  const [date, setDate] = useState(initial)
  const props = { date, onDate: setDate, onClose }
  switch (kind) {
    case 'steps': return <StepsSheet key={date} {...props} />
    case 'sleep': return <SleepSheet key={date} {...props} />
    case 'water': return <WaterSheet {...props} />
    case 'activity': return <ActivitySheet {...props} />
    case 'measure': return <MeasureSheet key={date} {...props} />
  }
}

const Save = ({ children = 'Сохранить', ...p }: { children?: ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="btn btn-main h-14 w-full text-lg" {...p}>{children}</button>
)

function StepsSheet({ date, onDate, onClose }: SheetProps) {
  const { data, update, notify } = useStore()
  const [n, setN] = useState<number | null>(data.steps[date] ?? null)
  return (
    <Modal title="Шаги" onClose={onClose}>
      <div className="space-y-3">
        <DatePicker date={date} onChange={onDate} />
        <div className="card p-4">
          <NumberInput label="Количество шагов" value={n} onCommit={setN} max={200_000} placeholder="0" className="big w-full bg-transparent text-center text-5xl outline-none" />
          <p className="mt-2 text-center text-sm text-dim">минимум {num(data.settings.stepsMin)}, цель {num(data.settings.stepsGoal)}</p>
        </div>
        <Save disabled={n === null} onClick={() => { update((d) => ({ ...d, steps: withKey(d.steps, date, n || null) })); notify('Шаги сохранены'); onClose() }} />
      </div>
    </Modal>
  )
}

function SleepSheet({ date, onDate, onClose }: SheetProps) {
  const { data, update, notify } = useStore()
  const saved = data.sleep[date]
  const lastNight = saved ?? data.sleep[Object.keys(data.sleep).sort().at(-1) ?? '']
  const [bed, setBed] = useState(lastNight?.bed ?? '23:00')
  const [wake, setWake] = useState(lastNight?.wake ?? '07:00')
  const [wakeups, setWakeups] = useState(saved?.wakeups ?? 0)
  const night = { bed, wake, wakeups }
  const valid = !!bed && !!wake && sleepMinutes(night) > 0
  const score = valid ? sleepScore({ ...data.sleep, [date]: night }, date, data.settings.sleepGoalMin) : null
  return (
    <Modal title="Сон" onClose={onClose}>
      <div className="space-y-3">
        <p className="px-1 text-sm text-dim">Дата — день, когда проснулся.</p>
        <DatePicker date={date} onChange={onDate} />
        <div className="card space-y-3 p-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Лёг"><input type="time" aria-label="Лёг" className="field text-lg" value={bed} onChange={(e) => setBed(e.target.value)} /></Field>
            <Field label="Проснулся"><input type="time" aria-label="Проснулся" className="field text-lg" value={wake} onChange={(e) => setWake(e.target.value)} /></Field>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Просыпался ночью</span>
            <div className="flex items-center gap-3">
              <button type="button" className="btn btn-icon" aria-label="Меньше пробуждений" disabled={!wakeups} onClick={() => setWakeups(wakeups - 1)}><Icon name="minus" /></button>
              <span className="big w-5 text-center text-xl">{wakeups}</span>
              <button type="button" className="btn btn-icon" aria-label="Больше пробуждений" onClick={() => setWakeups(wakeups + 1)}><Icon name="plus" /></button>
            </div>
          </div>
        </div>
        {score && <p className="text-center"><span className="font-semibold">{formatMinutes(sleepMinutes(night))}</span> <span className="text-dim">· балл {score.total}, {sleepVerdict(score.total).toLowerCase()}</span></p>}
        <Save disabled={!valid} onClick={() => { update((d) => ({ ...d, sleep: { ...d.sleep, [date]: night } })); notify('Сон записан'); onClose() }} />
        {saved && <button type="button" className="btn btn-danger w-full" onClick={() => { update((d) => ({ ...d, sleep: withKey(d.sleep, date, null) })); onClose() }}>Удалить запись</button>}
      </div>
    </Modal>
  )
}

export const addWater = (d: AppData, date: string, ml: number): AppData => {
  const total = Math.max(0, (d.water[date] ?? 0) + ml)
  return { ...d, water: withKey(d.water, date, total || null) }
}

function WaterSheet({ date, onDate, onClose }: SheetProps) {
  const { data, update } = useStore()
  const ml = data.water[date] ?? 0
  return (
    <Modal title="Вода" onClose={onClose}>
      <div className="space-y-3">
        <DatePicker date={date} onChange={onDate} />
        <div className="card p-4 text-center">
          <div className="big text-5xl">{num(ml / 1000, 2)} <span className="text-2xl text-dim">л</span></div>
          <p className="mt-1 text-sm text-dim">цель {num(data.settings.waterGoalMl / 1000, 2)} л</p>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[-250, 250, 350, 500].map((n) => (
            <button key={n} type="button" className="btn px-1" disabled={n < 0 && !ml} onClick={() => update((d) => addWater(d, date, n))}>{n > 0 ? '+' : '−'}{Math.abs(n)}</button>
          ))}
        </div>
        <Save onClick={onClose}>Готово</Save>
      </div>
    </Modal>
  )
}

function ActivitySheet({ date, onDate, onClose }: SheetProps) {
  const { data, update, notify } = useStore()
  const [kind, setKind] = useState<ActivityKind>('walk')
  const [minutes, setMinutes] = useState(30)
  const kg = latestWeight(data.weights) ?? data.settings.startWeight
  return (
    <Modal title="Активность" onClose={onClose}>
      <div className="space-y-3">
        <DatePicker date={date} onChange={onDate} />
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Вид активности">
          {(Object.keys(ACTIVITIES) as ActivityKind[]).map((k) => (
            <button key={k} type="button" aria-pressed={k === kind} className={`btn px-2 ${k === kind ? 'btn-on' : ''}`} onClick={() => setKind(k)}>{ACTIVITIES[k].label}</button>
          ))}
        </div>
        <div className="card grid grid-cols-[3rem_1fr_3rem] items-center gap-2 p-4">
          <button type="button" className="btn btn-icon" aria-label="Меньше на 5 минут" onClick={() => setMinutes(Math.max(1, minutes - 5))}><Icon name="minus" /></button>
          <div className="text-center">
            <NumberInput label="Минуты" value={minutes} min={1} max={1440} onCommit={setMinutes} className="big w-full bg-transparent text-center text-4xl outline-none" />
            <span className="text-sm text-dim">минут · около {activityKcal({ kind, minutes }, kg)} ккал</span>
          </div>
          <button type="button" className="btn btn-icon" aria-label="Больше на 5 минут" onClick={() => setMinutes(minutes + 5)}><Icon name="plus" /></button>
        </div>
        <Save onClick={() => { update((d) => ({ ...d, activities: [...d.activities, { id: crypto.randomUUID(), date, kind, minutes }] })); notify('Активность добавлена'); onClose() }}>Добавить</Save>
      </div>
    </Modal>
  )
}

function MeasureSheet({ date, onDate, onClose }: SheetProps) {
  const { data, update, notify } = useStore()
  const [kg, setKg] = useState(data.weights[date] ?? latestWeight(data.weights) ?? data.settings.startWeight)
  // Вес за другой день не записывается молча: сохраняем его, только если за этот день он уже есть или его поменяли.
  const [kgTouched, setKgTouched] = useState(false)
  const [cm, setCm] = useState<Partial<Record<MeasureId, number>>>({})
  const set = (n: number) => { setKg(Math.min(500, Math.max(20, Math.round(n * 10) / 10))); setKgTouched(true) }
  const hasCm = Object.keys(cm).length > 0
  const save = () => {
    update((d) => {
      const measures = { ...d.measures }
      for (const id of MEASURE_IDS) if (cm[id]) measures[id] = { ...measures[id], [date]: cm[id] }
      return { ...d, measures, weights: kgTouched || !hasCm ? { ...d.weights, [date]: kg } : d.weights }
    })
    notify(kgTouched || !hasCm ? `Вес сохранён: ${num(kg)} кг` : 'Замеры сохранены')
    onClose()
  }
  return (
    <Modal title="Вес и замеры" onClose={onClose}>
      <div className="space-y-3">
        <DatePicker date={date} onChange={onDate} />
        <div className="card grid grid-cols-[3rem_1fr_3rem] items-center gap-2 p-4">
          <button type="button" className="btn btn-icon" aria-label="Меньше на 0,1 кг" onClick={() => set(kg - 0.1)}><Icon name="minus" /></button>
          <div className="text-center">
            <NumberInput label="Вес, кг" value={kg} min={20} max={500} decimals onCommit={set} className="big w-full bg-transparent text-center text-4xl outline-none" />
            <span className="text-sm text-dim">кг</span>
          </div>
          <button type="button" className="btn btn-icon" aria-label="Больше на 0,1 кг" onClick={() => set(kg + 0.1)}><Icon name="plus" /></button>
        </div>
        <div className="card p-4">
          <p className="mb-3 text-sm text-dim">Обхваты в сантиметрах. Заполни только те, что измерил. Серым показан последний замер за {formatDate(date)} или раньше.</p>
          <div className="grid grid-cols-2 gap-3">
            {MEASURE_IDS.map((id) => {
              const before = Object.fromEntries(Object.entries(data.measures[id]).filter(([d]) => d <= date))
              const prev = lastEntry(before)?.value
              return (
                <Field key={id} label={MEASURES[id]}>
                  <NumberInput label={`${MEASURES[id]}, см`} value={cm[id] ?? null} min={10} max={300} decimals placeholder={prev ? num(prev) : 'см'} onCommit={(n) => setCm((c) => ({ ...c, [id]: n }))} />
                </Field>
              )
            })}
          </div>
        </div>
        <Save onClick={save} />
      </div>
    </Modal>
  )
}
