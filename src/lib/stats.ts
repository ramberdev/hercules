import type { CompletedWorkout, Settings } from '../types'
import { addDays, dayNumber, weekday, weekStart } from './date'
import { recordsBroken } from './training'

type ByDate = Record<string, number>

/** Серия подряд до сегодня. Если сегодня ещё не выполнено, серия считается по вчера. */
export const streak = (isActive: (key: string) => boolean, today: string): number => {
  let day = isActive(today) ? today : addDays(today, -1)
  let n = 0
  while (isActive(day)) {
    n++
    day = addDays(day, -1)
  }
  return n
}

export const stepsStreak = (steps: ByDate, min: number, today: string) =>
  streak((d) => (steps[d] ?? 0) >= min && (steps[d] ?? 0) > 0, today)

/* ── Тепловая карта ────────────────────────────────── */

export interface HeatCell {
  date: string
  /** 2 = тренировка, 1 = норма шагов, 0 = ничего */
  level: 0 | 1 | 2
  steps: number
  workouts: number
  future: boolean
}

const workoutCounts = (workouts: CompletedWorkout[]) => {
  const m = new Map<string, number>()
  for (const w of workouts) m.set(w.date, (m.get(w.date) ?? 0) + 1)
  return m
}

/** Столбцы-недели с понедельника, последняя — текущая. */
export const heatmap = (
  workouts: CompletedWorkout[], steps: ByDate, stepsMin: number, today: string, weeks = 16,
): HeatCell[][] => {
  const counts = workoutCounts(workouts)
  const start = addDays(weekStart(today), -7 * (weeks - 1))
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(start, w * 7 + d)
      const n = counts.get(date) ?? 0
      const s = steps[date] ?? 0
      return { date, steps: s, workouts: n, future: date > today, level: n > 0 ? 2 : s > 0 && s >= stepsMin ? 1 : 0 }
    }),
  )
}

export const activeStreak = (workouts: CompletedWorkout[], steps: ByDate, stepsMin: number, today: string) => {
  const counts = workoutCounts(workouts)
  return streak((d) => counts.has(d) || ((steps[d] ?? 0) > 0 && (steps[d] ?? 0) >= stepsMin), today)
}

/* ── Вес ───────────────────────────────────────────── */

export interface WeightPoint {
  date: string
  day: number
  kg: number
  avg: number
}

/** Точки с 7-дневным скользящим средним (по календарным дням, а не по числу записей). */
export const weightSeries = (weights: ByDate): WeightPoint[] => {
  const points = Object.keys(weights).sort().map((date) => ({ date, day: dayNumber(date), kg: weights[date] }))
  return points.map((p) => {
    const window = points.filter((q) => q.day <= p.day && q.day > p.day - 7)
    return { ...p, avg: window.reduce((sum, q) => sum + q.kg, 0) / window.length }
  })
}

export const latestWeight = (weights: ByDate): number | null => {
  const last = Object.keys(weights).sort().at(-1)
  return last ? weights[last] : null
}

/** кг/нед: наклон линейной регрессии за 3 недели. null, если данных меньше чем на неделю. */
export const weightPace = (weights: ByDate, today: string): number | null => {
  const end = dayNumber(today)
  const pts = weightSeries(weights).filter((p) => p.day <= end && p.day > end - 21)
  if (pts.length < 2 || pts.at(-1)!.day - pts[0].day < 6) return null
  const mx = pts.reduce((s, p) => s + p.day, 0) / pts.length
  const my = pts.reduce((s, p) => s + p.kg, 0) / pts.length
  const cov = pts.reduce((s, p) => s + (p.day - mx) * (p.kg - my), 0)
  const dev = pts.reduce((s, p) => s + (p.day - mx) ** 2, 0)
  return (cov / dev) * 7
}

export const weightProgress = (weights: ByDate, s: Pick<Settings, 'startWeight' | 'loseKg'>) => {
  const current = latestWeight(weights) ?? s.startWeight
  const lost = s.startWeight - current
  return { current, lost, goal: s.startWeight - s.loseKg, ratio: Math.min(1, Math.max(0, lost / s.loseKg)) }
}

/* ── Неделя ────────────────────────────────────────── */

export const weekSummary = (
  data: { workouts: CompletedWorkout[]; steps: ByDate; weights: ByDate; settings: Pick<Settings, 'trainingDays'> },
  today: string,
) => {
  const from = weekStart(today)
  const to = addDays(from, 6)
  const inWeek = (d: string) => d >= from && d <= to
  const stepDays = Object.entries(data.steps).filter(([d, n]) => inWeek(d) && n > 0)
  const dates = Object.keys(data.weights).sort()
  const thisWeek = dates.filter(inWeek)
  // База — последнее взвешивание до недели, а без него первое на этой неделе.
  const base = dates.filter((d) => d < from).at(-1) ?? thisWeek[0]
  const last = thisWeek.at(-1)
  return {
    from,
    to,
    workouts: data.workouts.filter((w) => inWeek(w.date)).length,
    planned: data.settings.trainingDays.length,
    avgSteps: stepDays.length ? Math.round(stepDays.reduce((s, [, n]) => s + n, 0) / stepDays.length) : null,
    weightChange: last && base && last !== base ? data.weights[last] - data.weights[base] : null,
    records: recordsBroken(data.workouts, from, to),
  }
}

/** Ближайший тренировочный день после сегодня. */
export const nextTrainingDay = (trainingDays: number[], today: string): string | null => {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, i)
    if (trainingDays.includes(weekday(d))) return d
  }
  return null
}
