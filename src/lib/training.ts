import type {
  Block, CircuitBlock, CompletedWorkout, Exercise, LoggedEmom, LoggedExercise, Muscle, Program, Rir, Variant, WorkoutId,
} from '../types'
import { plural } from './format'
import { familyNoun } from './program'

export const byTime = (workouts: CompletedWorkout[]) => [...workouts].sort((a, b) => a.startedAt - b.startedAt)

/** Следующая тренировка противоположна последней выполненной; пропуски ничего не ломают. */
export const nextWorkoutId = (workouts: CompletedWorkout[]): WorkoutId =>
  byTime(workouts).at(-1)?.workoutId === 'A' ? 'B' : 'A'

export const currentVariant = (ex: Exercise): Variant =>
  ex.ladder.find((v) => v.id === ex.variantId) ?? ex.ladder[0]

export const nextVariant = (ex: Exercise): Variant | null =>
  ex.ladder[ex.ladder.findIndex((v) => v.id === currentVariant(ex).id) + 1] ?? null

export const workSets = (log: Pick<LoggedExercise, 'sets'>) => log.sets.filter((s) => s.kind === 'work')

/** Выполнения этого упражнения в текущем варианте и весе, от старых к новым. */
export const sameVariantLogs = (workouts: CompletedWorkout[], ex: Exercise): LoggedExercise[] => {
  const v = currentVariant(ex)
  return byTime(workouts).flatMap((w) =>
    w.exercises.filter(
      (e) => e.exerciseId === ex.id && e.variantId === v.id && e.weight === v.weight && e.type === v.type && workSets(e).length > 0,
    ),
  )
}

/** Последнее выполнение упражнения в любом варианте. */
export const lastLog = (workouts: CompletedWorkout[], exerciseId: string): LoggedExercise | null =>
  byTime(workouts).flatMap((w) => w.exercises.filter((e) => e.exerciseId === exerciseId && workSets(e).length > 0)).at(-1) ?? null

export type Goal =
  | { kind: 'range'; from: number; to: number }
  | { kind: 'reps'; from: number; to: number }
  | { kind: 'harder'; next: Variant; from: number; to: number }
  | { kind: 'less-rest'; from: number; to: number }

const hitMaxEverywhere = (log: LoggedExercise, max: number) => {
  const sets = workSets(log)
  return sets.length >= log.rounds && sets.every((s) => s.value >= max)
}

/** Цель на подход с индексом round: +1–2 повтора (или +5–10 с) к прошлому разу, не выше верха диапазона. */
export const goalFor = (workouts: CompletedWorkout[], ex: Exercise, round: number): Goal => {
  const v = currentVariant(ex)
  const last = sameVariantLogs(workouts, ex).at(-1)
  if (!last) return { kind: 'range', from: v.min, to: v.max }
  if (hitMaxEverywhere(last, v.max)) {
    const next = nextVariant(ex)
    return next ? { kind: 'harder', next, from: v.max, to: v.max } : { kind: 'less-rest', from: v.max, to: v.max }
  }
  const sets = workSets(last)
  const prev = sets[Math.min(round, sets.length - 1)].value
  const step = v.type === 'time' ? 5 : 1
  return { kind: 'reps', from: Math.min(prev + step, v.max), to: Math.min(prev + 2 * step, v.max) }
}

/** Чем заполнить строку таблицы: вес прошлого раза для этого же подхода и нижняя граница цели. */
export const suggestSet = (workouts: CompletedWorkout[], ex: Exercise, round: number) => {
  const last = sameVariantLogs(workouts, ex).at(-1)
  const sets = last ? workSets(last) : []
  return {
    weight: sets[Math.min(round, sets.length - 1)]?.weight ?? currentVariant(ex).weight,
    value: goalFor(workouts, ex, round).from,
  }
}

export type Advice = { kind: 'harder'; next: Variant } | { kind: 'less-rest'; restSec: number } | null
const MIN_REST = 30

/**
 * Пора усложнять, если три последних выполнения подряд прошли легко:
 * больше половины подходов «Легко» либо верх диапазона во всех подходах.
 */
