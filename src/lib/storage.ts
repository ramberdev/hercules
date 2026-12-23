import type { AppData, Settings } from '../types'
import { isDateKey } from './date'
import { familyMuscle } from './program'
import { ACTIVITIES, MEASURE_IDS } from './health'
import { accountId } from './telegram'
import { EQUIPMENT_IDS, MUSCLE_IDS } from './library'

/** Ключ остался от прежнего названия приложения: иначе сохранённые записи потеряются. В Telegram у каждого аккаунта свой. */
export const STORAGE_KEY = `neon-gym${accountId && `-tg${accountId}`}`
export const CURRENT_VERSION = 4

export const defaultSettings = (): Settings => ({
  trainingDays: [],
  stepsMin: 8000,
  stepsGoal: 10000,
  startWeight: 120,
  loseKg: 10,
  unset: ['startWeight', 'loseKg'],
  sleepGoalMin: 480,
  activityGoalMin: 30,
  waterGoalMl: 2500,
  theme: 'auto',
  sound: true,
  vibration: true,
  barKg: 20,
  plates: [25, 20, 15, 10, 5, 2.5, 1.25],
})

const emptyMeasures = () => Object.fromEntries(MEASURE_IDS.map((m) => [m, {}])) as AppData['measures']

export const defaultData = (): AppData => ({
  version: CURRENT_VERSION,
  plans: [],
  custom: [],
  settings: defaultSettings(),
  workouts: [],
  weights: {},
  steps: {},
  measures: emptyMeasures(),
  sleep: {},
  activities: [],
  water: {},
  exerciseNotes: {},
  friends: [],
  active: null,
})

type Json = Record<string, unknown>

/** migrations[n] переводит данные версии n в n + 1. При смене схемы добавить сюда шаг и поднять CURRENT_VERSION. */
const migrations: Record<number, (d: Json) => Json> = { 1: fromV1, 2: fromV2, 3: fromV3 }

/** v1 → v2: у подходов появились свой вес и вид, у упражнений мышечная группа; добавились сон, замеры, активности, вода. */
function fromV1(d: any): Json {
  const withMuscle = (e: any) => ({ ...e, muscle: familyMuscle(e.family) })
  const blocks = (list: any[]) => list.map((b) => (b.kind === 'circuit' ? { ...b, exercises: b.exercises.map(withMuscle) } : b))
  const { plans: _plans, custom: _custom, ...fresh } = defaultData()
  return {
    ...fresh,
    ...d,
    version: 2,
    program: { A: blocks(d.program.A), B: blocks(d.program.B) },
    settings: { ...fresh.settings, unset: [], ...d.settings },
    workouts: d.workouts.map((w: any) => ({
      ...w,
      exercises: w.exercises.map((e: any) => ({ ...withMuscle(e), sets: e.sets.map((x: any) => ({ kind: 'work', weight: e.weight, ...x })) })),
    })),
    active: d.active && activeFromV1(d.active, blocks(d.active.blocks)),
  }
}

/** Названия заданий EMOM были в родительном падеже («12 махов гантелью»), теперь это «12 × Махи гантелью». */
const TASK_NAMES: Record<string, string> = {
  'махов гантелью': 'Махи гантелью', 'гоблет-приседаний': 'Гоблет-присед', отжиманий: 'Отжимания', повторов: 'Повторы',
}

/** v2 → v3: вместо пары A и B любое число своих тренировок. Прежние две уходят в архив, чтобы правки не пропали. */
function fromV2({ program, ...d }: any): Json {
  const tasks = (list: any[]) => list.map((t) => ({ ...t, name: TASK_NAMES[t.name] ?? t.name }))
  const emom = (e: any) => ({ ...e, odd: tasks(e.odd), even: tasks(e.even) })
  const blocks = (list: any[]) => list.map((b) => (b.kind === 'emom' ? emom(b) : b))
  const title = (id: string) => `Тренировка ${id}`
  return {
    ...d,
    version: 3,
    plans: ['A', 'B'].map((id) => ({ id, name: title(id), blocks: blocks(program[id]), archived: true, createdAt: 0 })),
    custom: [],
    settings: { ...d.settings, theme: 'auto' },
    workouts: d.workouts.map((w: any) => ({ ...w, name: title(w.workoutId), emoms: w.emoms.map(emom) })),
    active: d.active && { ...d.active, name: title(d.active.workoutId), blocks: blocks(d.active.blocks) },
  }
}

/** v3 → v4: заметки, счёт друзей, гриф и блины. */
function fromV3(d: any): Json {
  const { barKg, plates } = defaultSettings()
  return {
    ...d, version: 4, exerciseNotes: {}, friends: [],
    settings: { ...d.settings, barKg, plates },
    workouts: d.workouts.map((w: any) => ({ ...w, note: '' })),
    active: d.active && { ...d.active, note: '' },
  }
}

