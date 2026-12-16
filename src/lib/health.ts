import type { Activity, ActivityKind, AppData, MeasureId, Sleep } from '../types'
import { addDays } from './date'
import { num, plural, signed } from './format'
import { latestWeight, weightPace } from './stats'
import { setsByMuscle, workoutVolume } from './training'

/* ── Сон ───────────────────────────────────────────── */

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export const sleepMinutes = (s: Sleep) => (toMin(s.wake) - toMin(s.bed) + 1440) % 1440

export const formatMinutes = (min: number) => {
  const m = Math.abs(Math.round(min))
  const h = Math.floor(m / 60)
  return h ? `${h} ч${m % 60 ? ` ${m % 60} мин` : ''}` : `${m} мин`
}

export interface SleepPart {
  label: string
  detail: string
  /** 0–1 */
  score: number
  weight: number
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))

/** Балл ночи из 100: длительность, регулярность отбоя, пробуждения. Без прошлых ночей регулярность не учитывается. */
export const sleepScore = (sleep: AppData['sleep'], date: string, goalMin: number): { total: number; parts: SleepPart[] } | null => {
  const night = sleep[date]
  if (!night) return null
  const dur = sleepMinutes(night)
  const parts: SleepPart[] = [
    { label: 'Длительность', detail: formatMinutes(dur), score: clamp(1 - Math.max(0, goalMin - dur) / (goalMin / 2)), weight: 50 },
  ]
  const past = Array.from({ length: 7 }, (_, i) => sleep[addDays(date, -i - 1)]).filter(Boolean)
  if (past.length) {
    // Отсчёт от полудня, чтобы 23:50 и 00:10 были рядом.
    const bed = (s: Sleep) => (toMin(s.bed) - 720 + 1440) % 1440
    const diff = bed(night) - past.reduce((a, s) => a + bed(s), 0) / past.length
    const detail = Math.abs(diff) <= 20 ? 'лёг как обычно' : `лёг ${diff > 0 ? 'позже' : 'раньше'} на ${formatMinutes(diff)}`
    parts.push({ label: 'Режим', detail, score: clamp(1 - (Math.abs(diff) - 20) / 100), weight: 30 })
  }
  parts.push({
    label: 'Пробуждения', detail: night.wakeups ? `${night.wakeups} ${plural(night.wakeups, ['раз', 'раза', 'раз'])}` : 'не просыпался',
    score: clamp(1 - night.wakeups * 0.2), weight: 20,
  })
  const sum = parts.reduce((a, p) => a + p.weight, 0)
  return { total: Math.round((parts.reduce((a, p) => a + p.score * p.weight, 0) / sum) * 100), parts }
}

export const sleepVerdict = (score: number) => (score >= 85 ? 'Отлично' : score >= 70 ? 'Хорошо' : score >= 50 ? 'Средне' : 'Плохо')

/** Недосып (−) или запас (+) в минутах по записанным ночам за 7 дней. null, если записей нет. */
export const sleepBank = (sleep: AppData['sleep'], today: string, goalMin: number): number | null => {
  const nights = Array.from({ length: 7 }, (_, i) => sleep[addDays(today, -i)]).filter(Boolean)
  return nights.length ? nights.reduce((a, s) => a + sleepMinutes(s) - goalMin, 0) : null
}

/* ── Активность ────────────────────────────────────── */

/** met — интенсивность по справочнику; onFoot — движение, которое уже попадает в шаги. */
export const ACTIVITIES: Record<ActivityKind, { label: string; met: number; onFoot?: boolean }> = {
  walk: { label: 'Ходьба', met: 3.5, onFoot: true },
  treadmill: { label: 'Беговая дорожка', met: 4.5, onFoot: true },
  run: { label: 'Бег', met: 8.5, onFoot: true },
  bike: { label: 'Велосипед', met: 7 },
  swim: { label: 'Плавание', met: 6 },
  football: { label: 'Футбол', met: 7 },
  yoga: { label: 'Растяжка и йога', met: 2.8 },
  other: { label: 'Другое', met: 4 },
}
const WORKOUT_MET = 5

export const activityKcal = (a: Pick<Activity, 'kind' | 'minutes'>, kg: number) => Math.round((ACTIVITIES[a.kind].met * kg * a.minutes) / 60)
export const stepsKcal = (steps: number, kg: number) => Math.round(steps * kg * 0.0005)
export const workoutKcal = (sec: number, kg: number) => Math.round((WORKOUT_MET * kg * sec) / 3600)

/** Оценка за день. Прогулка и её шаги — одно движение, поэтому берётся большее из двух, а не сумма. */
export const dayActivity = (d: Pick<AppData, 'workouts' | 'activities' | 'steps' | 'weights' | 'settings'>, date: string) => {
  const kg = latestWeight(d.weights) ?? d.settings.startWeight
  const workouts = d.workouts.filter((w) => w.date === date)
  const activities = d.activities.filter((a) => a.date === date)
  const kcalOf = (list: Activity[]) => list.reduce((s, a) => s + activityKcal(a, kg), 0)
  const foot = activities.filter((a) => ACTIVITIES[a.kind].onFoot)
  const rest = activities.filter((a) => !ACTIVITIES[a.kind].onFoot)
  return {
    workouts,
    activities,
    minutes: Math.round(workouts.reduce((s, w) => s + w.durationSec, 0) / 60 + activities.reduce((s, a) => s + a.minutes, 0)),
    kcal: Math.max(stepsKcal(d.steps[date] ?? 0, kg), kcalOf(foot)) + kcalOf(rest) + workouts.reduce((s, w) => s + workoutKcal(w.durationSec, kg), 0),
  }
}

