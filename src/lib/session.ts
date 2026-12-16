import type {
  ActiveSession, Block, CircuitBlock, CompletedWorkout, EmomState, Exercise, LoggedExercise, MinuteResult, Position,
  Program, Rir, WorkoutId,
} from '../types'
import { toKey } from './date'
import { currentVariant } from './training'

/**
 * Машина состояний тренировки. Все таймеры хранятся в «активных» мс (время без пауз),
 * поэтому пауза, блокировка экрана и перезагрузка не сбивают отсчёт.
 */

/** Если приложение было закрыто дольше, тренировка считается поставленной на паузу. */
const STALE_MS = 10 * 60_000

const isEmpty = (b: Block) =>
  b.kind === 'circuit' ? b.exercises.length === 0 || b.rounds < 1 : b.minutes < 1 || b.odd.length + b.even.length === 0

export const hasContent = (blocks: Block[]) => blocks.some((b) => !isEmpty(b))

export const activeMs = (s: ActiveSession, now: number) =>
  Math.max(0, (s.pausedAt ?? now) - s.startedAt - s.pausedTotal)

export const startSession = (program: Program, workoutId: WorkoutId, now: number, id: string): ActiveSession => ({
  id,
  workoutId,
  startedAt: now,
  pausedAt: null,
  pausedTotal: 0,
  lastSeen: now,
  blocks: structuredClone(program[workoutId].filter((b) => !isEmpty(b))),
  pos: { block: 0, round: 0, ex: 0 },
  phase: 'work',
  rest: null,
  stopwatch: { startAt: null, acc: 0 },
  sets: [],
  emoms: {},
})

export const pause = (s: ActiveSession, now: number): ActiveSession => (s.pausedAt ? s : { ...s, pausedAt: now })

export const resume = (s: ActiveSession, now: number): ActiveSession =>
  s.pausedAt ? { ...s, pausedAt: null, pausedTotal: s.pausedTotal + (now - s.pausedAt), lastSeen: now } : s

export const restoreAfterReload = (s: ActiveSession, now: number): ActiveSession =>
  !s.pausedAt && now - s.lastSeen > STALE_MS ? pause(s, s.lastSeen) : s

export const currentExercise = (s: ActiveSession): Exercise | null => {
  const b = s.blocks[s.pos.block]
  return b?.kind === 'circuit' ? (b.exercises[s.pos.ex] ?? null) : null
}

/** Следующая позиция и отдых перед ней. null = тренировка закончена. */
export const nextStep = (blocks: Block[], pos: Position): { pos: Position; restSec: number } | null => {
  const b = blocks[pos.block]
  if (b.kind === 'circuit') {
    if (pos.ex + 1 < b.exercises.length)
      return { pos: { ...pos, ex: pos.ex + 1 }, restSec: b.exercises[pos.ex].restSec }
    if (pos.round + 1 < b.rounds) return { pos: { ...pos, round: pos.round + 1, ex: 0 }, restSec: b.restSec }
  }
  if (pos.block + 1 >= blocks.length) return null
  return { pos: { block: pos.block + 1, round: 0, ex: 0 }, restSec: b.kind === 'circuit' ? b.restSec : 60 }
}

const advance = (s: ActiveSession, now: number): ActiveSession => {
  const step = nextStep(s.blocks, s.pos)
  const base = { ...s, stopwatch: { startAt: null, acc: 0 }, rest: null }
  if (!step) return { ...base, phase: 'done' }
  if (step.restSec <= 0) return { ...base, pos: step.pos, phase: 'work' }
  const total = step.restSec * 1000
  return { ...base, pos: step.pos, phase: 'rest', rest: { endAt: activeMs(s, now) + total, total } }
}

export const logSet = (s: ActiveSession, value: number, now: number): ActiveSession =>
  s.phase === 'work' && currentExercise(s)
    ? advance({ ...s, sets: [...s.sets, { pos: s.pos, value, rir: null }] }, now)
    : s

/** Пропустить подход или закончить EMOM: идём дальше, ничего не записывая. */
export const skipStep = (s: ActiveSession, now: number): ActiveSession => (s.phase === 'work' ? advance(s, now) : s)

export const rateLastSet = (s: ActiveSession, rir: Rir): ActiveSession =>
  s.sets.length ? { ...s, sets: s.sets.map((x, i) => (i === s.sets.length - 1 ? { ...x, rir } : x)) } : s

export const undoLastSet = (s: ActiveSession): ActiveSession => {
  const last = s.sets.at(-1)
  return last
    ? { ...s, sets: s.sets.slice(0, -1), pos: last.pos, phase: 'work', rest: null, stopwatch: { startAt: null, acc: 0 } }
    : s
}

/* ── Отдых ─────────────────────────────────────────── */

