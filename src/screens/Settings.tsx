import { useRef, useState, useSyncExternalStore } from 'react'
import { Card, Confirm, Field, Icon, NumberInput, PageHeader, Segmented } from '../components/ui'
import { toKey } from '../lib/date'
import { canVibrate, signal } from '../lib/feedback'
import { num, plural } from '../lib/format'
import { PLATES } from '../lib/plates'
import { parseData, type PhotoFile } from '../lib/storage'
import { useStore } from '../store'
import type { AppData, Settings } from '../types'
import { listPhotos, replacePhotos } from '../lib/photos'
import type { CloudSync } from '../lib/cloud'
import { inTelegram, useHomeIcon } from '../lib/telegram'

const DAYS: [number, string, string][] = [
  [1, 'Пн', 'Понедельник'], [2, 'Вт', 'Вторник'], [3, 'Ср', 'Среда'], [4, 'Чт', 'Четверг'], [5, 'Пт', 'Пятница'], [6, 'Сб', 'Суббота'], [0, 'Вс', 'Воскресенье'],
]

const Toggle = ({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) => (
  <button type="button" role="switch" aria-checked={on} className="flex min-h-12 w-full items-center justify-between" onClick={() => onChange(!on)}>
    <span>{label}</span>
    <span className={`relative h-7 w-12 rounded-full border transition-colors ${on ? 'border-green bg-green' : 'border-edge-strong bg-mist'}`}>
      <span className={`absolute top-1 size-[18px] rounded-full transition-all ${on ? 'left-[25px] bg-on' : 'left-1 bg-dim'}`} />
    </span>
  </button>
)

const CloudNote = ({ cloud }: { cloud: CloudSync }) => {
  const { state, at, error, broken } = useSyncExternalStore(cloud.subscribe, cloud.getStatus)
  const time = at && new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  return (
    <div className="mb-4">
      <p className="flex items-center gap-2 font-semibold" role="status">
        <span className={`size-2.5 shrink-0 rounded-full ${state === 'error' ? 'bg-danger' : state === 'saved' ? 'bg-green' : 'bg-edge-strong'}`} />
        {state === 'error' ? 'Облако не обновлено' : state === 'saved' ? `Сохранено в облаке Telegram в ${time}` : 'Сохраняю в облако Telegram…'}
      </p>
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
      {state === 'error' && <button type="button" className="btn mt-2 w-full" onClick={() => void cloud.sync(broken)}>{broken ? 'Записать в облако заново с этого устройства' : 'Повторить'}</button>}
      <p className="mt-2 text-dim">Записи привязаны к твоему аккаунту Telegram и появятся на любом устройстве, где ты откроешь этого бота. Фото в облако не помещаются и остаются на этом устройстве.</p>
    </div>
  )
}

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const { data, update, wipe, notify, cloud } = useStore()
  const [imported, setImported] = useState<{ data: AppData; photos: PhotoFile[] } | null>(null)
  const [resetStep, setResetStep] = useState(0)
  const file = useRef<HTMLInputElement>(null)
  const addIcon = useHomeIcon(() => notify('Иконка на экране телефона'))
  const s = data.settings
  const set = (patch: Partial<Settings>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))

  const setGoal = (key: 'startWeight' | 'loseKg', n: number) => set({ [key]: n, unset: s.unset?.filter((k) => k !== key) })
  const goal = (key: 'startWeight' | 'loseKg') => (s.unset?.includes(key) ? null : s[key])

  const download = async () => {
    const photos = (await listPhotos().catch(() => [])).map(({ date, src }) => ({ date, src }))
    const text = JSON.stringify({ ...data, photos })
    const name = `hercules-${toKey(new Date())}.json`
    if (inTelegram) {
      await shareFile(text, name)
      return
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    notify('Файл с данными сохранён')
  }
  /** Окно Telegram не умеет скачивать файлы со страницы: отдаём через «Поделиться», а где его нет — текстом. */
  const shareFile = async (text: string, name: string) => {
    const f = new File([text], name, { type: 'application/json' })
    try {
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] })
      else {
        await navigator.clipboard.writeText(text)
        notify('Данные скопированы', 'info', 'Вставь их в заметку и сохрани как файл .json')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify('Экспорт не удался', 'error', 'Открой Hercules в Telegram на компьютере или попробуй ещё раз')
    }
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

      {addIcon && (
        <Card title="Иконка на экране телефона">
          <p className="mb-3 text-dim">Hercules будет открываться в Telegram одним нажатием, без поиска чата с ботом.</p>
          <button type="button" className="btn btn-on w-full" onClick={addIcon}><Icon name="plus" size={18} /> Добавить на экран</button>
        </Card>
      )}

      <Card title="Тема">
        <Segmented label="Тема" value={s.theme} options={[['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']]} onChange={(theme) => set({ theme })} />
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
          <Field label="Стартовый вес, кг"><NumberInput label="Стартовый вес, кг" value={goal('startWeight')} placeholder="не задан" min={20} max={500} decimals onCommit={(n) => setGoal('startWeight', n)} /></Field>
          <Field label="Сбросить, кг"><NumberInput label="Сбросить, кг" value={goal('loseKg')} placeholder="не задано" min={0.5} max={300} decimals onCommit={(n) => setGoal('loseKg', n)} /></Field>
          <Field label="Шаги, минимум"><NumberInput label="Шаги, минимум" value={s.stepsMin} min={500} max={100_000} onCommit={(n) => set({ stepsMin: n })} /></Field>
          <Field label="Шаги, цель"><NumberInput label="Шаги, цель" value={s.stepsGoal} min={500} max={100_000} onCommit={(n) => set({ stepsGoal: n })} /></Field>
          <Field label="Сон, часов"><NumberInput label="Сон, часов" value={Math.round(s.sleepGoalMin / 6) / 10} min={1} max={16} decimals onCommit={(n) => set({ sleepGoalMin: Math.round(n * 60) })} /></Field>
          <Field label="Активность, минут"><NumberInput label="Активность, минут" value={s.activityGoalMin} min={1} max={600} onCommit={(n) => set({ activityGoalMin: n })} /></Field>
          <Field label="Вода, мл"><NumberInput label="Вода, мл" value={s.waterGoalMl} min={250} max={10_000} onCommit={(n) => set({ waterGoalMl: n })} /></Field>
        </div>
      </Card>

      <Card title="Блины в зале">
        <p className="mb-3 text-dim">Калькулятор в упражнениях со штангой собирает вес только из отмеченных. Числа в килограммах.</p>
        <div className="grid grid-cols-4 gap-2">
          {PLATES.map((p) => {
            const on = s.plates.includes(p)
            return <button key={p} type="button" aria-pressed={on} className={`btn px-1 ${on ? 'btn-on' : ''}`} onClick={() => set({ plates: on ? s.plates.filter((x) => x !== p) : [...s.plates, p].sort((a, b) => b - a) })}>{num(p, 2)}</button>
          })}
        </div>
      </Card>

      <Card title="Сигналы">
        <Toggle label="Звук таймеров" on={s.sound} onChange={(sound) => { set({ sound }); if (sound) signal('go', { sound: true, vibration: false }) }} />
        <Toggle label="Вибрация" on={s.vibration} onChange={(vibration) => { set({ vibration }); if (vibration) signal('go', { sound: false, vibration: true }) }} />
        {!canVibrate() && <p className="text-sm text-dim">Этот браузер не поддерживает вибрацию.</p>}
      </Card>

      <Card title="Данные">
        {cloud ? <CloudNote cloud={cloud} /> : (
          <p className="mb-3 text-dim">{inTelegram ? 'Этот Telegram не даёт доступа к облаку, поэтому всё хранится только на этом устройстве. Обнови Telegram.' : 'Всё, включая фото, хранится только в этом браузере. Чтобы перенести данные на другое устройство, сохрани файл и загрузи его там.'}</p>
        )}
        <div className="grid gap-2">
          <button type="button" className="btn btn-on" onClick={() => void download()}><Icon name="down" size={18} /> Экспорт в файл</button>
          <button type="button" className="btn" onClick={() => file.current?.click()}><Icon name="up" size={18} /> Импорт из файла</button>
          <input ref={file} type="file" accept="application/json,.json" aria-label="Файл для импорта" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="btn btn-danger" onClick={() => setResetStep(1)}>Удалить все данные</button>
        </div>
      </Card>

      {imported && (
        <Confirm
          title="Заменить все данные?" danger yes="Заменить"
          text={`В файле ${imported.data.workouts.length} ${plural(imported.data.workouts.length, ['тренировка', 'тренировки', 'тренировок'])}, записей веса: ${Object.keys(imported.data.weights).length}, дней с шагами: ${Object.keys(imported.data.steps).length}, фото: ${imported.photos.length}. Текущие данные будут перезаписаны.`}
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
        <Confirm title="Удалить все данные?" danger yes="Да, удалить"
          text={`Удалятся тренировки, вес, замеры, фото, сон, шаги, рекорды, заметки, друзья в таблице, свои тренировки и упражнения. Настройки станут исходными.${cloud ? ' Очистятся облако Telegram и все устройства с этим аккаунтом.' : ''} Сначала можно сделать экспорт.`}
          onYes={() => setResetStep(2)} onClose={() => setResetStep(0)} />
      )}
      {resetStep === 2 && (
        <Confirm title="Точно удалить?" danger yes="Удалить навсегда" text="Вернуть данные без файла экспорта будет нельзя."
          onYes={() => {
            setResetStep(0)
            wipe().then(
              (done) => done ? notify('Всё удалено') : notify('На этом устройстве всё удалено', 'info', 'Облако очистится, когда появится связь'),
              () => notify('Записи удалены, а фото не удалились', 'error', 'Удали их на экране «Тело»'),
            )
          }} onClose={() => setResetStep(0)} />
      )}
    </>
  )
}