/* ── Замеры ────────────────────────────────────────── */

export const MEASURES: Record<MeasureId, string> = {
  neck: 'Шея', chest: 'Грудь', biceps: 'Бицепс', waist: 'Талия', hips: 'Бёдра', thigh: 'Бедро', calf: 'Икра',
}
export const MEASURE_IDS = Object.keys(MEASURES) as MeasureId[]

export const lastEntry = (byDate: Record<string, number>) => {
  const dates = Object.keys(byDate).sort()
  const date = dates.at(-1)
  return date ? { date, value: byDate[date], change: byDate[date] - byDate[dates[0]], count: dates.length } : null
}

/* ── Период ────────────────────────────────────────── */

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

export const periodStats = (d: AppData, end: string, days: number) => {
  const from = addDays(end, 1 - days)
  const dates = Array.from({ length: days }, (_, i) => addDays(from, i))
  const inside = (x: string) => x >= from && x <= end
  const workouts = d.workouts.filter((w) => inside(w.date))
  const activities = d.activities.filter((a) => inside(a.date))
  const weights = Object.keys(d.weights).filter(inside).sort()
  return {
    from,
    to: end,
    dates,
    workouts,
    planned: Math.round((d.settings.trainingDays.length * days) / 7),
    sessions: workouts.length + activities.length,
    minutes: dates.reduce((s, x) => s + dayActivity(d, x).minutes, 0),
    avgSteps: average(dates.map((x) => d.steps[x] ?? 0).filter((n) => n > 0)),
    avgSleep: average(dates.filter((x) => d.sleep[x]).map((x) => sleepMinutes(d.sleep[x]))),
    tonnage: workouts.reduce((s, w) => s + workoutVolume(w).kg, 0),
    muscles: setsByMuscle(workouts),
    weightChange: weights.length > 1 ? d.weights[weights.at(-1)!] - d.weights[weights[0]] : null,
  }
}

export interface Insight {
  tone: 'good' | 'warn' | 'info'
  title: string
  text: string
}

/** Выводы по правилам: сравнение периода с предыдущим таким же. Говорит только о том, по чему есть данные. */
export const insights = (d: AppData, today: string, days: number): Insight[] => {
  const cur = periodStats(d, today, days)
  const prev = periodStats(d, addDays(today, -days), days)
  const out: Insight[] = []
  const pct = (a: number, b: number) => Math.round((a / b - 1) * 100)

  if (cur.avgSteps !== null) {
    const { stepsMin } = d.settings
    const enough = cur.avgSteps >= stepsMin
    const diff = prev.avgSteps ? pct(cur.avgSteps, prev.avgSteps) : null
    out.push({
      tone: enough ? 'good' : 'warn',
      title: enough ? 'Шагов достаточно' : 'Шагов меньше минимума',
      text: `В среднем ${num(cur.avgSteps, 0)} в день при минимуме ${num(stepsMin)}.${diff !== null && diff !== 0 ? ` Это на ${Math.abs(diff)} % ${diff > 0 ? 'больше' : 'меньше'}, чем в прошлом периоде.` : ''}`,
    })
  }
  if (prev.tonnage > 0 && cur.tonnage > 0) {
    const diff = pct(cur.tonnage, prev.tonnage)
    out.push({
      tone: diff >= 0 ? 'good' : 'info',
      title: diff > 0 ? 'Тоннаж растёт' : diff < 0 ? 'Тоннаж снизился' : 'Тоннаж не изменился',
      text: `${num(cur.tonnage, 0)} кг против ${num(prev.tonnage, 0)} кг в прошлом периоде (${signed(diff, 0)} %).`,
    })
  }
  // План сравнивается только за полный период записей, иначе новичок сразу получит упрёк.
  if (d.workouts.some((w) => w.date <= cur.from) && cur.planned > 0) {
    const n = cur.workouts.length
    out.push({
      tone: n >= cur.planned ? 'good' : 'warn',
      title: n >= cur.planned ? 'План тренировок выполнен' : 'Тренировок меньше плана',
      text: `${n} из ${cur.planned} ${plural(cur.planned, ['запланированной', 'запланированных', 'запланированных'])}.`,
    })
  }
  if (cur.avgSleep !== null) {
    const lack = d.settings.sleepGoalMin - cur.avgSleep
    out.push({
      tone: lack <= 20 ? 'good' : 'warn',
      title: lack <= 20 ? 'Сна хватает' : 'Сна не хватает',
      text: `В среднем ${formatMinutes(cur.avgSleep)}${lack > 20 ? `, до цели не хватает ${formatMinutes(lack)} за ночь` : ''}.`,
    })
  }
  const pace = weightPace(d.weights, today)
  if (pace !== null) {
    const down = pace < -0.05
    out.push({
      tone: down ? 'good' : 'info',
      title: down ? 'Вес снижается' : pace > 0.05 ? 'Вес растёт' : 'Вес стоит',
      text: `Темп за 3 недели: ${signed(pace, 2)} кг в неделю.`,
    })
  }
  return out
}
