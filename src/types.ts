export type ExerciseType = 'reps' | 'reps_per_side' | 'time'
export type Rir = 'easy' | 'ok' | 'fail'
export type SetKind = 'work' | 'warmup' | 'drop'
export type Muscle = 'legs' | 'glutes' | 'chest' | 'back' | 'shoulders' | 'arms' | 'core'

export type Mechanic = 'compound' | 'isolation'
export type Equipment = 'none' | 'bar' | 'band' | 'dumbbell' | 'barbell' | 'kettlebell' | 'machine' | 'cable'

/** Упражнение, которое пользователь добавил сам. */
export interface CustomExercise {
  id: string
  name: string
  muscle: Muscle
  /** целевая мышца внутри группы */
  target: string
  mechanic: Mechanic
  equipment: Equipment
  type: ExerciseType
}

export interface LibraryExercise extends CustomExercise {
  /** английское название: по нему тоже можно искать */
  en: string
  /** ключ рекордов */
  family: string
}

/** Ступень лестницы сложности: полное описание того, что и как выполняется. */
export interface Variant {
  id: string
  name: string
  type: ExerciseType
  /** кг для расчёта объёма, 0 = собственный вес */
  weight: number
  /** целевой диапазон: повторы или секунды */
  min: number
  max: number
}

export interface Exercise {
  id: string
  /** общий ключ для рекордов: одно движение в разных тренировках считается вместе */
  family: string
  muscle: Muscle
  /** отдых после упражнения внутри круга, сек */
  restSec: number
  /** «до запаса 1–2» */
  toReserve: boolean
  /** от лёгкого к сложному */
  ladder: Variant[]
  variantId: string
}

export interface CircuitBlock {
  kind: 'circuit'
  id: string
  name: string
  rounds: number
  /** отдых после круга, сек */
  restSec: number
  exercises: Exercise[]
}

export interface EmomTask {
  id: string
  name: string
  reps: number
  weight: number
}

export interface EmomBlock {
  kind: 'emom'
  id: string
  name: string
  minutes: number
  odd: EmomTask[]
  even: EmomTask[]
}

export type Block = CircuitBlock | EmomBlock

/** Тренировка, которую собрал пользователь. */
export interface Plan {
  id: string
  name: string
  blocks: Block[]
  archived: boolean
  createdAt: number
}

export interface LoggedSet {
  kind: SetKind
  weight: number
  value: number
  rir: Rir | null
}

/** Снимок упражнения на момент выполнения: не зависит от правок программы. */
export interface LoggedExercise {
  exerciseId: string
  family: string
  muscle: Muscle
  variantId: string
  name: string
  type: ExerciseType
  weight: number
  min: number
  max: number
  rounds: number
  restSec: number
  sets: LoggedSet[]
}

export type MinuteResult = 'done' | 'missed' | null

export interface LoggedEmom {
  name: string
  odd: EmomTask[]
  even: EmomTask[]
  results: MinuteResult[]
}

export interface CompletedWorkout {
  id: string
  /** id тренировки; сама она может быть уже удалена */
  workoutId: string
  /** название на момент начала */
  name: string
  /** локальная дата начала, YYYY-MM-DD */
  date: string
  startedAt: number
  finishedAt: number
  durationSec: number
  exercises: LoggedExercise[]
  emoms: LoggedEmom[]
  note: string
}

/** Строка таблицы подходов в идущей тренировке. */
export interface SessionRow extends LoggedSet {
  id: number
  done: boolean
}

export interface EmomState {
  /** активное время старта, мс; null = ещё не начат */
  startAt: number | null
  results: MinuteResult[]
  closed: boolean
}

export interface ActiveSession {
  id: string
  /** id тренировки; сама она может быть уже удалена */
  workoutId: string
  /** название на момент начала */
  name: string
  startedAt: number
  /** момент постановки на паузу или null */
  pausedAt: number | null
  pausedTotal: number
  lastSeen: number
  blocks: Block[]
  /** id упражнения → строки таблицы */
  rows: Record<string, SessionRow[]>
  /** время окончания отдыха в «активных» мс, поэтому пауза замораживает его сама */
  rest: { endAt: number; total: number } | null
  stopwatch: { exerciseId: string; rowId: number; startAt: number } | null
  emoms: Record<string, EmomState>
  note: string
}

/** Ночь записывается на дату пробуждения. Время в формате ЧЧ:ММ. */
export interface Sleep {
  bed: string
  wake: string
  wakeups: number
}

export type ActivityKind = 'walk' | 'treadmill' | 'run' | 'bike' | 'swim' | 'football' | 'yoga' | 'other'
export interface Activity {
  id: string
  date: string
  kind: ActivityKind
  minutes: number
}

export type MeasureId = 'neck' | 'chest' | 'biceps' | 'waist' | 'hips' | 'thigh' | 'calf'

export type Theme = 'auto' | 'light' | 'dark'

export interface Settings {
  /** 0 = воскресенье … 6 = суббота */
  trainingDays: number[]
  stepsMin: number
  stepsGoal: number
  startWeight: number
  loseKg: number
  /** какие части цели по весу человек ещё не указал: до этого числа выше ничего не значат */
  unset?: ('startWeight' | 'loseKg')[]
  sleepGoalMin: number
  activityGoalMin: number
  waterGoalMl: number
  theme: Theme
  sound: boolean
  vibration: boolean
  /** вес грифа и блины, которые есть в зале, кг */
  barKg: number
  plates: number[]
}

/** Счёт друга за неделю: приходит по ссылке, которую он прислал. */
export interface Friend {
  id: string
  name: string
  /** понедельник недели */
  week: string
  workouts: number
  kg: number
  records: number
}

export interface AppData {
  version: 4
  plans: Plan[]
  /** свои упражнения */
  custom: CustomExercise[]
  settings: Settings
  workouts: CompletedWorkout[]
  /** дата → кг */
  weights: Record<string, number>
  /** дата → шаги */
  steps: Record<string, number>
  /** обхват → дата → см */
  measures: Record<MeasureId, Record<string, number>>
  sleep: Record<string, Sleep>
  activities: Activity[]
  /** дата → мл */
  water: Record<string, number>
  /** id упражнения → заметка */
  exerciseNotes: Record<string, string>
  friends: Friend[]
  active: ActiveSession | null
}
