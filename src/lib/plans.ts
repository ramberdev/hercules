import type { Block, CircuitBlock, CompletedWorkout, CustomExercise, Exercise, Muscle, Plan } from '../types'
import { MUSCLE_IDS } from './library'

/** Правки тренировок: чистые функции над списком блоков. Блок с одним упражнением — обычные подходы, с несколькими — суперсет. */

export const newPlan = (id: string, name: string, now: number): Plan => ({ id, name, blocks: [], archived: false, createdAt: now })

export const singleBlock = (id: string, ex: Exercise): CircuitBlock => ({ kind: 'circuit', id, name: '', rounds: 3, restSec: 90, exercises: [ex] })

export const patchPlan = (plans: Plan[], id: string, fn: (p: Plan) => Plan): Plan[] => plans.map((p) => (p.id === id ? fn(p) : p))

export const mapBlock = (plans: Plan[], blockId: string, fn: (b: Block) => Block): Plan[] =>
  plans.map((p) => ({ ...p, blocks: p.blocks.map((b) => (b.id === blockId ? fn(b) : b)) }))

const inBlock = (b: Block, exerciseId: string, fn: (e: Exercise) => Exercise): Block =>
  b.kind === 'circuit' ? { ...b, exercises: b.exercises.map((e) => (e.id === exerciseId ? fn(e) : e)) } : b

export const mapExercise = (plans: Plan[], exerciseId: string, fn: (e: Exercise) => Exercise): Plan[] =>
  plans.map((p) => ({ ...p, blocks: p.blocks.map((b) => inBlock(b, exerciseId, fn)) }))

const swap = <T>(list: T[], i: number, j: number): T[] => {
  if (i < 0 || j < 0 || j >= list.length) return list
  const out = [...list]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

export const moveBlock = (blocks: Block[], id: string, dir: -1 | 1): Block[] => {
  const i = blocks.findIndex((b) => b.id === id)
  return swap(blocks, i, i + dir)
}

export const moveInBlock = (b: CircuitBlock, exerciseId: string, dir: -1 | 1): CircuitBlock => {
  const i = b.exercises.findIndex((e) => e.id === exerciseId)
  return { ...b, exercises: swap(b.exercises, i, i + dir) }
}

/** Последнее упражнение уходит вместе с блоком. */
export const removeExercise = (blocks: Block[], exerciseId: string): Block[] =>
  blocks.flatMap((b) => {
    if (b.kind !== 'circuit' || !b.exercises.some((e) => e.id === exerciseId)) return [b]
    const exercises = b.exercises.filter((e) => e.id !== exerciseId)
    return exercises.length ? [{ ...b, exercises }] : []
  })

/** Склеивает блок со следующим: подходы и отдых берутся от первого. */
export const linkNext = (blocks: Block[], id: string): Block[] => {
  const i = blocks.findIndex((b) => b.id === id)
  const [a, b] = [blocks[i], blocks[i + 1]]
  if (a?.kind !== 'circuit' || b?.kind !== 'circuit') return blocks
  return blocks.toSpliced(i, 2, { ...a, exercises: [...a.exercises, ...b.exercises] })
}

export const unlink = (blocks: Block[], id: string, uid: () => string): Block[] =>
  blocks.flatMap((b) =>
    b.kind === 'circuit' && b.id === id
      ? b.exercises.map((e, i) => ({ ...b, id: i === 0 ? b.id : uid(), name: '', exercises: [e] }))
      : [b],
  )

/** Копия с новыми id, чтобы правки копии не задевали оригинал. */
export const duplicatePlan = (p: Plan, uid: () => string, now: number): Plan => ({
  ...structuredClone(p), id: uid(), name: `${p.name}, копия`, archived: false, createdAt: now,
  blocks: p.blocks.map((b) =>
    b.kind === 'circuit'
      ? { ...b, id: uid(), exercises: b.exercises.map((e) => ({ ...structuredClone(e), id: uid() })) }
      : { ...structuredClone(b), id: uid() },
  ),
})

/** Правка своего упражнения обновляет его во всех тренировках. История остаётся прежней. */
export const syncCustom = (plans: Plan[], c: CustomExercise): Plan[] =>
  plans.map((p) => ({
    ...p,
    blocks: p.blocks.map((b) =>
      b.kind !== 'circuit' ? b : {
        ...b,
        exercises: b.exercises.map((e) => (!e.ladder.some((v) => v.id === c.id) ? e : {
          ...e, muscle: e.family === c.id ? c.muscle : e.muscle,
          ladder: e.ladder.map((v) => (v.id === c.id ? { ...v, name: c.name, type: c.type } : v)),
        })),
      }),
  }))

export const exercisesOf = (blocks: Block[]): Exercise[] => blocks.flatMap((b) => (b.kind === 'circuit' ? b.exercises : []))

export const setsOf = (blocks: Block[]): number => blocks.reduce((n, b) => n + (b.kind === 'circuit' ? b.rounds * b.exercises.length : 0), 0)

/** Запланированные подходы по мышцам, без EMOM. */
export const plannedSets = (blocks: Block[]): Record<Muscle, number> => {
  const out = Object.fromEntries(MUSCLE_IDS.map((m) => [m, 0])) as Record<Muscle, number>
  for (const b of blocks) if (b.kind === 'circuit') for (const e of b.exercises) out[e.muscle] += b.rounds
  return out
}

/** Грубая оценка: около 40 с на подход, отдых после круга, минуты EMOM. */
export const minutesOf = (blocks: Block[]): number =>
  Math.round(blocks.reduce((s, b) => s + (b.kind === 'circuit' ? b.rounds * (b.exercises.length * 40 + b.restSec) : b.minutes * 60), 0) / 60)

export const lastDone = (workouts: CompletedWorkout[], planId: string): CompletedWorkout | undefined =>
  workouts.filter((w) => w.workoutId === planId).sort((a, b) => b.startedAt - a.startedAt)[0]

/** Активные тренировки, первой та, которую дольше всего не делали. Новые, ни разу не начатые, идут вперёд по дате создания. */
export const plansInOrder = (plans: Plan[], workouts: CompletedWorkout[]): Plan[] => {
  const at = (p: Plan) => lastDone(workouts, p.id)?.startedAt ?? 0
  return plans.filter((p) => !p.archived).sort((a, b) => at(a) - at(b) || a.createdAt - b.createdAt)
}
