import type { AppData, Block, CompletedWorkout, CustomExercise, EmomTask, Exercise, ExerciseType, Friend, LibraryExercise, Plan } from '../types'
import { decode, encode } from './cloud'
import { isDateKey, weekStart } from './date'
import { asLibrary, EQUIPMENT_IDS, LIBRARY, MUSCLE_IDS, TARGETS, toPlanExercise } from './library'
import { currentVariant, lastLog, recordsBroken, workoutVolume, workSets } from './training'

/**
 * Обмен через ссылку на бота, без сервера: всё содержимое лежит в параметре startapp.
 * Там разрешены только A–Z a–z 0–9 _ - и до 512 знаков, поэтому запись короткая и сжатая.
 */
export const BOT_LINK = 'https://t.me/herculesgym_bot?startapp='
export const LINK_MAX = 512

const TYPES: ExerciseType[] = ['reps', 'reps_per_side', 'time']
const pack = async (kind: 'p' | 's', data: unknown) =>
  `${kind}${(await encode(JSON.stringify(data))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`

/* ── Тренировка ────────────────────────────────────── */

const packExercise = (e: Exercise, custom: CustomExercise[]) => {
  const v = currentVariant(e)
  const own = custom.find((c) => c.id === v.id)
  const who = LIBRARY.some((x) => x.id === v.id) ? v.id : [
    v.name, MUSCLE_IDS.indexOf(own?.muscle ?? e.muscle), own ? TARGETS[own.muscle].indexOf(own.target) : 0,
    own?.mechanic === 'isolation' ? 1 : 0, EQUIPMENT_IDS.indexOf(own?.equipment ?? (v.weight > 0 ? 'dumbbell' : 'none')), TYPES.indexOf(v.type),
  ]
  return [who, v.min, v.max, v.weight]
}
const packTasks = (list: EmomTask[]) => list.map((t) => [t.name, t.reps, t.weight])

/** null, если тренировка не помещается в ссылку. */
export const planLink = async (p: Plan, custom: CustomExercise[]): Promise<string | null> => {
  const code = await pack('p', [p.name, ...p.blocks.map((b) =>
    b.kind === 'circuit' ? [b.rounds, b.restSec, b.exercises.map((e) => packExercise(e, custom))] : [b.minutes, packTasks(b.odd), packTasks(b.even), 0])])
  return code.length <= LINK_MAX ? BOT_LINK + code : null
}

interface SharedExercise { base: LibraryExercise; own: boolean; min: number; max: number; weight: number }
type SharedBlock =
  | { kind: 'circuit'; rounds: number; restSec: number; exercises: SharedExercise[] }
  | { kind: 'emom'; minutes: number; odd: Omit<EmomTask, 'id'>[]; even: Omit<EmomTask, 'id'>[] }
export interface SharedPlan { kind: 'plan'; name: string; blocks: SharedBlock[] }
export interface SharedScore { kind: 'score'; friend: Friend }

/* Ссылку мог собрать кто угодно, поэтому каждое поле проверяется: испорченная запись не даст открыть все данные. */
const list = (v: unknown, max = 60): unknown[] => {
  if (!Array.isArray(v) || v.length > max) throw new Error('список')
  return v
}
const int = (v: unknown, min: number, max: number) => {
  if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) throw new Error('число')
  return v as number
}
const kilos = (v: unknown, max = 1000) => {
  if (typeof v !== 'number' || !(v >= 0 && v <= max)) throw new Error('вес')
  return v
}
const text = (v: unknown, max = 80) => {
  if (typeof v !== 'string' || !v.trim()) throw new Error('текст')
  return v.trim().slice(0, max)
}

