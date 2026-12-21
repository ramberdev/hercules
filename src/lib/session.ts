import type {
  ActiveSession, Block, CircuitBlock, CompletedWorkout, EmomState, Exercise, LoggedExercise, MinuteResult, Plan, Rir,
  SessionRow, SetKind,
} from '../types'
import { toKey } from './date'
import { currentVariant, suggestSet } from './training'

/**
 * Идущая тренировка: таблица подходов по каждому упражнению. Все таймеры хранятся в «активных» мс
 * (время без пауз), поэтому пауза, блокировка экрана и перезагрузка не сбивают отсчёт.
 */

/** Если приложение было закрыто дольше, тренировка считается поставленной на паузу. */
const STALE_MS = 10 * 60_000

const isEmpty = (b: Block) =>
  b.kind === 'circuit' ? b.exercises.length === 0 || b.rounds < 1 : b.minutes < 1 || b.odd.length + b.even.length === 0

export const hasContent = (blocks: Block[]) => blocks.some((b) => !isEmpty(b))

export const activeMs = (s: ActiveSession, now: number) =>
  Math.max(0, (s.pausedAt ?? now) - s.startedAt - s.pausedTotal)

export const buildRows = (ex: Exercise, rounds: number, workouts: CompletedWorkout[]): SessionRow[] =>
  Array.from({ length: rounds }, (_, i) => ({
    id: i, kind: 'work', ...suggestSet(workouts, ex, i), rir: null, done: false,
  }))

export const startSession = (
  plan: Pick<Plan, 'id' | 'name' | 'blocks'>, workouts: CompletedWorkout[], now: number, id: string,
): ActiveSession => {
  const blocks = structuredClone(plan.blocks.filter((b) => !isEmpty(b)))
  const rows: ActiveSession['rows'] = {}
  for (const b of blocks)
    if (b.kind === 'circuit') for (const e of b.exercises) rows[e.id] = buildRows(e, b.rounds, workouts)
  return {
    id, workoutId: plan.id, name: plan.name, startedAt: now, pausedAt: null, pausedTotal: 0, lastSeen: now, blocks, rows,
    rest: null, stopwatch: null, emoms: {}, note: '',
  }
}

export const pause = (s: ActiveSession, now: number): ActiveSession => (s.pausedAt ? s : { ...s, pausedAt: now })

export const resume = (s: ActiveSession, now: number): ActiveSession =>
  s.pausedAt ? { ...s, pausedAt: null, pausedTotal: s.pausedTotal + (now - s.pausedAt), lastSeen: now } : s

export const restoreAfterReload = (s: ActiveSession, now: number): ActiveSession =>
  !s.pausedAt && now - s.lastSeen > STALE_MS ? pause(s, s.lastSeen) : s

/* ── Таблица подходов ──────────────────────────────── */

const circuits = (s: ActiveSession) => s.blocks.filter((b): b is CircuitBlock => b.kind === 'circuit')

const setRows = (s: ActiveSession, exerciseId: string, fn: (rows: SessionRow[]) => SessionRow[]): ActiveSession => ({
  ...s, rows: { ...s.rows, [exerciseId]: fn(s.rows[exerciseId] ?? []) },
})

export const patchRow = (s: ActiveSession, exerciseId: string, rowId: number, patch: Partial<SessionRow>): ActiveSession =>
  setRows(s, exerciseId, (rows) => rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)))

/** Результат выбора на барабане. Новый вес переходит и на следующие невыполненные подходы с тем же прежним весом. */
export const setRow = (s: ActiveSession, exerciseId: string, rowId: number, weight: number, value: number): ActiveSession =>
  setRows(s, exerciseId, (rows) => {
    const at = rows.findIndex((r) => r.id === rowId)
    const old = rows[at]
    return rows.map((r, i) =>
      i === at ? { ...r, weight, value }
      : i > at && !r.done && r.kind === old?.kind && r.weight === old.weight ? { ...r, weight } : r,
    )
  })

const roundRow = (rows: SessionRow[], round: number) => rows.filter((r) => r.kind === 'work')[round]

