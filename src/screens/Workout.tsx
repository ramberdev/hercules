import { useEffect, useRef, useState } from 'react'
import { AdviceBanner, switchVariant } from '../components/AdviceBanner'
import { Confirm, Digits, Icon, Modal, NumberInput, Ring, Segmented } from '../components/ui'
import { formatClock } from '../lib/date'
import { plural, range, unit, weightLabel } from '../lib/format'
import { signal, type Signal } from '../lib/feedback'
import { useNow, useWakeLock } from '../lib/hooks'
import * as S from '../lib/session'
import {
  currentVariant, emomTasksAt, goalFor, isNewRecord, lastLog, recordKey, recordText, RIR_LABEL, sameVariantLogs, type Goal,
} from '../lib/training'
import { useStore } from '../store'
import type { ActiveSession, CircuitBlock, EmomBlock, EmomTask, Exercise, MinuteResult, Rir } from '../types'

const RIRS: [Rir, string][] = [['easy', RIR_LABEL.easy], ['ok', RIR_LABEL.ok], ['fail', RIR_LABEL.fail]]

export const taskText = (t: EmomTask) => `${t.reps} ${t.name}`

const goalText = (g: Goal, u: string) => {
  if (g.kind === 'harder') return `перейти на вариант сложнее: ${g.next.name}`
  if (g.kind === 'less-rest') return 'сократить отдых'
  return `${range(g.from, g.to)} ${u}`
}

interface Props {
  session: ActiveSession
  onExit: () => void
  onFinished: (id: string) => void
}

export function Workout({ session: s, onExit, onFinished }: Props) {
  const { data, update, notify } = useStore()
  const [asking, setAsking] = useState(false)
  const paused = s.pausedAt !== null
  const now = useNow(!paused)
  const awake = useWakeLock(!paused)
  const block = s.blocks[s.pos.block]

  const change = (fn: (a: ActiveSession, now: number) => ActiveSession) =>
    update((d) => (d.active ? { ...d, active: fn(d.active, Date.now()) } : d))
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
  const cue = useRef('')
  useEffect(() => {
    if (paused || s.phase !== 'rest' || !s.rest || restLeft > 3) return
    const key = `${s.rest.endAt}:${restLeft}`
    if (cue.current === key) return
    cue.current = key
    signal(restLeft > 0 ? 'tick' : 'go', data.settings)
    if (restLeft <= 0) update((d) => (d.active ? { ...d, active: S.endRest(d.active) } : d))
  }, [paused, s.phase, s.rest, restLeft, data.settings, update])

  const save = (ex: Exercise, b: CircuitBlock, value: number) => {
    const e = S.logExercise(b, ex, [])
    const sessionBest = Math.max(
      0,
      ...s.sets
        .filter((x) => {
          const xb = s.blocks[x.pos.block]
          return xb.kind === 'circuit' && recordKey(S.logExercise(xb, xb.exercises[x.pos.ex], [])) === recordKey(e)
        })
        .map((x) => x.value),
    )
    if (isNewRecord(data.workouts, e, value, sessionBest)) {
      play('record')
      notify(`Новый рекорд: ${recordText(e.family, e.name, e.type, value)}`, 'record', e.type === 'time' ? undefined : e.name)
    }
    change((a, t) => S.logSet(a, value, t))
  }

  const finish = () => {
    if (S.isBlank(s)) return discard()
    const done = S.finishSession(s, Date.now())
    // Проверка по id: повторное нажатие не создаст дубль.
    update((d) => ({ ...d, active: null, workouts: d.workouts.some((w) => w.id === done.id) ? d.workouts : [...d.workouts, done] }))
    onFinished(done.id)
  }
  const discard = () => {
    update((d) => ({ ...d, active: null }))
    onExit()
  }
  const exit = () => {
    change(S.pause)
    onExit()
  }

  const last = s.sets.at(-1)
  // После начала EMOM исправлять силовой подход уже поздно.
  const rating = block.kind === 'emom' && s.phase !== 'rest' ? null : last

  return (
    <div className="fixed inset-0 z-40 overflow-x-hidden overflow-y-auto overscroll-contain bg-void" role="dialog" aria-modal="true" aria-label={`Тренировка ${s.workoutId}`}>
      <div className="mx-auto flex min-h-full max-w-[480px] flex-col px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <button type="button" className="btn justify-self-start px-3" onClick={exit} aria-label="Выйти, тренировка останется на паузе">
            <Icon name="back" />
          </button>
          <div className="text-center">
            <Digits value={formatClock(S.activeMs(s, now) / 1000)} className="text-2xl" />
            <div className="text-xs text-dim">Тренировка {s.workoutId}</div>
          </div>
          <div className="flex gap-2 justify-self-end">
            <button type="button" className="btn px-3" onClick={() => change(S.pause)} aria-label="Пауза">
              <Icon name="pause" />
            </button>
            <button type="button" className="btn px-3 text-acid" onClick={() => (s.phase === 'done' ? finish() : setAsking(true))} aria-label="Завершить тренировку">
              <Icon name="check" />
            </button>
          </div>
        </header>
        {!awake && !paused && (
          <p className="mt-2 text-center text-xs text-dim">Экран может погаснуть. Таймеры продолжат идти, но сигнал лучше слышно с включённым экраном.</p>
        )}

        {paused ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <h1 className="font-display glow-pink text-4xl font-bold">Пауза</h1>
            <p className="text-dim">Подходов записано: {s.sets.length}</p>
            <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={() => change(S.resume)}>
              <Icon name="play" /> Продолжить
            </button>
            <button type="button" className="btn w-full" onClick={onExit}>Выйти и вернуться позже</button>
          </div>
        ) : (
          <>
            {rating && <RateStrip key={s.sets.length} session={s} onRate={(r) => change((a) => S.rateLastSet(a, r))} onUndo={() => change(S.undoLastSet)} />}
            {s.phase === 'done' ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
                <h1 className="font-display glow-acid text-3xl font-bold">Всё сделано</h1>
                <p className="text-dim">Осталось сохранить тренировку.</p>
                <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={finish}>Завершить</button>
              </div>
            ) : s.phase === 'rest' ? (
              <Rest session={s} left={restLeft} now={now} onMore={() => change((a) => S.extendRest(a, 15))} onSkip={() => change(S.endRest)} />
            ) : block.kind === 'emom' ? (
              <Emom key={block.id} session={s} block={block} now={now} change={change} play={play} />
            ) : (
              <SetCard key={`${s.pos.block}-${s.pos.round}-${s.pos.ex}-${block.exercises[s.pos.ex].variantId}`} session={s} block={block} now={now} onSave={save} change={change} />
            )}
          </>
        )}
      </div>
      {asking && (
        <Confirm
          title="Завершить тренировку?"
          text={S.isBlank(s) ? 'Пока ничего не записано, поэтому в историю тренировка не попадёт.' : `Программа пройдена не до конца. Сохраню то, что сделано: ${s.sets.length} ${plural(s.sets.length, ['подход', 'подхода', 'подходов'])}.`}
          yes={S.isBlank(s) ? 'Завершить без записи' : 'Завершить и сохранить'}
          onYes={finish}
          onClose={() => setAsking(false)}
        >
          {!S.isBlank(s) && (
            <button type="button" className="btn btn-danger" onClick={discard}>Удалить, не сохраняя</button>
          )}
        </Confirm>
      )}
    </div>
  )
}

