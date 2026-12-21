import { useEffect, useRef, useState } from 'react'
import { AdviceBanner, setBlockRest, switchVariant } from '../components/AdviceBanner'
import { ExerciseSheet } from '../components/Exercises'
import { MuscleIcon } from '../components/Figure'
import { NoteField, setExerciseNote } from '../components/Note'
import { PlatesLine } from '../components/Plates'
import { Bar, Confirm, Icon, Modal, Ring, Segmented } from '../components/ui'
import { restText, WheelSheet } from '../components/Wheel'
import { formatClock } from '../lib/date'
import { signal, type Signal } from '../lib/feedback'
import { num, plural, range, unit, weightLabel } from '../lib/format'
import { useNow, useWakeLock } from '../lib/hooks'
import { findExercise as findLibrary } from '../lib/library'
import { scrollBehavior, useLeave } from '../lib/motion'
import { useBack } from '../lib/telegram'
import * as S from '../lib/session'
import {
  currentVariant, emomTasksAt, goalFor, isNewRecord, lastLog, recordDetail, recordKey, recordText, RIR_LABEL, sameVariantLogs, workSets, type Goal,
} from '../lib/training'
import { useStore } from '../store'
import type { ActiveSession, CircuitBlock, EmomBlock, Exercise, MinuteResult, Rir, SessionRow, SetKind } from '../types'
import { taskText } from './Workouts'

const RIRS: [Rir, string][] = [['easy', RIR_LABEL.easy], ['ok', RIR_LABEL.ok], ['fail', RIR_LABEL.fail]]

const goalText = (g: Goal, u: string) => {
  if (g.kind === 'heavier') return `прибавить до ${num(g.weight, 2)} кг`
  if (g.kind === 'harder') return 'пора на вариант сложнее'
  if (g.kind === 'less-rest') return 'сократить отдых'
  return `${range(g.from, g.to)} ${u}`
}

type Change = (fn: (a: ActiveSession, now: number) => ActiveSession) => void
type RowRef = { exerciseId: string; rowId: number }

const findExercise = (s: ActiveSession, id: string) => {
  for (const b of s.blocks)
    if (b.kind === 'circuit') {
      const ex = b.exercises.find((e) => e.id === id)
      if (ex) return { block: b, ex }
    }
  return null
}

interface Props {
  session: ActiveSession
  onExit: () => void
  onFinished: (id: string) => void
}