/** Отдых после отмеченной строки: внутри суперсета его нет, после полного круга действует отдых блока. */
export const restAfter = (s: ActiveSession, exerciseId: string, rowId: number): number => {
  const block = circuits(s).find((b) => b.exercises.some((e) => e.id === exerciseId))
  const rows = s.rows[exerciseId] ?? []
  const i = rows.findIndex((r) => r.id === rowId)
  if (!block || i < 0 || rows[i].kind === 'warmup') return 0
  // Дроп-сет делается сразу после подхода.
  if (rows[i + 1]?.kind === 'drop' && !rows[i + 1].done) return 0
  const round = rows.slice(0, i + 1).filter((r) => r.kind === 'work').length - 1
  const roundDone = block.exercises.every((e) => roundRow(s.rows[e.id] ?? [], round)?.done !== false)
  return roundDone ? block.restSec : (block.exercises.find((e) => e.id === exerciseId)?.restSec ?? 0)
}

export const completeRow = (s: ActiveSession, exerciseId: string, rowId: number, now: number): ActiveSession => {
  const stopped = s.stopwatch?.exerciseId === exerciseId && s.stopwatch.rowId === rowId ? stopStopwatch(s, now) : s
  const next = patchRow(stopped, exerciseId, rowId, { done: true })
  const sec = isComplete(next) ? 0 : restAfter(next, exerciseId, rowId)
  return { ...next, rest: sec > 0 ? { endAt: activeMs(s, now) + sec * 1000, total: sec * 1000 } : null }
}

export const reopenRow = (s: ActiveSession, exerciseId: string, rowId: number): ActiveSession => ({
  ...patchRow(s, exerciseId, rowId, { done: false, rir: null }), rest: null,
})

export const rateRow = (s: ActiveSession, exerciseId: string, rowId: number, rir: Rir) => patchRow(s, exerciseId, rowId, { rir })

const half = (kg: number) => Math.round(kg) / 2

/** Разминка встаёт перед рабочими подходами, дроп-сет — после последней строки, оба с половиной веса. */
export const addRow = (s: ActiveSession, exerciseId: string, kind: SetKind): ActiveSession =>
  setRows(s, exerciseId, (rows) => {
    const id = Math.max(-1, ...rows.map((r) => r.id)) + 1
    const sample = (kind === 'warmup' ? rows.find((r) => r.kind === 'work') : rows.at(-1)) ?? { weight: 0, value: 10 }
    const weight = kind === 'work' ? sample.weight : half(sample.weight)
    const row: SessionRow = { id, kind, weight, value: sample.value, rir: null, done: false }
    if (kind !== 'warmup') return [...rows, row]
    const at = rows.findIndex((r) => r.kind !== 'warmup')
    return rows.toSpliced(at < 0 ? rows.length : at, 0, row)
  })

export const removeRow = (s: ActiveSession, exerciseId: string, rowId: number): ActiveSession => ({
  ...setRows(s, exerciseId, (rows) => rows.filter((r) => r.id !== rowId)),
  stopwatch: s.stopwatch?.exerciseId === exerciseId && s.stopwatch.rowId === rowId ? null : s.stopwatch,
})

/** Следующая неотмеченная строка в порядке суперсета: по кругам, внутри круга по упражнениям. */
export const nextRow = (s: ActiveSession): { exerciseId: string; rowId: number } | null => {
  for (const b of circuits(s)) {
    const open = b.exercises.flatMap((e, order) => {
      let round = -1
      return (s.rows[e.id] ?? []).flatMap((r) => {
        if (r.kind === 'work') round++
        return r.done ? [] : [{ exerciseId: e.id, rowId: r.id, round, order }]
      })
    })
    if (open.length) {
      const { exerciseId, rowId } = open.sort((a, c) => a.round - c.round || a.order - c.order)[0]
      return { exerciseId, rowId }
    }
  }
  return null
}

export const sessionProgress = (s: ActiveSession) => {
  const rows = Object.values(s.rows).flat().filter((r) => r.kind !== 'warmup')
  const emoms = s.blocks.filter((b) => b.kind === 'emom')
  return {
    done: rows.filter((r) => r.done).length + emoms.filter((b) => s.emoms[b.id]?.closed).length,
    total: rows.length + emoms.length,
  }
}

export const isComplete = (s: ActiveSession) => {
  const p = sessionProgress(s)
  return p.done === p.total
}

/* ── Отдых ─────────────────────────────────────────── */

export const restLeftMs = (s: ActiveSession, now: number) =>
  s.rest ? Math.min(s.rest.total, Math.max(0, s.rest.endAt - activeMs(s, now))) : 0

