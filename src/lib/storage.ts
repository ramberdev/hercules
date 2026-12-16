import type { AppData, Settings } from '../types'
import { isDateKey } from './date'
import { defaultProgram } from './program'

export const STORAGE_KEY = 'neon-gym'
export const CURRENT_VERSION = 1

export const defaultSettings = (): Settings => ({
  trainingDays: [1, 3, 5],
  stepsMin: 8000,
  stepsGoal: 10000,
  startWeight: 120,
  loseKg: 10,
  sound: true,
  vibration: true,
})

export const defaultData = (): AppData => ({
  version: CURRENT_VERSION,
  program: defaultProgram(),
  settings: defaultSettings(),
  workouts: [],
  weights: {},
  steps: {},
  active: null,
})

type Json = Record<string, unknown>

/** migrations[n] переводит данные версии n в n + 1. При смене схемы добавить сюда шаг и поднять CURRENT_VERSION. */
const migrations: Record<number, (d: Json) => Json> = {}

/* Проверка структуры без внешних библиотек: каждая функция бросает ошибку с путём до поля. */
class Invalid extends Error {}
type Check = (v: unknown, path: string) => void
const fail = (path: string, what: string): never => {
  throw new Invalid(`${path}: ${what}`)
}
const number = (min = 0, max = Number.MAX_SAFE_INTEGER, int = false): Check => (v, p) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v)))
    fail(p, 'ожидалось число в допустимых пределах')
}
const string: Check = (v, p) => void (typeof v === 'string' || fail(p, 'ожидалась строка'))
const bool: Check = (v, p) => void (typeof v === 'boolean' || fail(p, 'ожидалось да/нет'))
const oneOf = (...xs: unknown[]): Check => (v, p) => void (xs.includes(v) || fail(p, 'недопустимое значение'))
const nullable = (c: Check): Check => (v, p) => void (v === null || c(v, p))
const array = (c: Check, min = 0): Check => (v, p) => {
  if (!Array.isArray(v) || v.length < min) return fail(p, 'ожидался список')
  v.forEach((x, i) => c(x, `${p}[${i}]`))
}
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const object = (shape: Record<string, Check>): Check => (v, p) => {
  if (!isObject(v)) return fail(p, 'ожидался объект')
  for (const k in shape) shape[k](v[k], p ? `${p}.${k}` : k)
}
const dict = (c: Check, keyOk: (k: string) => boolean = () => true): Check => (v, p) => {
  if (!isObject(v)) return fail(p, 'ожидался объект')
  for (const k in v) {
    if (!keyOk(k)) fail(`${p}.${k}`, 'неверная дата')
    c(v[k], `${p}.${k}`)
  }
}

const count = number(0, 1e6, true)
const weight = number(0, 1000)
const type = oneOf('reps', 'reps_per_side', 'time')
const workoutId = oneOf('A', 'B')
const rir = nullable(oneOf('easy', 'ok', 'fail'))
const minute = nullable(oneOf('done', 'missed'))
const date: Check = (v, p) => void (isDateKey(v) || fail(p, 'неверная дата'))

const variant = object({ id: string, name: string, type, weight, min: count, max: count })
const exercise = object({ id: string, family: string, restSec: count, toReserve: bool, ladder: array(variant, 1), variantId: string })
const tasks = array(object({ id: string, name: string, reps: count, weight }))
const circuit = object({ id: string, name: string, rounds: number(1, 100, true), restSec: count, exercises: array(exercise) })
const emom = object({ id: string, name: string, minutes: number(1, 180, true), odd: tasks, even: tasks })
const block: Check = (v, p) => {
  if (!isObject(v)) return fail(p, 'ожидался объект')
  if (v.kind === 'circuit') circuit(v, p)
  else if (v.kind === 'emom') emom(v, p)
  else fail(`${p}.kind`, 'неизвестный тип блока')
}
const blocks = array(block)
const pos = object({ block: count, round: count, ex: count })
const time = number()

const appData = object({
  version: oneOf(CURRENT_VERSION),
  program: object({ A: blocks, B: blocks }),
  settings: object({
    trainingDays: array(number(0, 6, true)), stepsMin: count, stepsGoal: number(1, 1e6, true),
    startWeight: number(20, 500), loseKg: number(0.1, 300), sound: bool, vibration: bool,
  }),
  workouts: array(
    object({
      id: string, workoutId, date, startedAt: time, finishedAt: time, durationSec: number(),
      exercises: array(
        object({
          exerciseId: string, family: string, variantId: string, name: string, type, weight,
          min: count, max: count, rounds: count, restSec: count, sets: array(object({ value: count, rir })),
        }),
      ),
      emoms: array(object({ name: string, odd: tasks, even: tasks, results: array(minute) })),
    }),
  ),
  weights: dict(number(20, 500), isDateKey),
  steps: dict(count, isDateKey),
  active: nullable((v, p) => {
    object({
      id: string, workoutId, startedAt: time, pausedAt: nullable(time), pausedTotal: number(), lastSeen: time,
      blocks: array(block, 1), pos, phase: oneOf('work', 'rest', 'done'),
      rest: nullable(object({ endAt: number(), total: number(1) })),
      stopwatch: object({ startAt: nullable(number()), acc: number() }),
      sets: array(object({ pos, value: count, rir })),
      emoms: dict(object({ startAt: nullable(number()), results: array(minute) })),
    })(v, p)
    const s = v as NonNullable<AppData['active']>
    const b = s.blocks[s.pos.block]
    if (!b || (b.kind === 'circuit' && !b.exercises[s.pos.ex])) fail(`${p}.pos`, 'позиция вне программы')
  }),
})

export type ParseResult = { ok: true; data: AppData } | { ok: false; error: string }

export const parseData = (text: string): ParseResult => {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'Файл не похож на JSON' }
  }
  if (!isObject(raw) || typeof raw.version !== 'number') return { ok: false, error: 'Это не файл NEON GYM' }
  if (raw.version > CURRENT_VERSION)
    return { ok: false, error: 'Файл создан в более новой версии приложения. Обнови приложение и попробуй снова' }
  try {
    let d = raw
    while ((d.version as number) < CURRENT_VERSION) {
      const step = migrations[d.version as number]
      if (!step) return { ok: false, error: `Неизвестная версия данных: ${d.version}` }
      d = step(d)
    }
    appData(d, '')
    return { ok: true, data: d as unknown as AppData }
  } catch (e) {
    return { ok: false, error: `Файл повреждён. ${e instanceof Invalid ? e.message : 'Неизвестная ошибка'}` }
  }
}

export const serialize = (d: AppData) => JSON.stringify(d)

export const loadData = (store: Storage): AppData => {
  const text = store.getItem(STORAGE_KEY)
  if (text === null) return defaultData()
  const res = parseData(text)
  if (res.ok) return res.data
  // Не теряем нечитаемые данные: откладываем копию, прежде чем начать с чистого листа.
  try {
    store.setItem(`${STORAGE_KEY}-backup`, text)
  } catch {
    /* места нет, копию сохранить не удалось */
  }
  return defaultData()
}