export const adviceFor = (workouts: CompletedWorkout[], ex: Exercise, blockRest: number): Advice => {
  const next = nextVariant(ex)
  let logs = sameVariantLogs(workouts, ex)
  // Когда лестница закончилась, сокращаем отдых и считаем серию заново для нового отдыха.
  if (!next) logs = logs.filter((l) => l.restSec === blockRest)
  const recent = logs.slice(-3)
  const { max } = currentVariant(ex)
  const isEasy = (l: LoggedExercise) => {
    const sets = workSets(l)
    return sets.filter((s) => s.rir === 'easy').length * 2 > sets.length || hitMaxEverywhere(l, max)
  }
  if (recent.length < 3 || !recent.every(isEasy)) return null
  if (next) return { kind: 'harder', next }
  return blockRest > MIN_REST ? { kind: 'less-rest', restSec: Math.max(MIN_REST, blockRest - 15) } : null
}

/* ── Объём ─────────────────────────────────────────── */

export interface Volume {
  kg: number
  bodyweightReps: number
}

const sides = (type: LoggedExercise['type']) => (type === 'reps_per_side' ? 2 : 1)

export const emomTasksAt = (e: Pick<LoggedEmom, 'odd' | 'even'>, minuteIndex: number) =>
  minuteIndex % 2 === 0 ? e.odd : e.even

export const workoutVolume = (w: Pick<CompletedWorkout, 'exercises' | 'emoms'>): Volume => {
  const vol: Volume = { kg: 0, bodyweightReps: 0 }
  const add = (weight: number, reps: number) => {
    if (weight > 0) vol.kg += weight * reps
    else vol.bodyweightReps += reps
  }
  for (const e of w.exercises) {
    if (e.type === 'time') continue
    // Разминка в тоннаж не входит, дроп-сеты входят.
    for (const s of e.sets) if (s.kind !== 'warmup') add(s.weight, s.value * sides(e.type))
  }
  for (const e of w.emoms)
    e.results.forEach((r, i) => {
      if (r === 'done') emomTasksAt(e, i).forEach((t) => add(t.weight, t.reps))
    })
  return vol
}

/* ── Рекорды ───────────────────────────────────────── */

export interface RecordEntry {
  key: string
  family: string
  name: string
  type: LoggedExercise['type']
  weight: number
  value: number
  date: string
}

type RecordSource = Pick<LoggedExercise, 'family' | 'variantId' | 'type'>
export const recordKey = (e: RecordSource, weight: number) => [e.family, e.variantId, weight, e.type].join('|')

