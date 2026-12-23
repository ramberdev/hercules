import { lazy, Suspense, useRef, useState } from 'react'
import { MiniArea } from '../components/Charts'
import { Figure } from '../components/Figure'
import { Bar, Card, Confirm, Icon, Modal, Section, TopBar } from '../components/ui'
import { dayNumber, formatDate } from '../lib/date'
import { num, plural, signed } from '../lib/format'
import { lastEntry, MEASURE_IDS, MEASURES } from '../lib/health'
import { useToday } from '../lib/hooks'
import { addPhoto, removePhoto, shrinkImage, usePhotos, type Photo } from '../lib/photos'
import { hasWeightGoal, weightPace, weightProgress, weightSeries } from '../lib/stats'
import { useNav } from '../nav'
import { useStore } from '../store'
import type { MeasureId } from '../types'

const TrendChart = lazy(() => import('../components/TrendChart'))

const ago = (date: string, today: string) => {
  const n = dayNumber(today) - dayNumber(date)
  return n <= 0 ? 'сегодня' : n === 1 ? 'вчера' : `${n} ${plural(n, ['день', 'дня', 'дней'])} назад`
}

export function BodyScreen() {
  const { data } = useStore()
  const { openSheet, openPage } = useNav()
  const today = useToday()
  const [detail, setDetail] = useState<'weight' | MeasureId | null>(null)
  const weight = lastEntry(data.weights)
  const waist = lastEntry(data.measures.waist)
  const p = weightProgress(data.weights, data.settings)
  const pace = weightPace(data.weights, today)

  const tile = (id: 'weight' | 'waist', label: string, unit: string, entry: typeof weight, values: Record<string, number>, color: string) => (
    <button type="button" className="card relative flex h-40 flex-col items-start overflow-hidden p-4 text-left" onClick={() => setDetail(id)}>
      <MiniArea values={values} color={color} />
      <span className="relative font-medium">{label}</span>
      <span className="big relative mt-1 block text-4xl">{entry ? num(entry.value) : '—'} <span className="text-base font-medium tracking-normal text-dim">{unit}</span></span>
      <span className="absolute bottom-3 left-4 text-sm text-dim">{entry ? ago(entry.date, today) : 'нет записей'}</span>
    </button>
  )

  return (
    <>
      <TopBar title="Тело">
        <button type="button" className="btn btn-main" onClick={() => openSheet('measure')}>Записать</button>
      </TopBar>
      <div className="grid grid-cols-2 gap-3">
        {tile('weight', 'Вес', 'кг', weight, data.weights, 'var(--color-clay)')}
        {tile('waist', 'Талия', 'см', waist, data.measures.waist, 'var(--color-green)')}
      </div>
      {!hasWeightGoal(data.settings) ? (
        <Card title="Цель по весу">
          <p className="text-dim">Пока не задана.</p>
          <button type="button" className="btn mt-3 w-full" onClick={() => openPage('settings')}>Задать в настройках</button>
        </Card>
      ) : <Card title="Цель по весу" aside={`${num(p.goal)} кг`}>
        <p className="mb-3"><span className="big text-2xl">{signed(-p.lost)} кг</span> <span className="text-dim">из {num(data.settings.loseKg)}</span></p>
        <Bar ratio={p.ratio} label="Прогресс к цели по весу" />
        <p className="mt-2 text-sm text-dim">{pace === null ? 'Темп появится после недели взвешиваний.' : <>Темп за 3 недели: <span className="font-semibold text-ink">{signed(pace, 2)} кг/нед</span></>}</p>
      </Card>}

      <Section title="Обхваты">
        <div className="card p-4">
          <FigureMap onPick={setDetail} />
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {MEASURE_IDS.map((id) => {
              const e = lastEntry(data.measures[id])
              return (
                <li key={id}>
                  <button type="button" className="flex min-h-12 w-full items-center gap-3 text-left" onClick={() => setDetail(id)}>
                    <span className="flex-1">{MEASURES[id]}</span>
                    {e && e.count > 1 && <span className="text-sm text-dim">{signed(e.change)} см</span>}
                    <span className="font-semibold">{e ? `${num(e.value)} см` : '—'}</span><Icon name="right" size={18} />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </Section>
      <Photos today={today} />
      {detail && <Detail id={detail} onClose={() => setDetail(null)} onAdd={() => { setDetail(null); openSheet('measure') }} />}
    </>
  )
}

/* Точка на фигуре (доли ширины и высоты) и сторона, с которой стоит подпись. */
const SPOTS: Record<MeasureId, { y: number; x: number; half: number; left?: boolean }> = {
  neck: { y: 36, x: 60, half: 9 }, chest: { y: 64, x: 60, half: 26, left: true }, biceps: { y: 83, x: 94.5, half: 7.4 },
  waist: { y: 102, x: 60, half: 21, left: true }, hips: { y: 130, x: 60, half: 25 }, thigh: { y: 160, x: 44.2, half: 9.6, left: true }, calf: { y: 195, x: 77.4, half: 7.8 },
}

const FigureMap = ({ onPick }: { onPick: (id: MeasureId) => void }) => {
  const { data } = useStore()
  return (
    <div className="relative mx-auto h-[400px] max-w-[340px]">
      <Figure className="absolute inset-0 mx-auto h-full" />
      <svg viewBox="-150 0 420 252" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden="true">
        {MEASURE_IDS.map((id) => {
          const { y, x, half, left } = SPOTS[id]
          return (
            <g key={id} stroke="var(--color-dim)" fill="none" vectorEffect="non-scaling-stroke">
              <ellipse className="spot-in" style={{ animationDelay: `${150 + y * 2}ms` }} cx={x} cy={y} rx={half} ry="2.4" strokeWidth="1.8" />
              <path d={left ? `M${x - half} ${y}H4` : `M${x + half} ${y}H128`} strokeWidth=".6" />
            </g>
          )
        })}
      </svg>
      {MEASURE_IDS.map((id) => {
        const e = lastEntry(data.measures[id])
        const { y, left } = SPOTS[id]
        return (
          <button key={id} type="button" onClick={() => onPick(id)} className={`float absolute -translate-y-1/2 rounded-full px-3 text-sm ${left ? 'left-0' : 'right-0'} h-12`} style={{ top: `${(y / 252) * 100}%` }}>
            {MEASURES[id]}{e && <span className="font-semibold"> {num(e.value)}</span>}
          </button>
        )
      })}
    </div>
  )
}

const Detail = ({ id, onClose, onAdd }: { id: 'weight' | MeasureId; onClose: () => void; onAdd: () => void }) => {
  const { data, update } = useStore()
  const isWeight = id === 'weight'
  const unit = isWeight ? 'кг' : 'см'
  const points = weightSeries(isWeight ? data.weights : data.measures[id])
  const remove = (date: string) =>
    update((d) => {
      const next = { ...(isWeight ? d.weights : d.measures[id]) }
      delete next[date]
      return isWeight ? { ...d, weights: next } : { ...d, measures: { ...d.measures, [id]: next } }
    })
  return (
    <Modal title={isWeight ? 'Вес' : MEASURES[id]} onClose={onClose}>
      <div className="space-y-3">
        {points.length > 0 ? (
          <>
            <div className="card p-4">
              <Suspense fallback={<div className="h-56" />}>
                <TrendChart points={points} unit={unit} average={isWeight} goal={isWeight && hasWeightGoal(data.settings) ? data.settings.startWeight - data.settings.loseKg : undefined} />
              </Suspense>
            </div>
            <ul className="card divide-y divide-line px-4">
              {[...points].reverse().map((p) => (
                <li key={p.date} className="flex items-center justify-between">
                  <span className="text-dim">{formatDate(p.date)}</span>
                  <span className="flex items-center font-semibold">{num(p.kg)} {unit}
                    <button type="button" className="btn btn-quiet -mr-3 px-2 text-dim" onClick={() => remove(p.date)} aria-label={`Удалить запись за ${formatDate(p.date)}`}><Icon name="trash" size={18} /></button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="card p-6 text-center text-dim">Записей пока нет.</p>
        )}
        <button type="button" className="btn btn-main h-14 w-full" onClick={onAdd}>Записать</button>
      </div>
    </Modal>
  )
}

/* ── Фото прогресса ────────────────────────────────── */
const Photos = ({ today }: { today: string }) => {
  const { notify } = useStore()
  const { photos, reload } = usePhotos()
  const [open, setOpen] = useState<Photo | null>(null)
  const [removing, setRemoving] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const add = async (file: File | undefined) => {
    if (!file) return
    try {
      await addPhoto({ date: today, src: await shrinkImage(file) })
      await reload()
      notify('Фото добавлено')
    } catch {
      notify('Не удалось добавить фото', 'error', 'Проверь формат файла и свободное место')
    }
  }
  const first = photos[0]
  const last = photos.at(-1)
  return (
    <Section title="Фото прогресса">
      <div className="card p-4">
        {first && last && first !== last ? (
          <div className="mb-3 grid grid-cols-2 gap-2">
            {([['Было', first], ['Стало', last]] as const).map(([t, p]) => (
              <button key={t} type="button" onClick={() => setOpen(p)} className="text-left">
                <img src={p.src} alt={`${t}, ${formatDate(p.date)}`} className="aspect-[3/4] w-full rounded-2xl object-cover" />
                <span className="mt-1 block text-sm"><b>{t}</b> <span className="text-dim">{formatDate(p.date)}</span></span>
              </button>
            ))}
          </div>
        ) : (
          <p className="mb-3 text-dim">{first ? 'Добавь второе фото, чтобы сравнить «было» и «стало».' : 'Снимай раз в 2–4 недели при одном свете. Фото остаются на этом устройстве.'}</p>
        )}
        {photos.length > 0 && (
          <div className="mb-3 flex gap-2 overflow-x-auto">
            {photos.map((p) => (
              <button key={p.id} type="button" onClick={() => setOpen(p)} className="shrink-0"><img src={p.src} alt={`Фото за ${formatDate(p.date)}`} className="h-20 w-16 rounded-xl object-cover" /></button>
            ))}
          </div>
        )}
        <button type="button" className="btn w-full" onClick={() => input.current?.click()}><Icon name="camera" size={20} /> Добавить фото</button>
        <input ref={input} type="file" accept="image/*" aria-label="Файл фото" className="hidden" onChange={(e) => { void add(e.target.files?.[0]); e.target.value = '' }} />
      </div>
      {open && !removing && (
        <Modal title={formatDate(open.date)} onClose={() => setOpen(null)}>
          <img src={open.src} alt={`Фото за ${formatDate(open.date)}`} className="mb-3 max-h-[65dvh] w-full rounded-3xl object-contain" />
          <button type="button" className="btn btn-danger w-full" onClick={() => setRemoving(true)}><Icon name="trash" size={18} /> Удалить фото</button>
        </Modal>
      )}
      {open && removing && (
        <Confirm title="Удалить фото?" danger yes="Удалить" text="Вернуть его без файла экспорта будет нельзя."
          onYes={() => { void removePhoto(open.id).then(reload); setOpen(null); setRemoving(false) }} onClose={() => setRemoving(false)} />
      )}
    </Section>
  )
}
