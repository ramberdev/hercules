import type { CompletedWorkout, Exercise, LoggedEmom, LoggedExercise, LoggedSet, Muscle, Rir, Variant } from '../types'
import { plural } from './format'
import { MUSCLE_IDS } from './library'
import { familyNoun } from './program'

export const byTime = (workouts: CompletedWorkout[]) => [...workouts].sort((a, b) => a.startedAt - b.startedAt)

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
      (e) => e.family === ex.family && e.variantId === v.id && e.weight === v.weight && e.type === v.type && workSets(e).length > 0,
    ),
  )
}

/** Последнее выполнение упражнения в любом варианте. */
export const lastLog = (workouts: CompletedWorkout[], family: string): LoggedExercise | null =>
  byTime(workouts).flatMap((w) => w.exercises.filter((e) => e.family === family && workSets(e).length > 0)).at(-1) ?? null

export type Goal =
  | { kind: 'range'; from: number; to: number }
  | { kind: 'reps'; from: number; to: number }
  | { kind: 'harder'; next: Variant; from: number; to: number }
  | { kind: 'heavier'; weight: number; from: number; to: number }
  | { kind: 'less-rest'; from: number; to: number }

/** Шаг прибавки: мелкие веса растут по килограмму, остальные по 2,5. */
const heavierThan = (kg: number) => kg + (kg < 10 ? 1 : 2.5)

/** Следующий вес. null, если упражнение без веса или у него есть варианты сложнее. */
const nextWeight = (ex: Exercise, last: LoggedExercise): number | null => {
  const top = Math.max(0, ...workSets(last).map((s) => s.weight))
  return ex.ladder.length === 1 && top > 0 ? heavierThan(top) : null
}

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
    if (next) return { kind: 'harder', next, from: v.max, to: v.max }
    const weight = nextWeight(ex, last)
    return weight ? { kind: 'heavier', weight, from: v.max, to: v.max } : { kind: 'less-rest', from: v.max, to: v.max }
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

export type Advice = { kind: 'harder'; next: Variant } | { kind: 'heavier'; weight: number } | { kind: 'less-rest'; restSec: number } | null
const MIN_REST = 30

/**
 * Пора усложнять, если три последних выполнения подряд прошли легко:
 * больше половины подходов «Легко» либо верх диапазона во всех подходах.
 */
export const adviceFor = (workouts: CompletedWorkout[], ex: Exercise, blockRest: number): Advice => {
  const next = nextVariant(ex)
  let logs = sameVariantLogs(workouts, ex)
  // Когда лестница закончилась, сокращаем отдых и считаем серию заново для нового отдыха.
  const canAddWeight = ex.ladder.length === 1 && logs.some((l) => workSets(l).some((s) => s.weight > 0))
  if (!next && !canAddWeight) logs = logs.filter((l) => l.restSec === blockRest)
  const recent = logs.slice(-3)
  const { max } = currentVariant(ex)
  const isEasy = (l: LoggedExercise) => {
    const sets = workSets(l)
    return sets.filter((s) => s.rir === 'easy').length * 2 > sets.length || hitMaxEverywhere(l, max)
  }
  if (recent.length < 3 || !recent.every(isEasy)) return null
  if (next) return { kind: 'harder', next }
  const weight = nextWeight(ex, recent[2])
  if (weight) return { kind: 'heavier', weight }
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

/* ── История упражнения ────────────────────────────── */

/** Расчётный максимум на раз по формуле Эпли. После 12 повторов она сильно врёт, поэтому null. */
export const oneRepMax = (weight: number, reps: number): number | null =>
  weight <= 0 || reps < 1 || reps > 12 ? null : reps === 1 ? weight : weight * (1 + reps / 30)

export interface HistoryEntry {
  id: string
  date: string
  sets: LoggedSet[]
  /** лучшие за тренировку, без разминки */
  weight: number
  value: number
  max: number | null
  note: string
}

/** Все выполнения варианта упражнения, от старых к новым. */
export const exerciseHistory = (workouts: CompletedWorkout[], variantId: string): HistoryEntry[] =>
  byTime(workouts).flatMap((w) => {
    const logs = w.exercises.filter((e) => e.variantId === variantId)
    const sets = logs.flatMap((e) => e.sets)
    const real = sets.filter((s) => s.kind !== 'warmup')
    if (!real.length) return []
    const maxes = logs[0].type === 'time' ? [] : real.map((s) => oneRepMax(s.weight, s.value)).filter((n) => n !== null)
    return [{
      id: w.id, date: w.date, sets, weight: Math.max(...real.map((s) => s.weight)), value: Math.max(...real.map((s) => s.value)),
      max: maxes.length ? Math.max(...maxes) : null, note: w.note,
    }]
  })

/* ── Мышцы ─────────────────────────────────────────── */

/** Рабочие подходы по группам мышц. */
export const setsByMuscle = (workouts: CompletedWorkout[]): Record<Muscle, number> => {
  const out = Object.fromEntries(MUSCLE_IDS.map((m) => [m, 0])) as Record<Muscle, number>
  for (const w of workouts) for (const e of w.exercises) out[e.muscle] += workSets(e).length
  return out
}
