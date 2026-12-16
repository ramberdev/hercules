import type { ExerciseType } from '../types'

/** plural(5, ['день', 'дня', 'дней']) → 'дней' */
export const plural = (n: number, [one, few, many]: readonly [string, string, string]): string => {
  const a = Math.abs(n)
  if (!Number.isInteger(a)) return few
  const d = a % 10
  const h = a % 100
  if (d === 1 && h !== 11) return one
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few
  return many
}

export const num = (n: number, digits = 1): string => n.toLocaleString('ru-RU', { maximumFractionDigits: digits })

/** Число со знаком и настоящим минусом. */
export const signed = (n: number, digits = 1): string => {
  const r = Number(n.toFixed(digits))
  return r === 0 ? '0' : `${r > 0 ? '+' : '−'}${num(Math.abs(r), digits)}`
}

export const unit = (type: ExerciseType): string =>
  type === 'time' ? 'с' : type === 'reps_per_side' ? 'на сторону' : 'повт.'

export const range = (min: number, max: number): string => (min === max ? `${min}` : `${min}–${max}`)
export const weightLabel = (kg: number): string => (kg > 0 ? `${num(kg, 2)} кг` : 'свой вес')
