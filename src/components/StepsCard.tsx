import { useState } from 'react'
import { addDays } from '../lib/date'
import { num, plural } from '../lib/format'
import { useToday } from '../lib/hooks'
import { stepsStreak } from '../lib/stats'
import { useStore } from '../store'
import { Bar, Card, NumberInput } from './ui'

export const StepsCard = ({ hot }: { hot?: boolean }) => {
  const { data, update, notify } = useStore()
  const today = useToday()
  const [date, setDate] = useState<string | null>(null)
  const [draft, setDraft] = useState<number | null>(null)
  const day = date ?? today
  const saved = data.steps[day] ?? 0
  const { stepsMin, stepsGoal } = data.settings
  const days = stepsStreak(data.steps, stepsMin, today)

  const save = () => {
    if (draft === null) return
    update((d) => {
      const steps = { ...d.steps, [day]: draft }
      if (draft === 0) delete steps[day]
      return { ...d, steps }
    })
    setDraft(null)
    notify(draft >= stepsGoal ? 'Цель по шагам выполнена' : 'Шаги сохранены')
  }

  return (
    <Card title="Шаги" hot={hot} aside={days > 0 ? `${days} ${plural(days, ['день', 'дня', 'дней'])} подряд ≥ ${num(stepsMin)}` : `минимум ${num(stepsMin)}`}>
      <div className="mb-2 flex items-baseline gap-2">
        <span className={`font-display text-3xl font-bold ${saved >= stepsGoal ? 'glow-acid' : 'glow-cyan'}`}>{num(saved)}</span>
        <span className="text-dim">из {num(stepsGoal)}</span>
      </div>
      <Bar ratio={saved / stepsGoal} mark={stepsMin / stepsGoal} done={saved >= stepsGoal} label="Шаги за день" />
      <p className="mt-2 text-sm text-dim">
        {saved >= stepsGoal ? 'Цель выполнена.' : saved >= stepsMin ? `Минимум есть. До цели ${num(stepsGoal - saved)}.` : `До минимума ${num(stepsMin - saved)}.`}
      </p>
      <form className="mt-3 grid grid-cols-[1fr_auto] gap-2" onSubmit={(e) => { e.preventDefault(); save() }}>
        <NumberInput label="Количество шагов" value={draft} onCommit={setDraft} max={200_000} placeholder="Сколько прошёл" />
        <button type="submit" className="btn btn-on" disabled={draft === null}>Сохранить</button>
        <div className="col-span-2 grid grid-cols-[1fr_1fr_1.55fr] gap-2">
          <button type="button" aria-pressed={day === today} className={`btn px-2 text-sm ${day === today ? 'btn-on' : ''}`} onClick={() => setDate(null)}>Сегодня</button>
          <button type="button" aria-pressed={day === addDays(today, -1)} className={`btn px-2 text-sm ${day === addDays(today, -1) ? 'btn-on' : ''}`} onClick={() => setDate(addDays(today, -1))}>Вчера</button>
          <input type="date" aria-label="Дата шагов" className="field px-2 text-sm" value={day} max={today} onChange={(e) => e.target.value && e.target.value <= today && setDate(e.target.value)} />
        </div>
      </form>
    </Card>
  )
}
