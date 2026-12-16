import { useRef, useState } from 'react'
import { Card, Confirm, Field, Icon, NumberInput, PageHeader } from '../components/ui'
import { toKey } from '../lib/date'
import { signal } from '../lib/feedback'
import { plural } from '../lib/format'
import { defaultData, parseData, type PhotoFile } from '../lib/storage'
import { useStore } from '../store'
import type { AppData, Settings } from '../types'
import { listPhotos, replacePhotos } from '../lib/photos'
import { useNav } from '../nav'

const DAYS: [number, string, string][] = [
  [1, 'Пн', 'Понедельник'], [2, 'Вт', 'Вторник'], [3, 'Ср', 'Среда'], [4, 'Чт', 'Четверг'], [5, 'Пт', 'Пятница'], [6, 'Сб', 'Суббота'], [0, 'Вс', 'Воскресенье'],
]

const Toggle = ({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) => (
  <button type="button" role="switch" aria-checked={on} className="flex min-h-12 w-full items-center justify-between" onClick={() => onChange(!on)}>
    <span>{label}</span>
    <span className={`relative h-7 w-12 rounded-full border transition-colors ${on ? 'border-green bg-green' : 'border-[#8d8e82] bg-mist'}`}>
      <span className={`absolute top-1 size-[18px] rounded-full transition-all ${on ? 'left-[25px] bg-white' : 'left-1 bg-dim'}`} />
    </span>
  </button>
)

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const { openPage } = useNav()
  const { data, update, notify } = useStore()
  const [imported, setImported] = useState<{ data: AppData; photos: PhotoFile[] } | null>(null)
  const [resetStep, setResetStep] = useState(0)
  const file = useRef<HTMLInputElement>(null)
  const s = data.settings
  const set = (patch: Partial<Settings>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))

  const download = async () => {
    const photos = (await listPhotos().catch(() => [])).map(({ date, src }) => ({ date, src }))
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...data, photos })], { type: 'application/json' }))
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
    if (res.ok) setImported(res)
    else notify('Импорт не удался', 'error', res.error)
  }

  return (
    <>
      <PageHeader title="Настройки" onBack={onBack} />

      <Card title="Программа">
        <p className="mb-3 text-dim">Упражнения, веса, повторы, отдых и круги в тренировках A и B.</p>
        <button type="button" className="btn btn-on w-full" onClick={() => openPage('program')}>Изменить программу</button>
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
          <Field label="Сон, часов"><NumberInput label="Сон, часов" value={Math.round(s.sleepGoalMin / 6) / 10} min={1} max={16} decimals onCommit={(n) => set({ sleepGoalMin: Math.round(n * 60) })} /></Field>
          <Field label="Активность, минут"><NumberInput label="Активность, минут" value={s.activityGoalMin} min={1} max={600} onCommit={(n) => set({ activityGoalMin: n })} /></Field>
          <Field label="Вода, мл"><NumberInput label="Вода, мл" value={s.waterGoalMl} min={250} max={10_000} onCommit={(n) => set({ waterGoalMl: n })} /></Field>
        </div>
      </Card>

      <Card title="Сигналы">
        <Toggle label="Звук таймеров" on={s.sound} onChange={(sound) => { set({ sound }); if (sound) signal('go', { sound: true, vibration: false }) }} />
        <Toggle label="Вибрация" on={s.vibration} onChange={(vibration) => { set({ vibration }); if (vibration) signal('go', { sound: false, vibration: true }) }} />
        {!('vibrate' in navigator) && <p className="text-sm text-dim">Этот браузер не поддерживает вибрацию.</p>}
      </Card>

      <Card title="Данные">
        <p className="mb-3 text-dim">Всё, включая фото, хранится только в этом браузере. Чтобы перенести данные на другое устройство, сохрани файл и загрузи его там.</p>
        <div className="grid gap-2">
          <button type="button" className="btn btn-on" onClick={() => void download()}><Icon name="down" size={18} /> Экспорт в файл</button>
          <button type="button" className="btn" onClick={() => file.current?.click()}><Icon name="up" size={18} /> Импорт из файла</button>
          <input ref={file} type="file" accept="application/json,.json" aria-label="Файл для импорта" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="btn btn-danger" onClick={() => setResetStep(1)}>Сбросить все данные</button>
        </div>
      </Card>

      {imported && (
        <Confirm
          title="Заменить все данные?" danger yes="Заменить"
          text={`В файле ${imported.data.workouts.length} ${plural(imported.data.workouts.length, ['тренировка', 'тренировки', 'тренировок'])}, записей веса: ${Object.keys(imported.data.weights).length}, дней с шагами: ${Object.keys(imported.data.steps).length}, фото: ${imported.photos.length}. Текущие данные в этом браузере будут перезаписаны.`}
          onYes={() => {
            update(() => imported.data)
            replacePhotos(imported.photos).catch(() => notify('Фото не загрузились', 'error'))
            setImported(null)
            notify('Данные загружены')
          }}
          onClose={() => setImported(null)}
        />
      )}
      {resetStep === 1 && (
        <Confirm title="Сбросить все данные?" danger yes="Да, сбросить"
          text="Удалятся тренировки, вес, замеры, фото, сон, шаги, рекорды и правки программы. Сначала можно сделать экспорт."
          onYes={() => setResetStep(2)} onClose={() => setResetStep(0)} />
      )}
      {resetStep === 2 && (
        <Confirm title="Точно удалить?" danger yes="Удалить навсегда" text="Вернуть данные без файла экспорта будет нельзя."
          onYes={() => { update(defaultData); void replacePhotos([]).catch(() => {}); setResetStep(0); notify('Данные сброшены') }} onClose={() => setResetStep(0)} />
      )}
    </>
  )
}