const readExercise = (raw: unknown): SharedExercise => {
  const [who, min, max, weight] = list(raw)
  const known = typeof who === 'string' ? LIBRARY.find((e) => e.id === who) : undefined
  const make = (): LibraryExercise => {
    const [name, m, t, mech, eq, type] = list(who)
    const muscle = MUSCLE_IDS[int(m, 0, MUSCLE_IDS.length - 1)]
    return asLibrary({
      id: '', name: text(name), muscle, target: TARGETS[muscle][int(t, 0, TARGETS[muscle].length - 1)], mechanic: mech === 1 ? 'isolation' : 'compound',
      equipment: EQUIPMENT_IDS[int(eq, 0, EQUIPMENT_IDS.length - 1)], type: TYPES[int(type, 0, 2)],
    })
  }
  const low = int(min, 0, 3600)
  return { base: known ?? make(), own: !known, min: low, max: int(max, low, 3600), weight: kilos(weight) }
}
const readTasks = (raw: unknown) => list(raw).map((t) => {
  const [name, reps, weight] = list(t)
  return { name: text(name), reps: int(reps, 0, 1000), weight: kilos(weight) }
})

export const readLink = async (code: string): Promise<SharedPlan | SharedScore | null> => {
  try {
    const packed = code.slice(1).replaceAll('-', '+').replaceAll('_', '/')
    const raw = list(JSON.parse(await decode(packed)))
    if (code[0] === 's') {
      const [id, name, week, workouts, kg, records] = raw
      if (typeof id !== 'string' || !/^[0-9a-z]{1,14}$/.test(id) || !isDateKey(week) || weekStart(week) !== week) return null
      return { kind: 'score', friend: { id, name: text(name, 40), week, workouts: int(workouts, 0, 100), kg: kilos(kg, 1e7), records: int(records, 0, 1000) } }
    }
    if (code[0] !== 'p') return null
    const [name, ...blocks] = raw
    return {
      kind: 'plan', name: text(name),
      blocks: blocks.map((b): SharedBlock => {
        const x = list(b)
        return x.length === 4
          ? { kind: 'emom', minutes: int(x[0], 1, 180), odd: readTasks(x[1]), even: readTasks(x[2]) }
          : { kind: 'circuit', rounds: int(x[0], 1, 100), restSec: int(x[1], 0, 3600), exercises: list(x[2]).map(readExercise) }
      }),
    }
  } catch {
    return null
  }
}

const same = (a: Pick<CustomExercise, 'name' | 'muscle' | 'type'>, b: typeof a) =>
  a.name.toLowerCase() === b.name.toLowerCase() && a.muscle === b.muscle && a.type === b.type

/** Добавляет тренировку друга. Незнакомые упражнения попадают в «Мои», рабочий вес берётся свой, если он уже есть. */
export const addShared = (d: AppData, s: SharedPlan, id: string, uid: () => string, now: number): AppData => {
  const custom = [...d.custom]
  const exercise = ({ base, own, min, max, weight }: SharedExercise): Exercise => {
    let e = base
    if (own) {
      let mine = custom.find((c) => same(c, base))
      if (!mine) {
        const { en: _en, family: _family, ...rest } = base
        custom.push((mine = { ...rest, id: uid() }))
      }
      e = asLibrary(mine)
    }
    const last = lastLog(d.workouts, e.family)
    const mineWeight = last?.variantId === e.id ? Math.max(...workSets(last).map((x) => x.weight)) : weight
    const out = toPlanExercise(e, uid(), mineWeight)
    return { ...out, ladder: [{ ...out.ladder[0], min, max }] }
  }
  const blocks = s.blocks.map((b): Block =>
    b.kind === 'circuit'
      ? { kind: 'circuit', id: uid(), name: '', rounds: b.rounds, restSec: b.restSec, exercises: b.exercises.map(exercise) }
      : { kind: 'emom', id: uid(), name: 'EMOM', minutes: b.minutes, odd: b.odd.map((t) => ({ ...t, id: uid() })), even: b.even.map((t) => ({ ...t, id: uid() })) })
  return { ...d, custom, plans: [...d.plans, { id, name: s.name, blocks, archived: false, createdAt: now }] }
}

/* ── Счёт недели ───────────────────────────────────── */

export const weekScore = (workouts: CompletedWorkout[], today: string) => {
  const week = weekStart(today)
  const mine = workouts.filter((w) => w.date >= week && w.date <= today)
  return {
    week, workouts: mine.length, kg: Math.round(mine.reduce((s, w) => s + workoutVolume(w).kg, 0)),
    records: recordsBroken(workouts, week, today).length,
  }
}

export const scoreLink = async (f: Friend) => BOT_LINK + (await pack('s', [f.id, f.name, f.week, f.workouts, f.kg, f.records]))