/* ── Оценка последнего подхода ─────────────────────── */
function RateStrip({ session: s, onRate, onUndo }: { session: ActiveSession; onRate: (r: Rir) => void; onUndo: () => void }) {
  const last = s.sets.at(-1)!
  const b = s.blocks[last.pos.block] as CircuitBlock
  const v = currentVariant(b.exercises[last.pos.ex])
  return (
    <div className="glass card-in mt-3 p-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 text-sm text-dim">
          {v.name}: <span className="font-semibold text-ink">{last.value} {unit(v.type)}</span>
        </div>
        <button type="button" className="btn -my-1 px-3 text-sm" onClick={onUndo}>
          <Icon name="undo" size={18} /> Исправить
        </button>
      </div>
      <div className="mt-2">
        <Segmented label="Как прошёл подход" value={last.rir} options={RIRS} onChange={onRate} />
      </div>
    </div>
  )
}

/* ── Подход ────────────────────────────────────────── */
type Change = (fn: (a: ActiveSession, now: number) => ActiveSession) => void

function SetCard({ session: s, block, now, onSave, change }: { session: ActiveSession; block: CircuitBlock; now: number; onSave: (e: Exercise, b: CircuitBlock, v: number) => void; change: Change }) {
  const { data, update } = useStore()
  const ex = block.exercises[s.pos.ex]
  const v = currentVariant(ex)
  const isTime = v.type === 'time'
  const goal = goalFor(data.workouts, ex, s.pos.round)
  const last = sameVariantLogs(data.workouts, ex).at(-1)
  const other = last ? null : lastLog(data.workouts, ex.id)
  const fresh = S.setsOf(s, s.pos.block, s.pos.ex).length === 0
  const [reps, setReps] = useState(goal.from)
  const [choosing, setChoosing] = useState(false)

  const running = s.stopwatch.startAt !== null
  const sec = Math.floor(S.stopwatchMs(s, now) / 1000)
  const value = isTime ? sec : reps
  const setValue = (n: number) => {
    const x = Math.min(9999, Math.max(0, n))
    if (isTime) change((a) => S.setStopwatch(a, x))
    else setReps(x)
  }
  const step = isTime ? 5 : 1

  return (
    <div className="card-in flex flex-1 flex-col pt-4">
      <p className="text-sm font-medium text-cyan">
        {block.name} · круг {s.pos.round + 1}/{block.rounds} · упражнение {s.pos.ex + 1}/{block.exercises.length}
      </p>
      <h1 className="font-display mt-1 text-[1.65rem] leading-tight font-bold">{v.name}</h1>
      <div className="mt-3 flex flex-wrap gap-2">
        <span className="chip">{weightLabel(v.weight)}</span>
        <span className="chip">{range(v.min, v.max)} {unit(v.type)}</span>
        {ex.toReserve && <span className="chip">до запаса 1–2</span>}
        {fresh && ex.ladder.length > 1 && (
          <button type="button" className="chip relative text-cyan before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => setChoosing(true)}>
            Сменить вариант
          </button>
        )}
      </div>

      <div className="glass mt-4 space-y-2 p-3 text-[15px]">
        <div className="flex gap-2">
          <span className="w-28 shrink-0 text-dim">В прошлый раз</span>
          {last ? (
            <span className="flex flex-wrap gap-x-3 font-semibold">
              {last.sets.map((x, i) => <span key={i} className={i === s.pos.round ? 'text-cyan' : ''}>{x.value}</span>)}
            </span>
          ) : other ? (
            <span>{other.sets.map((x) => x.value).join(' · ')} <span className="text-dim">({other.name}, {weightLabel(other.weight)})</span></span>
          ) : (
            <span className="text-dim">ещё не делал</span>
          )}
        </div>
        <div className="flex gap-2">
          <span className="w-28 shrink-0 text-dim">Цель</span>
          <span className="font-semibold text-acid">{goalText(goal, unit(v.type))}</span>
        </div>
      </div>
      {fresh && <div className="mt-3"><AdviceBanner ex={ex} blockId={block.id} blockRest={block.restSec} /></div>}

      <div className="mt-auto pt-5">
        {isTime && (
          <button type="button" className={`btn mb-4 w-full ${running ? 'border-pink text-[#ff8be8]' : 'btn-on'}`} onClick={() => change(S.toggleStopwatch)}>
            <Icon name={running ? 'pause' : 'play'} /> {running ? 'Стоп' : sec > 0 ? 'Продолжить секундомер' : 'Запустить секундомер'}
          </button>
        )}
        <div className="grid grid-cols-[5rem_1fr_5rem] items-center gap-2">
          <button type="button" className="btn size-20 rounded-full" disabled={running} onClick={() => setValue(value - step)} aria-label={`Меньше на ${step}`}>
            <Icon name="minus" size={32} />
          </button>
          <div className="text-center">
            <NumberInput
              label={isTime ? 'Секунды' : 'Повторы'} value={value} onCommit={setValue} max={9999} disabled={running}
              className="font-display glow-cyan w-full rounded-2xl bg-transparent py-1 text-center text-7xl leading-none font-bold tabular-nums disabled:opacity-100"
            />
            <div className="mt-1 text-sm text-dim">{isTime ? 'секунд' : v.type === 'reps_per_side' ? 'на сторону' : 'повторов'}</div>
          </div>
          <button type="button" className="btn size-20 rounded-full" disabled={running} onClick={() => setValue(value + step)} aria-label={`Больше на ${step}`}>
            <Icon name="plus" size={32} />
          </button>
        </div>
        <button type="button" className="btn btn-main mt-5 h-16 w-full text-xl" disabled={value <= 0} onClick={() => onSave(ex, block, value)}>Готово</button>
        <button type="button" className="btn mt-2 w-full border-transparent bg-transparent text-dim" onClick={() => change(S.skipStep)}>Пропустить подход</button>
      </div>

      {choosing && (
        <Modal title="Вариант упражнения" onClose={() => setChoosing(false)}>
          <p className="mb-3 text-sm text-dim">От лёгкого к сложному. Выбор сохранится в программе.</p>
          <div className="grid gap-2">
            {ex.ladder.map((x) => (
              <button
                key={x.id} type="button" aria-pressed={x.id === v.id} className={`btn justify-between text-left ${x.id === v.id ? 'btn-on' : ''}`}
                onClick={() => {
                  update((d) => switchVariant(d, ex.id, x.id))
                  setChoosing(false)
                }}
              >
                <span>{x.name}</span>
                <span className="shrink-0 text-sm font-normal text-dim">{weightLabel(x.weight)}</span>
              </button>
            ))}
            <button type="button" className="btn" onClick={() => setChoosing(false)}>Отмена</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

/* ── Отдых ─────────────────────────────────────────── */
function Rest({ session: s, left, now, onMore, onSkip }: { session: ActiveSession; left: number; now: number; onMore: () => void; onSkip: () => void }) {
  const next = s.blocks[s.pos.block]
  const ex = S.currentExercise(s)
  return (
    <div className="card-in flex flex-1 flex-col justify-between gap-4 pt-5">
      <div className="text-center">
        <p className="text-sm text-dim">Дальше: {next.name}{next.kind === 'circuit' && ` · круг ${s.pos.round + 1}/${next.rounds}`}</p>
        <p className="font-display text-xl font-bold">{ex ? currentVariant(ex).name : 'EMOM'}</p>
      </div>
      <Ring ratio={s.rest ? S.restLeftMs(s, now) / s.rest.total : 0} pulse={left <= 3}>
        <span className="text-dim">Отдых</span>
        <Digits value={formatClock(left)} className="glow-cyan text-5xl" />
      </Ring>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn h-16 text-lg" onClick={onMore}>+15 с</button>
        <button type="button" className="btn btn-on h-16 text-lg" onClick={onSkip}>Пропустить</button>
      </div>
    </div>
  )
}

/* ── EMOM ──────────────────────────────────────────── */
const MARKS: [Exclude<MinuteResult, null>, string][] = [['done', 'Выполнил'], ['missed', 'Не успел']]

function Emom({ session: s, block, now, change, play }: { session: ActiveSession; block: EmomBlock; now: number; change: Change; play: (k: Signal) => void }) {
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

  if (status === 'ready')
    return (
      <div className="card-in flex flex-1 flex-col pt-5">
        <p className="text-sm font-medium text-cyan">{block.name}</p>
        <h1 className="font-display mt-1 text-2xl font-bold">{block.minutes} {plural(block.minutes, ['минута', 'минуты', 'минут'])}</h1>
        <p className="mt-2 text-dim">Каждую минуту начинай новое задание. Осталось время — отдыхай до сигнала.</p>
        <div className="mt-5 grid gap-3">
          {([['Нечётные минуты', block.odd], ['Чётные минуты', block.even]] as const).map(([t, tasks]) => (
            <div key={t} className="glass p-4">
              <div className="text-sm text-dim">{t}</div>
              {tasks.length ? tasks.map((x) => <div key={x.id} className="text-lg font-semibold">{taskText(x)}</div>) : <div className="text-lg">Отдых</div>}
            </div>
          ))}
        </div>
        <div className="mt-auto pt-6">
          <button type="button" className="btn btn-main h-16 w-full text-xl" onClick={() => change(S.startEmom)}>Старт</button>
          <button type="button" className="btn mt-2 w-full border-transparent bg-transparent text-dim" onClick={() => change(S.skipStep)}>Пропустить финишер</button>
        </div>
      </div>
    )

  return (
    <div className="card-in flex flex-1 flex-col gap-4 pt-4">
      {status === 'running' ? (
        <>
          <Ring ratio={secondsLeft / 60} pulse={secondsLeft <= 3} size={230}>
            <span className="text-dim">Минута {minute + 1}/{block.minutes}</span>
            <Digits value={String(secondsLeft)} className="glow-cyan text-7xl" />
          </Ring>
          <div className="text-center" aria-live="polite">
            {tasksFor(minute).length ? (
              tasksFor(minute).map((t) => <div key={t.id} className="font-display text-2xl leading-snug font-bold">{taskText(t)}</div>)
            ) : (
              <div className="font-display text-2xl font-bold">Отдых</div>
            )}
          </div>
        </>
      ) : (
        <div className="py-6 text-center">
          <h1 className="font-display glow-acid text-3xl font-bold">EMOM закончен</h1>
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
                className={`btn gap-1 px-1 ${r === 'done' ? 'border-acid/60 text-acid' : r === 'missed' ? 'border-danger/60 text-danger' : ''} ${i === marked ? 'ring-2 ring-cyan' : ''}`}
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
          <button type="button" className="btn btn-main mt-4 h-16 w-full text-xl" onClick={() => change(S.skipStep)}>Дальше</button>
        ) : (
          <button type="button" className="btn mt-2 w-full border-transparent bg-transparent text-dim" onClick={() => change(S.skipStep)}>Закончить EMOM раньше</button>
        )}
      </div>
    </div>
  )
}