/** Лучший подход по каждому варианту упражнения. */
export const personalRecords = (workouts: CompletedWorkout[]): RecordEntry[] => {
  const best = new Map<string, RecordEntry>()
  for (const w of byTime(workouts))
    for (const e of w.exercises)
      for (const s of e.sets) {
        if (s.kind === 'warmup') continue
        const key = recordKey(e, s.weight)
        const value = s.value
        if (value > (best.get(key)?.value ?? 0))
          best.set(key, { key, family: e.family, name: e.name, type: e.type, weight: s.weight, value, date: w.date })
      }
  return [...best.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'))
}

/** Рекорды, побитые внутри интервала дат. Первый результат варианта — точка отсчёта, а не рекорд. */
export const recordsBroken = (workouts: CompletedWorkout[], from: string, to: string): RecordEntry[] => {
  const before = new Map<string, number>()
  const broken = new Map<string, RecordEntry>()
  for (const w of byTime(workouts)) {
    const tops = new Map<string, { e: LoggedExercise; weight: number; value: number }>()
    for (const e of w.exercises)
      for (const s of e.sets) {
        if (s.kind === 'warmup') continue
        const key = recordKey(e, s.weight)
        if (s.value > (tops.get(key)?.value ?? 0)) tops.set(key, { e, weight: s.weight, value: s.value })
      }
    for (const [key, { e, weight, value }] of tops) {
      const prev = before.get(key)
      if (prev === undefined || value > prev) before.set(key, value)
      if (prev !== undefined && value > prev && w.date >= from && w.date <= to)
        broken.set(key, { key, family: e.family, name: e.name, type: e.type, weight, value, date: w.date })
    }
  }
  return [...broken.values()]
}

/** Побит ли рекорд подходом прямо сейчас: сравнение с историей и подходами текущей тренировки. */
export const isNewRecord = (
  workouts: CompletedWorkout[], e: RecordSource, weight: number, value: number, sessionBest: number,
): boolean => {
  const prev = personalRecords(workouts).find((r) => r.key === recordKey(e, weight))
  return prev !== undefined && value > prev.value && value > sessionBest
}

export const recordText = (family: string, name: string, type: LoggedExercise['type'], value: number): string => {
  if (type === 'time') return `${value} с — ${name}`
  const noun = familyNoun(family)
  const side = type === 'reps_per_side' ? ' на сторону' : ''
  return noun ? `${value} ${plural(value, noun)}${side}` : `${value} повт.${side} — ${name}`
}

/** Уточнение к тексту рекорда. null, если название уже есть в самом тексте. */
export const recordDetail = (family: string, name: string, type: LoggedExercise['type']): string | null =>
  type !== 'time' && familyNoun(family) ? name : null

export const RIR_LABEL: Record<Rir, string> = { easy: 'Легко', ok: 'Норм', fail: 'До отказа' }

/* ── Мышцы ─────────────────────────────────────────── */

export const MUSCLE_LABEL: Record<Muscle, string> = {
  legs: 'Ноги', glutes: 'Ягодицы и задняя поверхность', chest: 'Грудь', back: 'Спина', shoulders: 'Плечи', arms: 'Руки', core: 'Кор и хват',
}
export const MUSCLE_IDS = Object.keys(MUSCLE_LABEL) as Muscle[]

/** Рабочие подходы по группам мышц. */
export const setsByMuscle = (workouts: CompletedWorkout[]): Record<Muscle, number> => {
  const out = Object.fromEntries(MUSCLE_IDS.map((m) => [m, 0])) as Record<Muscle, number>
  for (const w of workouts) for (const e of w.exercises) out[e.muscle] += workSets(e).length
  return out
}

/* ── Правки программы ──────────────────────────────── */

export const mapExercise = (program: Program, exerciseId: string, fn: (e: Exercise) => Exercise): Program => {
  const inBlocks = (blocks: Block[]) =>
    blocks.map((b) =>
      b.kind === 'circuit' ? { ...b, exercises: b.exercises.map((e) => (e.id === exerciseId ? fn(e) : e)) } : b,
    )
  return { A: inBlocks(program.A), B: inBlocks(program.B) }
}

export const mapBlock = (program: Program, blockId: string, fn: (b: Block) => Block): Program => ({
  A: program.A.map((b) => (b.id === blockId ? fn(b) : b)),
  B: program.B.map((b) => (b.id === blockId ? fn(b) : b)),
})

/** Сдвигает упражнение на шаг; на краю блока переносит его в соседний блок с кругами. */
export const moveExercise = (blocks: Block[], exerciseId: string, dir: -1 | 1): Block[] => {
  const out = blocks.map((b) => (b.kind === 'circuit' ? { ...b, exercises: [...b.exercises] } : b))
  const circuits = out.filter((b): b is CircuitBlock => b.kind === 'circuit')
  const bi = circuits.findIndex((b) => b.exercises.some((e) => e.id === exerciseId))
  if (bi < 0) return blocks
  const list = circuits[bi].exercises
  const i = list.findIndex((e) => e.id === exerciseId)
  const target = i + dir
  if (target >= 0 && target < list.length) {
    ;[list[i], list[target]] = [list[target], list[i]]
    return out
  }
  const neighbour = circuits[bi + dir]
  if (!neighbour) return blocks
  const [moved] = list.splice(i, 1)
  if (dir < 0) neighbour.exercises.push(moved)
  else neighbour.exercises.unshift(moved)
  return out
}
