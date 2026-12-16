export type ExerciseType = 'reps' | 'reps_per_side' | 'time'
export type WorkoutId = 'A' | 'B'
export type Rir = 'easy' | 'ok' | 'fail'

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
  /** общий ключ для рекордов: одно движение в A и B считается вместе */
  family: string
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
export type Program = Record<WorkoutId, Block[]>

export interface LoggedSet {
  value: number
  rir: Rir | null
}

/** Снимок упражнения на момент выполнения: не зависит от правок программы. */
export interface LoggedExercise {
  exerciseId: string
  family: string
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
  workoutId: WorkoutId
  /** локальная дата начала, YYYY-MM-DD */
  date: string
  startedAt: number
  finishedAt: number
  durationSec: number
  exercises: LoggedExercise[]
  emoms: LoggedEmom[]
}

export interface Position {
  block: number
  round: number
  ex: number
}

export interface SessionSet extends LoggedSet {
  pos: Position
}

export interface EmomState {
  /** активное время старта, мс; null = ещё не начат */
  startAt: number | null
  results: MinuteResult[]
}

export interface ActiveSession {
  id: string
  workoutId: WorkoutId
  startedAt: number
  /** момент постановки на паузу или null */
  pausedAt: number | null
  pausedTotal: number
  lastSeen: number
  blocks: Block[]
  pos: Position
  phase: 'work' | 'rest' | 'done'
  /** время окончания отдыха в «активных» мс, поэтому пауза замораживает его сама */
  rest: { endAt: number; total: number } | null
  stopwatch: { startAt: number | null; acc: number }
  sets: SessionSet[]
  emoms: Record<string, EmomState>
}

export interface Settings {
  /** 0 = воскресенье … 6 = суббота */
  trainingDays: number[]
  stepsMin: number
  stepsGoal: number
  startWeight: number
  loseKg: number
  sound: boolean
  vibration: boolean
}

export interface AppData {
  version: 1
  program: Program
  settings: Settings
  workouts: CompletedWorkout[]
  /** дата → кг */
  weights: Record<string, number>
  /** дата → шаги */
  steps: Record<string, number>
  active: ActiveSession | null
}