export const extendRest = (s: ActiveSession, sec: number): ActiveSession =>
  s.rest ? { ...s, rest: { endAt: s.rest.endAt + sec * 1000, total: s.rest.total + sec * 1000 } } : s

export const endRest = (s: ActiveSession): ActiveSession => ({ ...s, rest: null })

/* ── Секундомер ────────────────────────────────────── */

export const stopwatchSec = (s: ActiveSession, now: number) =>
  s.stopwatch ? Math.max(0, Math.floor((activeMs(s, now) - s.stopwatch.startAt) / 1000)) : 0

export const startStopwatch = (s: ActiveSession, exerciseId: string, rowId: number, now: number): ActiveSession => ({
  ...s, rest: null, stopwatch: { exerciseId, rowId, startAt: activeMs(s, now) },
})

export const stopStopwatch = (s: ActiveSession, now: number): ActiveSession =>
  s.stopwatch
    ? { ...patchRow(s, s.stopwatch.exerciseId, s.stopwatch.rowId, { value: stopwatchSec(s, now) }), stopwatch: null }
    : s

/* ── EMOM ──────────────────────────────────────────── */

export const emomState = (s: ActiveSession, blockId: string): EmomState =>
  s.emoms[blockId] ?? { startAt: null, results: [], closed: false }

export const startEmom = (s: ActiveSession, blockId: string, now: number): ActiveSession => {
  const b = s.blocks.find((x) => x.id === blockId)
  if (b?.kind !== 'emom') return s
  const state: EmomState = { startAt: activeMs(s, now), results: Array<MinuteResult>(b.minutes).fill(null), closed: false }
  return { ...s, rest: null, emoms: { ...s.emoms, [b.id]: state } }
}

export const closeEmom = (s: ActiveSession, blockId: string): ActiveSession => ({
  ...s, emoms: { ...s.emoms, [blockId]: { ...emomState(s, blockId), closed: true } },
})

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

/** Меняет упражнение в снимке тренировки и заново заполняет строки. Начатое упражнение не трогает. */
export const changeSessionExercise = (
  s: ActiveSession, exerciseId: string, fn: (e: Exercise) => Exercise, workouts: CompletedWorkout[],
): ActiveSession => {
  if (s.rows[exerciseId]?.some((r) => r.done)) return s
  let rows = s.rows
  const blocks = s.blocks.map((b) =>
    b.kind === 'circuit'
      ? {
          ...b,
          exercises: b.exercises.map((e) => {
            if (e.id !== exerciseId) return e
            const next = fn(e)
            rows = { ...rows, [e.id]: buildRows(next, b.rounds, workouts) }
            return next
          }),
        }
      : b,
  )
  return { ...s, blocks, rows }
}

export const logExercise = (b: CircuitBlock, e: Exercise, sets: LoggedExercise['sets']): LoggedExercise => {
  const v = currentVariant(e)
  return {
    exerciseId: e.id, family: e.family, muscle: e.muscle, variantId: v.id, name: v.name, type: v.type, weight: v.weight,
    min: v.min, max: v.max, rounds: b.rounds, restSec: b.restSec, sets,
  }
}

export const isBlank = (s: ActiveSession) =>
  Object.values(s.rows).every((rows) => rows.every((r) => !r.done)) &&
  Object.values(s.emoms).every((e) => e.results.every((r) => r === null))

export const finishSession = (s: ActiveSession, now: number): CompletedWorkout => ({
  id: s.id,
  workoutId: s.workoutId,
  name: s.name,
  date: toKey(new Date(s.startedAt)),
  startedAt: s.startedAt,
  finishedAt: now,
  durationSec: Math.round(activeMs(s, now) / 1000),
  exercises: circuits(s).flatMap((b) =>
    b.exercises
      .map((e) => logExercise(b, e, (s.rows[e.id] ?? []).filter((r) => r.done).map(({ kind, weight, value, rir }) => ({ kind, weight, value, rir }))))
      .filter((e) => e.sets.length > 0),
  ),
  emoms: s.blocks.flatMap((b) => {
    const st = s.emoms[b.id]
    return b.kind === 'emom' && st?.results.some((r) => r !== null)
      ? [{ name: b.name, odd: b.odd, even: b.even, results: st.results }]
      : []
  }),
  note: s.note.trim(),
})