/** Незаконченная тренировка v1 шла по одному подходу: переносим сделанное в таблицу. */
function activeFromV1(a: any, blocks: any[]): Json {
  const rows: Json = {}
  blocks.forEach((b, bi) => {
    if (b.kind !== 'circuit') return
    b.exercises.forEach((e: any, ei: number) => {
      const v = e.ladder.find((x: any) => x.id === e.variantId) ?? e.ladder[0]
      rows[e.id] = Array.from({ length: b.rounds }, (_, id) => {
        const set = a.sets.find((x: any) => x.pos.block === bi && x.pos.ex === ei && x.pos.round === id)
        return { id, kind: 'work', weight: v.weight, value: set?.value ?? v.min, rir: set?.rir ?? null, done: !!set }
      })
    })
  })
  const emoms = Object.fromEntries(Object.entries<any>(a.emoms).map(([k, v]) => [k, { ...v, closed: a.phase === 'done' }]))
  const { id, workoutId, startedAt, pausedAt, pausedTotal, lastSeen } = a
  return { id, workoutId, startedAt, pausedAt, pausedTotal, lastSeen, blocks, rows, rest: null, stopwatch: null, emoms }
}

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
const kind = oneOf('work', 'warmup', 'drop')
const muscle = oneOf(...MUSCLE_IDS)
const hhmm: Check = (v, p) => void ((typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) || fail(p, 'ожидалось время ЧЧ:ММ'))
const rir = nullable(oneOf('easy', 'ok', 'fail'))
const minute = nullable(oneOf('done', 'missed'))
const date: Check = (v, p) => void (isDateKey(v) || fail(p, 'неверная дата'))

const variant = object({ id: string, name: string, type, weight, min: count, max: count })
const exercise = object({ id: string, family: string, muscle, restSec: count, toReserve: bool, ladder: array(variant, 1), variantId: string })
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
const mechanic = oneOf('compound', 'isolation')
const equipment = oneOf(...EQUIPMENT_IDS)
const time = number()

const appData = object({
  version: oneOf(CURRENT_VERSION),
  plans: array(object({ id: string, name: string, blocks, archived: bool, createdAt: number() })),
  custom: array(object({ id: string, name: string, muscle, target: string, mechanic, equipment, type })),
  settings: object({
    trainingDays: array(number(0, 6, true)), stepsMin: count, stepsGoal: number(1, 1e6, true),
    startWeight: number(20, 500), loseKg: number(0.1, 300),
    sleepGoalMin: number(60, 1200, true), activityGoalMin: number(1, 1440, true), waterGoalMl: number(100, 20_000, true),
    theme: oneOf('auto', 'light', 'dark'), sound: bool, vibration: bool,
    barKg: number(0, 100), plates: array(number(0.25, 100)),
  }),
  workouts: array(
    object({
      id: string, workoutId: string, name: string, date, startedAt: time, finishedAt: time, durationSec: number(),
      exercises: array(
        object({
          exerciseId: string, family: string, muscle, variantId: string, name: string, type, weight,
          min: count, max: count, rounds: count, restSec: count, sets: array(object({ kind, weight, value: count, rir })),
        }),
      ),
      emoms: array(object({ name: string, odd: tasks, even: tasks, results: array(minute) })), note: string,
    }),
  ),
  weights: dict(number(20, 500), isDateKey),
  steps: dict(count, isDateKey),
  measures: object(Object.fromEntries(MEASURE_IDS.map((m) => [m, dict(number(1, 400), isDateKey)]))),
  sleep: dict(object({ bed: hhmm, wake: hhmm, wakeups: count }), isDateKey),
  activities: array(object({ id: string, date, kind: oneOf(...Object.keys(ACTIVITIES)), minutes: number(1, 1440, true) })),
  water: dict(count, isDateKey),
  exerciseNotes: dict(string),
  friends: array(object({ id: string, name: string, week: date, workouts: count, kg: number(), records: count })),
  active: nullable((v, p) => {
    object({
      id: string, workoutId: string, name: string, startedAt: time, pausedAt: nullable(time), pausedTotal: number(), lastSeen: time,
      blocks: array(block, 1),
      rows: dict(array(object({ id: count, kind, weight, value: count, rir, done: bool }))),
      rest: nullable(object({ endAt: number(), total: number(1) })),
      stopwatch: nullable(object({ exerciseId: string, rowId: count, startAt: number() })),
      emoms: dict(object({ startAt: nullable(number()), results: array(minute), closed: bool })), note: string,
    })(v, p)
  }),
})

/** Фото лежат отдельно от остальных данных, но в файл экспорта попадают вместе с ними. */
export interface PhotoFile {
  date: string
  src: string
}
const photoList = array(object({ date, src: (v, p) => void ((typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v)) || fail(p, 'ожидалось изображение')) }))

export type ParseResult = { ok: true; data: AppData; photos: PhotoFile[] } | { ok: false; error: string }

export const parseData = (text: string): ParseResult => {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'Файл не похож на JSON' }
  }
  if (!isObject(raw) || typeof raw.version !== 'number') return { ok: false, error: 'Это не файл Hercules' }
  if (raw.version > CURRENT_VERSION)
    return { ok: false, error: 'Файл создан в более новой версии приложения. Обнови приложение и попробуй снова' }
  try {
    let d = raw
    while ((d.version as number) < CURRENT_VERSION) {
      const step = migrations[d.version as number]
      if (!step) return { ok: false, error: `Неизвестная версия данных: ${d.version}` }
      d = step(d)
    }
    const { photos = [], ...rest } = d
    appData(rest, '')
    photoList(photos, 'photos')
    return { ok: true, data: rest as unknown as AppData, photos: photos as PhotoFile[] }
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