export function Workout({ session: s, onExit, onFinished }: Props) {
  const { data, update, notify } = useStore()
  const [asking, setAsking] = useState(false)
  const [rating, setRating] = useState<RowRef | null>(null)
  const paused = s.pausedAt !== null
  const now = useNow(!paused)
  const awake = useWakeLock(!paused)
  const [emomId, setEmomId] = useState<string | null>(() => s.blocks.find((b) => b.kind === 'emom' && s.emoms[b.id] && !s.emoms[b.id].closed)?.id ?? null)
  const emom = s.blocks.find((b): b is EmomBlock => b.kind === 'emom' && b.id === emomId)
  const next = S.nextRow(s)
  const progress = S.sessionProgress(s)
  const complete = S.isComplete(s)

  const change: Change = (fn) => update((d) => (d.active ? { ...d, active: fn(d.active, Date.now()) } : d))
  const play = (kind: Signal) => signal(kind, data.settings)

  // Отметка «приложение живо»: по ней после перезагрузки видно, сколько оно было закрыто.
  useEffect(() => {
    if (paused) return
    const beat = () => update((d) => (d.active ? { ...d, active: { ...d.active, lastSeen: Date.now() } } : d))
    const id = setInterval(beat, 10_000)
    return () => clearInterval(id)
  }, [paused, update])

  // Отдых: предупреждение за 3 секунды и сигнал в конце, каждый ровно один раз.
  const restLeft = Math.ceil(S.restLeftMs(s, now) / 1000)
  const root = useRef<HTMLDivElement>(null)
  useLeave(root, 'screen')
  const cue = useRef('')
  useEffect(() => {
    if (paused || !s.rest || restLeft > 3) return
    const key = `${s.rest.endAt}:${restLeft}`
    if (cue.current === key) return
    cue.current = key
    signal(restLeft > 0 ? 'tick' : 'go', data.settings)
    if (restLeft <= 0) update((d) => (d.active ? { ...d, active: S.endRest(d.active) } : d))
  }, [paused, s.rest, restLeft, data.settings, update])

  // После отметки подхода подводим к следующему упражнению суперсета.
  const nextKey = next && `${next.exerciseId}:${next.rowId}`
  const shown = useRef(nextKey)
  useEffect(() => {
    if (shown.current === nextKey) return
    shown.current = nextKey
    if (!nextKey) return
    document.getElementById(`row-${nextKey}`)?.scrollIntoView({ block: 'center', behavior: scrollBehavior() })
  }, [nextKey])

  const check = (ex: Exercise, block: CircuitBlock, row: SessionRow) => {
    if (row.done) {
      change((a) => S.reopenRow(a, ex.id, row.id))
      setRating(null)
      return
    }
    const timing = s.stopwatch?.exerciseId === ex.id && s.stopwatch.rowId === row.id
    const value = timing ? S.stopwatchSec(s, Date.now()) : row.value
    if (value <= 0) return notify('Сначала впиши результат', 'error')
    const e = S.logExercise(block, ex, [])
    if (row.kind !== 'warmup') {
      const key = recordKey(e, row.weight)
      const sessionBest = Math.max(0, ...s.blocks.flatMap((b) => (b.kind !== 'circuit' ? [] : b.exercises.flatMap((x) =>
        (s.rows[x.id] ?? []).filter((r) => r.done && r.kind !== 'warmup' && recordKey(S.logExercise(b, x, []), r.weight) === key).map((r) => r.value)))))
      if (isNewRecord(data.workouts, e, row.weight, value, sessionBest)) {
        play('record')
        notify(`Новый рекорд: ${recordText(e.family, e.name, e.type, value)}`, 'record', [recordDetail(e.family, e.name, e.type), weightLabel(row.weight)].filter(Boolean).join(', '))
      }
    }
    change((a, t) => S.completeRow(a, ex.id, row.id, t))
    setRating(row.kind === 'work' ? { exerciseId: ex.id, rowId: row.id } : null)
  }

  const finish = () => {
    if (S.isBlank(s)) return discard()
    const done = S.finishSession(s, Date.now())
    // Проверка по id: повторное нажатие не создаст дубль.
    update((d) => ({ ...d, active: null, workouts: d.workouts.some((w) => w.id === done.id) ? d.workouts : [...d.workouts, done] }))
    onFinished(done.id)
  }
  const leave = () => {
    change(S.pause)
    onExit()
  }
  useBack(leave)
  const discard = () => {
    update((d) => ({ ...d, active: null }))
    onExit()
  }

  return (
    <div ref={root} className="screen-in fixed inset-0 z-40 overflow-x-hidden overflow-y-auto overscroll-contain bg-bg" role="dialog" aria-modal="true" aria-label={s.name}>
      <div className="mx-auto flex min-h-full max-w-[480px] flex-col px-4">
        <header className="sticky top-0 z-20 -mx-4 bg-bg/80 px-4 pt-[calc(var(--safe-t)+0.75rem)] pb-3 backdrop-blur-xl">
          <div className="grid grid-cols-[3rem_1fr_3rem] items-center gap-3">
            <button type="button" className="btn btn-icon" onClick={leave} aria-label="Выйти, тренировка останется на паузе"><Icon name="back" /></button>
            <div className="min-w-0 text-center">
              <div className="big text-2xl leading-none">{formatClock(S.activeMs(s, now) / 1000)}</div>
              <div className="mt-1 truncate text-sm text-dim">{s.name}</div>
              <div className="text-sm text-dim">{progress.done} из {progress.total}</div>
            </div>
            <button type="button" className="btn btn-icon" onClick={() => change(S.pause)} aria-label="Пауза"><Icon name="pause" /></button>
          </div>
          <div className="mt-3"><Bar ratio={progress.done / (progress.total || 1)} label="Выполнено подходов" /></div>
        </header>

        {paused ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 pb-10 text-center">
            <h1 className="h1">Пауза</h1>
            <p className="text-dim">Сделано {progress.done} из {progress.total}. Всё сохранено.</p>
            <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={() => change(S.resume)}><Icon name="play" /> Продолжить</button>
            <button type="button" className="btn w-full" onClick={onExit}>Выйти и вернуться позже</button>
          </div>
        ) : emom ? (
          <div className="flex flex-1 flex-col pb-[calc(var(--safe-b)+1rem)]">
            <Emom key={emom.id} session={s} block={emom} now={now} change={change} play={play} onBack={() => setEmomId(null)} />
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-5 pt-1 pb-64">
              {!awake && <p className="px-3 text-sm text-dim">Экран может погаснуть. Таймеры продолжат идти, но сигнал лучше слышно с включённым экраном.</p>}
              {s.blocks.map((b) => (
                <section key={b.id} className="space-y-2">
                  {(b.kind === 'emom' || b.exercises.length > 1) && <h2 className="section">{b.kind === 'emom' ? 'EMOM' : 'Суперсет · чередуй по кругу'}</h2>}
                  {b.kind === 'circuit' ? (
                    b.exercises.map((e) => <ExerciseCard key={e.id} session={s} block={b} ex={e} next={next} now={now} change={change} onCheck={(r) => check(e, b, r)} />)
                  ) : (
                    <EmomCard block={b} session={s} onOpen={() => setEmomId(b.id)} />
                  )}
                </section>
              ))}
              <section className="card p-4"><NoteField label="Заметка к тренировке" value={s.note} placeholder="Например, болело плечо" onChange={(note) => change((a) => ({ ...a, note }))} /></section>
            </div>
            <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[480px]">
              <div className="glass-sheet pointer-events-auto space-y-3 rounded-t-[2.25rem] px-4 pt-4 pb-[calc(var(--safe-b)+1rem)]">
                {rating && <RatePanel session={s} target={rating} onRate={(r) => { change((a) => S.rateRow(a, rating.exerciseId, rating.rowId, r)); setRating(null) }} />}
                {s.rest ? (
                  <div className="flex items-center gap-3">
                    <Ring ratio={S.restLeftMs(s, now) / s.rest.total} pulse={restLeft <= 3} size={76} width={8} color={restLeft <= 3 ? 'var(--color-clay)' : 'var(--color-ink)'}>
                      <span className="big text-lg" role="timer">{formatClock(restLeft)}</span>
                    </Ring>
                    <div className="grid flex-1 grid-cols-2 gap-2">
                      <button type="button" className="btn h-14" onClick={() => change((a) => S.extendRest(a, 15))}>+15 с</button>
                      <button type="button" className="btn btn-main h-14 px-2" onClick={() => change(S.endRest)}>Пропустить</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className={`btn h-14 w-full text-lg ${complete ? 'btn-main' : ''}`} onClick={() => (complete ? finish() : setAsking(true))}>Завершить</button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      {asking && (
        <Confirm
          title="Завершить тренировку?"
          text={S.isBlank(s) ? 'Пока ничего не отмечено, поэтому в журнал тренировка не попадёт.' : `Сделано ${progress.done} из ${progress.total}. Сохраню только отмеченное.`}
          yes={S.isBlank(s) ? 'Завершить без записи' : 'Завершить и сохранить'}
          onYes={finish}
          onClose={() => setAsking(false)}
        >
          {!S.isBlank(s) && <button type="button" className="btn btn-danger" onClick={discard}>Удалить, не сохраняя</button>}
        </Confirm>
      )}
    </div>
  )
}

/* ── Оценка последнего подхода ─────────────────────── */
function RatePanel({ session: s, target, onRate }: { session: ActiveSession; target: RowRef; onRate: (r: Rir) => void }) {
  const found = findExercise(s, target.exerciseId)
  const row = s.rows[target.exerciseId]?.find((r) => r.id === target.rowId)
  if (!found || !row?.done) return null
  return (
    <div>
      <p className="mb-2 px-1 text-sm text-dim">{currentVariant(found.ex).name}, {row.value}: как прошёл подход?</p>
      <Segmented label="Как прошёл подход" value={row.rir} options={RIRS} onChange={onRate} />
    </div>
  )
}

/* ── Карточка упражнения ───────────────────────────── */
interface ExerciseCardProps {
  session: ActiveSession
  block: CircuitBlock
  ex: Exercise
  next: RowRef | null
  now: number
  change: Change
  onCheck: (r: SessionRow) => void
}

function ExerciseCard({ session: s, block, ex, next, now, change, onCheck }: ExerciseCardProps) {
  const { data, update } = useStore()
  const [dialog, setDialog] = useState<'menu' | 'variant' | 'rest' | 'info' | 'note' | number | null>(null)
  const v = currentVariant(ex)
  const rows = s.rows[ex.id] ?? []
  const [wheel, setWheel] = useState<SessionRow | null>(null)
  const last = sameVariantLogs(data.workouts, ex).at(-1)
  const other = last ? null : lastLog(data.workouts, ex.family)
  const prev = last ?? other
  const isTime = v.type === 'time'
  const barbell = findLibrary(data.custom, v.id)?.equipment === 'barbell'
  const remark = data.exerciseNotes[v.id]
  const untouched = rows.every((r) => !r.done)
  const close = () => setDialog(null)
  const picked = typeof dialog === 'number' ? rows.find((r) => r.id === dialog) : undefined
  let round = 0

  return (
    <article className="card p-4" aria-label={v.name}>
      <header className="flex items-center gap-3">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setDialog('info')} aria-label={`${v.name}: прогресс и история`}>
          <MuscleIcon muscle={ex.muscle} />
          <span className="min-w-0">
            <span className="block leading-snug font-semibold">{v.name}</span>
            <span className="block text-sm text-dim">{range(v.min, v.max)} {unit(v.type)}{ex.toReserve && ', до запаса 1–2'}</span>
          </span>
        </button>
        <button type="button" className="btn btn-icon shadow-none" onClick={() => setDialog('menu')} aria-label={`Действия: ${v.name}`}><Icon name="dots" /></button>
      </header>
      {remark && <button type="button" className="mt-3 min-h-12 w-full rounded-2xl bg-note px-4 py-2 text-left whitespace-pre-wrap text-note-ink" onClick={() => setDialog('note')} aria-label={`Заметка: ${remark}`}>{remark}</button>}
      {prev && (
        <p className="mt-3 text-sm text-dim">
          В прошлый раз: <span className="font-semibold text-ink">{workSets(prev).map((x) => x.value).join(' · ')}</span>
          {other && other.variantId !== v.id ? ` (${other.name})` : ''}
        </p>
      )}
      {untouched && <div className="mt-3 empty:hidden"><AdviceBanner ex={ex} blockId={block.id} blockRest={block.restSec} /></div>}

      <div className="mt-3 border-t border-line pt-3">
        <div className="mb-1 grid grid-cols-[3rem_1fr_1fr_3rem] gap-2 text-center text-xs text-dim" aria-hidden="true">
          <span>Подход</span><span>Вес, кг</span><span>{isTime ? 'Секунды' : v.type === 'reps_per_side' ? 'На сторону' : 'Повторы'}</span><span />
        </div>
        <ol className="space-y-2">
          {rows.map((r) => {
            const index = r.kind === 'work' ? round++ : -1
            const badge = r.kind === 'warmup' ? 'Р' : r.kind === 'drop' ? 'Д' : String(index + 1)
            const name = r.kind === 'warmup' ? 'разминка' : r.kind === 'drop' ? 'дроп-сет' : `подход ${index + 1}`
            const isNext = next?.exerciseId === ex.id && next.rowId === r.id
            const timing = s.stopwatch?.exerciseId === ex.id && s.stopwatch.rowId === r.id
            const value = timing ? S.stopwatchSec(s, now) : r.value
            const cell = `h-12 w-full min-w-0 rounded-full border text-center text-lg font-semibold tabular-nums ${r.done ? 'border-leaf-line bg-leaf text-green' : isNext ? 'border-ink bg-card' : 'border-edge bg-card text-dim'}`
            const step = isTime ? 5 : 1
            const bump = (n: number) => change((a) => S.patchRow(a, ex.id, r.id, { value: Math.max(0, r.value + n) }))
            return (
              <li key={r.id} id={`row-${ex.id}:${r.id}`}>
                <div className="grid grid-cols-[3rem_1fr_1fr_3rem] items-center gap-2">
                  <button type="button" onClick={() => setDialog(r.id)} aria-label={`Изменить: ${name}`} className={`grid size-12 place-items-center rounded-full border font-semibold ${r.done ? 'border-green bg-green text-on' : 'border-edge'}`}>{badge}</button>
                  <button type="button" aria-label={`Вес, ${name}: ${num(r.weight, 2)}`} disabled={r.done || timing} onClick={() => setWheel(r)} className={cell}>{num(r.weight, 2)}</button>
                  <button type="button" aria-label={`${isTime ? 'Секунды' : 'Повторы'}, ${name}: ${value}`} disabled={r.done || timing} onClick={() => setWheel(r)} className={cell}>{value}</button>
                  <button type="button" onClick={() => onCheck(r)} aria-pressed={r.done} aria-label={`Готово: ${name}`} className={`grid size-12 place-items-center rounded-full border ${r.done ? 'border-leaf-line bg-leaf text-green' : isNext ? 'border-ink bg-ink text-on' : 'border-edge-strong text-dim'}`}><Icon name="check" /></button>
                </div>
                {r.done && r.rir && <p className="mt-1 text-center text-xs text-dim">{RIR_LABEL[r.rir]}</p>}
                {isNext && !r.done && (
                  <div className="mt-2 grid grid-cols-[3rem_1fr_3rem] items-center gap-2 rounded-full bg-bg p-1">
                    <button type="button" className="btn btn-icon" disabled={timing} onClick={() => bump(-step)} aria-label={`Меньше на ${step}`}><Icon name="minus" /></button>
                    {isTime ? (
                      <button type="button" className={`btn px-2 ${timing ? 'border-clay text-rust' : ''}`} onClick={() => change(timing ? S.stopStopwatch : (a, t) => S.startStopwatch(a, ex.id, r.id, t))}>
                        <Icon name={timing ? 'pause' : 'timer'} size={20} /> {timing ? 'Стоп' : 'Секундомер'}
                      </button>
                    ) : (
                      <span className="text-center text-sm">Цель: <span className="font-semibold text-green">{goalText(goalFor(data.workouts, ex, Math.max(0, index)), unit(v.type))}</span></span>
                    )}
                    <button type="button" className="btn btn-icon" disabled={timing} onClick={() => bump(step)} aria-label={`Больше на ${step}`}><Icon name="plus" /></button>
                  </div>
                )}
                {isNext && !r.done && barbell && <PlatesLine weight={r.weight} />}
              </li>
            )
          })}
        </ol>
      </div>
      <footer className="mt-3 grid grid-cols-2 border-t border-line pt-2">
        <button type="button" className="btn btn-quiet px-2" onClick={() => change((a) => S.addRow(a, ex.id, 'work'))}><Icon name="plus" size={20} /> Подход</button>
        <button type="button" className="btn btn-quiet px-2" onClick={() => setDialog('rest')} aria-label={`Отдых: ${restText(block.restSec)}`}><Icon name="timer" size={20} /> {restText(block.restSec)}</button>
      </footer>

      {dialog === 'menu' && (
        <Modal title={v.name} onClose={close}>
          <div className="grid gap-2">
            <button type="button" className="btn" onClick={() => setDialog('info')}>Прогресс и история</button>
            <button type="button" className="btn" onClick={() => setDialog('note')}>{remark ? 'Изменить заметку' : 'Добавить заметку'}</button>
            {ex.ladder.length > 1 && <button type="button" className="btn" disabled={!untouched} onClick={() => setDialog('variant')}>{untouched ? 'Сменить вариант' : 'Вариант меняется до первого подхода'}</button>}
            {([['warmup', 'Добавить разминку'], ['drop', 'Добавить дроп-сет']] as [SetKind, string][]).map(([kind, t]) => (
              <button key={kind} type="button" className="btn" onClick={() => { change((a) => S.addRow(a, ex.id, kind)); close() }}>{t}</button>
            ))}
            <button type="button" className="btn btn-danger" onClick={() => { change((a) => rows.filter((r) => !r.done).reduce((acc, r) => S.removeRow(acc, ex.id, r.id), a)); close() }}>Пропустить оставшиеся подходы</button>
          </div>
        </Modal>
      )}
      {dialog === 'info' && <ExerciseSheet exercise={{ id: v.id, name: v.name, muscle: ex.muscle, type: v.type }} onClose={close} />}
      {dialog === 'note' && (
        <Modal title={v.name} onClose={close}>
          <NoteField label="Заметка к упражнению" value={remark ?? ''} placeholder="Например, сиденье на 4" onChange={(t) => update((d) => setExerciseNote(d, v.id, t))} />
          <button type="button" className="btn btn-main mt-3 h-14 w-full text-lg" onClick={close}>Готово</button>
        </Modal>
      )}
      {dialog === 'variant' && (
        <Modal title="Вариант упражнения" onClose={close}>
          <p className="mb-3 px-1 text-sm text-dim">От лёгкого к сложному. Выбор сохранится в тренировке.</p>
          <div className="grid gap-2">
            {ex.ladder.map((x) => (
              <button key={x.id} type="button" aria-pressed={x.id === v.id} className={`btn justify-between text-left ${x.id === v.id ? 'btn-on' : ''}`} onClick={() => { update((d) => switchVariant(d, ex.id, x.id)); close() }}>
                <span>{x.name}</span><span className="shrink-0 text-sm font-normal">{weightLabel(x.weight)}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {dialog === 'rest' && (
        <WheelSheet title="Отдых" hint={block.exercises.length > 1 ? 'Действует после круга суперсета. Сохранится в тренировке.' : 'Сохранится в тренировке.'} fields={[{ kind: 'rest', label: 'Между подходами', value: block.restSec }]}
          onSave={([sec]) => update((d) => setBlockRest(d, block.id, sec))} onClose={close} />
      )}
      {wheel && (
        <WheelSheet title={v.name} barbell={barbell} fields={[{ kind: 'weight', label: 'Вес, кг', value: wheel.weight }, { kind: 'number', label: isTime ? 'Секунды' : v.type === 'reps_per_side' ? 'На сторону' : 'Повторы', value: wheel.value, min: 0, max: isTime ? 600 : 100 }]}
          onSave={([weight, value]) => change((a) => S.setRow(a, ex.id, wheel.id, weight, value))} onClose={() => setWheel(null)} />
      )}
      {picked && (
        <Modal title="Вид подхода" onClose={close}>
          <div className="grid gap-2">
            {([['work', 'Рабочий'], ['warmup', 'Разминка'], ['drop', 'Дроп-сет']] as [SetKind, string][]).map(([kind, t]) => (
              <button key={kind} type="button" aria-pressed={kind === picked.kind} className={`btn ${kind === picked.kind ? 'btn-on' : ''}`} onClick={() => { change((a) => S.patchRow(a, ex.id, picked.id, { kind })); close() }}>{t}</button>
            ))}
            <button type="button" className="btn btn-danger" onClick={() => { change((a) => S.removeRow(a, ex.id, picked.id)); close() }}><Icon name="trash" size={18} /> Удалить подход</button>
          </div>
        </Modal>
      )}
    </article>
  )
}

/* ── EMOM ──────────────────────────────────────────── */
function EmomCard({ block, session: s, onOpen }: { block: EmomBlock; session: ActiveSession; onOpen: () => void }) {
  const st = S.emomState(s, block.id)
  return (
    <article className="card p-4">
      <h3 className="font-semibold">{block.minutes} {plural(block.minutes, ['минута', 'минуты', 'минут'])}, каждую минуту новое задание</h3>
      <p className="mt-2 text-sm text-dim">Нечётные: {block.odd.map(taskText).join(' + ') || 'отдых'}</p>
      <p className="text-sm text-dim">Чётные: {block.even.map(taskText).join(' + ') || 'отдых'}</p>
      {st.closed ? (
        <p className="mt-3 font-semibold text-green">Готово: {st.results.filter((r) => r === 'done').length} из {block.minutes} минут</p>
      ) : (
        <button type="button" className="btn btn-main mt-4 h-14 w-full text-lg" onClick={onOpen}>Открыть таймер</button>
      )}
    </article>
  )
}

const MARKS: [Exclude<MinuteResult, null>, string][] = [['done', 'Выполнил'], ['missed', 'Не успел']]

function Emom({ session: s, block, now, change, play, onBack }: { session: ActiveSession; block: EmomBlock; now: number; change: Change; play: (k: Signal) => void; onBack: () => void }) {
  const { status, minute, secondsLeft } = S.emomClock(s, block.id, block.minutes, now)
  const { results } = S.emomState(s, block.id)
  const [picked, setPicked] = useState<number | null>(null)

  const playRef = useRef(play)
  useEffect(() => {
    playRef.current = play
  })
  const prev = useRef({ status, minute, secondsLeft })
  useEffect(() => {
    const p = prev.current
    prev.current = { status, minute, secondsLeft }
    if (status === 'ready') return
    if (p.status !== status || p.minute !== minute) playRef.current('go')
    else if (status === 'running' && p.secondsLeft !== secondsLeft && secondsLeft <= 3) playRef.current('tick')
  }, [status, minute, secondsLeft])

  const tasksFor = (i: number) => emomTasksAt(block, i)
  const marked = picked ?? minute
  const finish = () => {
    change((a) => S.closeEmom(a, block.id))
    onBack()
  }

  if (status === 'ready')
    return (
      <div className="card-in flex flex-1 flex-col pt-3">
        <p className="text-dim">{block.name}</p>
        <h1 className="h1 mt-1">{block.minutes} {plural(block.minutes, ['минута', 'минуты', 'минут'])}</h1>
        <p className="mt-2 text-dim">Каждую минуту начинай новое задание. Осталось время — отдыхай до сигнала.</p>
        <div className="mt-5 grid gap-3">
          {([['Нечётные минуты', block.odd], ['Чётные минуты', block.even]] as const).map(([t, tasks]) => (
            <div key={t} className="card p-4">
              <div className="text-sm text-dim">{t}</div>
              {tasks.length ? tasks.map((x) => <div key={x.id} className="text-lg font-semibold">{taskText(x)}</div>) : <div className="text-lg">Отдых</div>}
            </div>
          ))}
        </div>
        <div className="mt-auto pt-6">
          <button type="button" className="btn btn-main h-16 w-full text-xl" onClick={() => change((a, t) => S.startEmom(a, block.id, t))}>Старт</button>
          <button type="button" className="btn btn-quiet mt-2 w-full text-dim" onClick={onBack}>Назад к списку</button>
        </div>
      </div>
    )

  return (
    <div className="card-in flex flex-1 flex-col gap-4 pt-4">
      {status === 'running' ? (
        <>
          <div className="flex justify-center"><Ring ratio={secondsLeft / 60} pulse={secondsLeft <= 3} size={240}>
            <span className="text-dim">Минута {minute + 1}/{block.minutes}</span>
            <span className="big text-8xl leading-none">{secondsLeft}</span>
          </Ring></div>
          <div className="text-center" aria-live="polite">
            {tasksFor(minute).length ? (
              tasksFor(minute).map((t) => <div key={t.id} className="text-2xl leading-snug font-bold tracking-tight">{taskText(t)}</div>)
            ) : (
              <div className="text-2xl font-bold">Отдых</div>
            )}
          </div>
        </>
      ) : (
        <div className="py-6 text-center">
          <h1 className="h1">EMOM закончен</h1>
          <p className="mt-2 text-dim">Проверь отметки по минутам и продолжай.</p>
        </div>
      )}

      <div className="mt-auto">
        <div className="mb-3 grid grid-cols-5 gap-2">
          {results.map((r, i) => {
            const locked = status === 'running' && i > minute
            return (
              <button
                key={i} type="button" disabled={locked} aria-pressed={i === marked} onClick={() => setPicked(i === minute && status === 'running' ? null : i)}
                aria-label={`Минута ${i + 1}: ${r === 'done' ? 'выполнил' : r === 'missed' ? 'не успел' : 'без отметки'}`}
                className={`btn gap-1 px-1 ${r === 'done' ? 'border-green bg-leaf text-green' : r === 'missed' ? 'border-danger text-danger' : ''} ${i === marked ? 'ring-2 ring-ink' : ''}`}
              >
                {i + 1}
                {r && <Icon name={r === 'done' ? 'check' : 'close'} size={15} />}
              </button>
            )
          })}
        </div>
        <p className="mb-2 text-center text-sm text-dim">Отметка за минуту {marked + 1}</p>
        <Segmented
          label={`Минута ${marked + 1}`} value={results[marked]} options={MARKS}
          onChange={(r) => {
            change((a) => S.markMinute(a, block.id, marked, r))
            // После проверки старой минуты возвращаемся к текущей или к следующей без отметки.
            const open = results.findIndex((x, i) => i > marked && x === null)
            setPicked(status === 'over' && open >= 0 ? open : status === 'over' ? marked : null)
          }}
        />
        {status === 'over' ? (
          <button type="button" className="btn btn-main mt-4 h-16 w-full text-xl" onClick={finish}>Дальше</button>
        ) : (
          <button type="button" className="btn btn-quiet mt-2 w-full text-dim" onClick={finish}>Закончить EMOM раньше</button>
        )}
      </div>
    </div>
  )
}