export const restLeftMs = (s: ActiveSession, now: number) => 
  s.rest ? Math.min(s.rest.total, Math.max(0, s.rest.endAt - activeMs(s, now))) : 0

export const extendRest = (s: ActiveSession, sec: number): ActiveSession =>
  s.rest ? { ...s, rest: { endAt: s.rest.endAt + sec * 1000, total: s.rest.total + sec * 1000 } } : s

export const endRest = (s: ActiveSession): ActiveSession =>
  s.phase === 'rest' ? { ...s, phase: 'work', rest: null } : s

/* ── Секундомер ────────────────────────────────────── */

export const stopwatchMs = (s: ActiveSession, now: number) =>
  s.stopwatch.acc + (s.stopwatch.startAt === null ? 0 : Math.max(0, activeMs(s, now) - s.stopwatch.startAt))

export const toggleStopwatch = (s: ActiveSession, now: number): ActiveSession => ({
  ...s,
  stopwatch:
    s.stopwatch.startAt === null
      ? { startAt: activeMs(s, now), acc: s.stopwatch.acc }
      : { startAt: null, acc: stopwatchMs(s, now) },
})

export const setStopwatch = (s: ActiveSession, sec: number): ActiveSession => ({
  ...s,
  stopwatch: { startAt: null, acc: sec * 1000 },
})

/* ── EMOM ──────────────────────────────────────────── */

export const emomState = (s: ActiveSession, blockId: string): EmomState =>
  s.emoms[blockId] ?? { startAt: null, results: [] }

export const startEmom = (s: ActiveSession, now: number): ActiveSession => {
  const b = s.blocks[s.pos.block]
  if (b.kind !== 'emom') return s
  const state: EmomState = { startAt: activeMs(s, now), results: Array<MinuteResult>(b.minutes).fill(null) }
  return { ...s, emoms: { ...s.emoms, [b.id]: state } }
}

export const emomClock = (s: ActiveSession, blockId: string, minutes: number, now: number) => {
  const { startAt } = emomState(s, blockId)
  if (startAt === null) return { status: 'ready' as const, minute: 0, secondsLeft: 60 }
  // now с экрана может отставать от момента старта на один тик.
  const ms = Math.max(0, activeMs(s, now) - startAt)
  if (ms >= minutes * 60_000) return { status: 'over' as const, minute: minutes - 1, secondsLeft: 0 }
  return { status: 'running' as const, minute: Math.floor(ms / 60_000), secondsLeft: Math.ceil((60_000 - (ms % 60_000)) / 1000) }
}

export const markMinute = (s: ActiveSession, blockId: string, minute: number, result: MinuteResult): ActiveSession => {
  const st = emomState(s, blockId)
  return { ...s, emoms: { ...s.emoms, [blockId]: { ...st, results: st.results.map((r, i) => (i === minute ? result : r)) } } }
}

/* ── Правка упражнения на ходу и завершение ────────── */

export const mapSessionExercise = (s: ActiveSession, exerciseId: string, fn: (e: Exercise) => Exercise): ActiveSession => ({
  ...s,
  blocks: s.blocks.map((b) =>
    b.kind === 'circuit' ? { ...b, exercises: b.exercises.map((e) => (e.id === exerciseId ? fn(e) : e)) } : b,
  ),
})

export const setsOf = (s: ActiveSession, block: number, ex: number) =>
  s.sets.filter((x) => x.pos.block === block && x.pos.ex === ex)

export const logExercise = (b: CircuitBlock, e: Exercise, sets: LoggedExercise['sets']): LoggedExercise => {
  const v = currentVariant(e)
  return {
    exerciseId: e.id, family: e.family, variantId: v.id, name: v.name, type: v.type, weight: v.weight,
    min: v.min, max: v.max, rounds: b.rounds, restSec: b.restSec, sets,
  }
}

export const isBlank = (s: ActiveSession) =>
  s.sets.length === 0 && Object.values(s.emoms).every((e) => e.results.every((r) => r === null))

export const finishSession = (s: ActiveSession, now: number): CompletedWorkout => ({
  id: s.id,
  workoutId: s.workoutId,
  date: toKey(new Date(s.startedAt)),
  startedAt: s.startedAt,
  finishedAt: now,
  durationSec: Math.round(activeMs(s, now) / 1000),
  exercises: s.blocks.flatMap((b, bi) =>
    b.kind === 'circuit'
      ? b.exercises
          .map((e, ei) => logExercise(b, e, setsOf(s, bi, ei).map(({ value, rir }) => ({ value, rir }))))
          .filter((e) => e.sets.length > 0)
      : [],
  ),
  emoms: s.blocks.flatMap((b) => {
    const st = s.emoms[b.id]
    return b.kind === 'emom' && st?.results.some((r) => r !== null)
      ? [{ name: b.name, odd: b.odd, even: b.even, results: st.results }]
      : []
  }),
})
