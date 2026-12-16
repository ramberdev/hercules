import { useRef, useState } from 'react'
import { Card, Confirm, Field, Icon, NumberInput } from '../components/ui'
import { toKey } from '../lib/date'
import { signal } from '../lib/feedback'
import { plural } from '../lib/format'
import { defaultData, parseData, serialize } from '../lib/storage'
import { useStore } from '../store'
import type { AppData, Settings } from '../types'
import { ProgramEditor } from './ProgramEditor'

const DAYS: [number, string, string][] = [
  [1, 'Пн', 'Понедельник'], [2, 'Вт', 'Вторник'], [3, 'Ср', 'Среда'], [4, 'Чт', 'Четверг'], [5, 'Пт', 'Пятница'], [6, 'Сб', 'Суббота'], [0, 'Вс', 'Воскресенье'],
]

const Toggle = ({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) => (
  <button type="button" role="switch" aria-checked={on} className="flex min-h-12 w-full items-center justify-between" onClick={() => onChange(!on)}>
    <span>{label}</span>
    <span className={`relative h-7 w-12 rounded-full border transition-colors ${on ? 'border-cyan bg-cyan/25' : 'border-[#6a6a94] bg-line'}`}>
      <span className={`absolute top-1 size-[18px] rounded-full transition-all ${on ? 'left-[25px] bg-cyan shadow-[0_0_10px_#00f0ff]' : 'left-1 bg-dim'}`} />
    </span>
  </button>
)

export function SettingsScreen() {
  const { data, update, notify } = useStore()
  const [editing, setEditing] = useState(false)
  const [imported, setImported] = useState<AppData | null>(null)
  const [resetStep, setResetStep] = useState(0)
  const file = useRef<HTMLInputElement>(null)
  const s = data.settings
  const set = (patch: Partial<Settings>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))

  if (editing) return <ProgramEditor onBack={() => { setEditing(false); window.scrollTo(0, 0) }} />

  const download = () => {
    const url = URL.createObjectURL(new Blob([serialize(data)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `neon-gym-${toKey(new Date())}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    notify('Файл с данными сохранён')
  }
  const read = async (f: File | undefined) => {
    if (!f) return
    const res = parseData(await f.text())
    if (res.ok) setImported(res.data)
    else notify('Импорт не удался', 'error', res.error)
  }

  return (
    <>
      <h1 className="font-display text-3xl font-bold">Настройки</h1>

      <Card title="Программа">
        <p className="mb-3 text-dim">Упражнения, веса, повторы, отдых и круги в тренировках A и B.</p>
        <button type="button" className="btn btn-on w-full" onClick={() => { setEditing(true); window.scrollTo(0, 0) }}>Изменить программу</button>
      </Card>

      <Card title="Дни тренировок">
        <div className="grid grid-cols-7 gap-1.5">
          {DAYS.map(([n, short, full]) => {
            const on = s.trainingDays.includes(n)
            return (
              <button key={n} type="button" aria-pressed={on} aria-label={full} className={`btn min-w-0 px-0 text-sm ${on ? 'btn-on' : ''}`}
                onClick={() => set({ trainingDays: on ? s.trainingDays.filter((d) => d !== n) : [...s.trainingDays, n] })}>
                {short}
              </button>
            )
          })}
        </div>
      </Card>

      <Card title="Цели">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Стартовый вес, кг"><NumberInput label="Стартовый вес, кг" value={s.startWeight} min={20} max={500} decimals onCommit={(n) => set({ startWeight: n })} /></Field>
          <Field label="Сбросить, кг"><NumberInput label="Сбросить, кг" value={s.loseKg} min={0.5} max={300} decimals onCommit={(n) => set({ loseKg: n })} /></Field>
          <Field label="Шаги, минимум"><NumberInput label="Шаги, минимум" value={s.stepsMin} min={500} max={100_000} onCommit={(n) => set({ stepsMin: n })} /></Field>
          <Field label="Шаги, цель"><NumberInput label="Шаги, цель" value={s.stepsGoal} min={500} max={100_000} onCommit={(n) => set({ stepsGoal: n })} /></Field>
        </div>
      </Card>

      <Card title="Сигналы">
        <Toggle label="Звук таймеров" on={s.sound} onChange={(sound) => { set({ sound }); if (sound) signal('go', { sound: true, vibration: false }) }} />
        <Toggle label="Вибрация" on={s.vibration} onChange={(vibration) => { set({ vibration }); if (vibration) signal('go', { sound: false, vibration: true }) }} />
        {!('vibrate' in navigator) && <p className="text-sm text-dim">Этот браузер не поддерживает вибрацию.</p>}
      </Card>

      <Card title="Данные">
        <p className="mb-3 text-dim">Всё хранится только в этом браузере. Чтобы перенести данные на другое устройство, сохрани файл и загрузи его там.</p>
        <div className="grid gap-2">
          <button type="button" className="btn btn-on" onClick={download}><Icon name="down" size={18} /> Экспорт в файл</button>
          <button type="button" className="btn" onClick={() => file.current?.click()}><Icon name="up" size={18} /> Импорт из файла</button>
          <input ref={file} type="file" accept="application/json,.json" aria-label="Файл для импорта" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="btn btn-danger" onClick={() => setResetStep(1)}>Сбросить все данные</button>
        </div>
      </Card>

      {imported && (
        <Confirm
          title="Заменить все данные?" danger yes="Заменить"
          text={`В файле ${imported.workouts.length} ${plural(imported.workouts.length, ['тренировка', 'тренировки', 'тренировок'])}, записей веса: ${Object.keys(imported.weights).length}, дней с шагами: ${Object.keys(imported.steps).length}. Текущие данные в этом браузере будут перезаписаны.`}
          onYes={() => { update(() => imported); setImported(null); notify('Данные загружены') }}
          onClose={() => setImported(null)}
        />
      )}
      {resetStep === 1 && (
        <Confirm title="Сбросить все данные?" danger yes="Да, сбросить"
          text="Удалятся тренировки, вес, шаги, рекорды и правки программы. Сначала можно сделать экспорт."
          onYes={() => setResetStep(2)} onClose={() => setResetStep(0)} />
      )}
      {resetStep === 2 && (
        <Confirm title="Точно удалить?" danger yes="Удалить навсегда" text="Вернуть данные без файла экспорта будет нельзя."
          onYes={() => { update(defaultData); setResetStep(0); notify('Данные сброшены') }} onClose={() => setResetStep(0)} />
      )}
    </>
  )
}
