import type { Block, EmomTask, Exercise, ExerciseType, Muscle, Program, Variant } from '../types'

/** Основная мышечная группа движения: нужна для статистики нагрузки. */
const MUSCLES: Record<string, Muscle> = {
  squat: 'legs', lunge: 'legs', rdl: 'glutes', swing: 'glutes', pushup: 'chest', 'floor-press': 'chest',
  'row-one-arm': 'back', 'row-two': 'back', thruster: 'shoulders', carry: 'core',
}
export const familyMuscle = (family: string): Muscle => MUSCLES[family] ?? 'core'

const v = (id: string, name: string, weight: number, min: number, max: number, type: ExerciseType = 'reps'): Variant => ({
  id, name, type, weight, min, max,
})

const ex = (id: string, family: string, variantId: string, ladder: Variant[], toReserve = false): Exercise => ({
  id, family, muscle: familyMuscle(family), restSec: 0, toReserve, ladder, variantId,
})

const pushups = (): Variant[] => [
  v('pushup-sofa', 'Отжимания от дивана', 0, 8, 20),
  v('pushup-floor', 'Отжимания от пола', 0, 8, 20),
  v('pushup-pause', 'Отжимания с паузой внизу', 0, 8, 20),
  v('pushup-db', 'Отжимания на гантелях', 0, 8, 20),
  v('pushup-feet', 'Отжимания, ноги на стуле', 0, 8, 20),
]

const task = (id: string, name: string, reps: number, weight: number): EmomTask => ({ id, name, reps, weight })

const workoutA = (): Block[] => [
  {
    kind: 'circuit', id: 'a1', name: 'Суперсет 1', rounds: 4, restSec: 60,
    exercises: [
      ex('a-squat', 'squat', 'squat-goblet', [
        v('squat-goblet', 'Гоблет-присед', 19, 12, 20),
        v('squat-pause', 'Гоблет-присед с паузой внизу', 19, 12, 20),
        v('squat-double', 'Присед с двумя гантелями на плечах', 38, 10, 15),
        v('squat-bulgarian', 'Болгарский сплит-присед', 38, 8, 12, 'reps_per_side'),
      ]),
      ex('a-pushup', 'pushup', 'pushup-floor', pushups(), true),
    ],
  },
  {
    kind: 'circuit', id: 'a2', name: 'Суперсет 2', rounds: 3, restSec: 60,
    exercises: [
      ex('a-rdl', 'rdl', 'rdl-double', [
        v('rdl-single', 'Румынская тяга с одной гантелью', 19, 12, 20),
        v('rdl-double', 'Румынская тяга', 38, 10, 15),
        v('rdl-pause', 'Румынская тяга с паузой внизу', 38, 10, 15),
        v('rdl-one-leg', 'Румынская тяга на одной ноге', 38, 8, 12, 'reps_per_side'),
      ]),
      ex('a-row', 'row-one-arm', 'row-support', [
        v('row-support', 'Тяга гантели одной рукой', 19, 12, 15, 'reps_per_side'),
        v('row-pause', 'Тяга одной рукой с паузой вверху', 19, 12, 15, 'reps_per_side'),
        v('row-slow', 'Тяга одной рукой, опускание 3 с', 19, 12, 15, 'reps_per_side'),
      ]),
    ],
  },
  {
    kind: 'circuit', id: 'a3', name: 'Финишер', rounds: 3, restSec: 90,
    exercises: [
      ex('a-swing', 'swing', 'swing-two', [
        v('swing-two', 'Махи гантелью', 19, 15, 15),
        v('swing-more', 'Махи гантелью, длинный подход', 19, 15, 25),
        v('swing-one', 'Махи гантелью одной рукой', 19, 10, 15, 'reps_per_side'),
      ]),
      ex('a-thruster', 'thruster', 'thruster-one', [
        v('thruster-one', 'Трастер с одной гантелью', 19, 8, 10),
        v('thruster-pause', 'Трастер с паузой внизу', 19, 8, 10),
        v('thruster-two', 'Трастер с двумя гантелями', 38, 6, 10),
      ]),
      ex('a-carry', 'carry', 'carry-walk', [
        v('carry-walk', 'Фермерская прогулка', 38, 40, 60, 'time'),
        v('carry-long', 'Фермерская прогулка, длинная', 38, 60, 90, 'time'),
        v('carry-toes', 'Фермерская прогулка на носках', 38, 40, 60, 'time'),
      ]),
    ],
  },
]

const workoutB = (): Block[] => [
  {
    kind: 'circuit', id: 'b1', name: 'Суперсет 1', rounds: 4, restSec: 60,
    exercises: [
      ex('b-lunge', 'lunge', 'lunge-double', [
        v('lunge-single', 'Обратные выпады с одной гантелью', 19, 8, 12, 'reps_per_side'),
        v('lunge-double', 'Обратные выпады с гантелями', 38, 8, 10, 'reps_per_side'),
        v('lunge-pause', 'Обратные выпады с паузой внизу', 38, 8, 10, 'reps_per_side'),
        v('lunge-deficit', 'Обратные выпады с возвышения', 38, 8, 10, 'reps_per_side'),
      ]),
      ex('b-pushup', 'pushup', 'pushup-db', pushups(), true),
    ],
  },
  {
    kind: 'circuit', id: 'b2', name: 'Суперсет 2', rounds: 3, restSec: 60,
    exercises: [
      ex('b-row', 'row-two', 'row2-basic', [
        v('row2-basic', 'Тяга двух гантелей в наклоне', 38, 10, 15),
        v('row2-pause', 'Тяга двух гантелей с паузой вверху', 38, 10, 15),
        v('row2-slow', 'Тяга двух гантелей, опускание 3 с', 38, 10, 15),
      ]),
      ex('b-press', 'floor-press', 'press-basic', [
        v('press-basic', 'Жим гантелей лёжа на полу', 38, 12, 15),
        v('press-pause', 'Жим лёжа на полу с паузой внизу', 38, 12, 15),
        v('press-slow', 'Жим лёжа на полу, опускание 3 с', 38, 12, 15),
      ]),
    ],
  },
  {
    kind: 'emom', id: 'b3', name: 'Финишер EMOM', minutes: 10,
    odd: [task('b-emom-swing', 'махов гантелью', 12, 19)],
    even: [task('b-emom-squat', 'гоблет-приседаний', 8, 19), task('b-emom-pushup', 'отжиманий', 5, 0)],
  },
]

export const defaultProgram = (): Program => ({ A: workoutA(), B: workoutB() })

/** Родительный падеж для тоста «Новый рекорд: 25 отжиманий». */
const NOUNS: Record<string, readonly [string, string, string]> = {
  squat: ['приседание', 'приседания', 'приседаний'],
  pushup: ['отжимание', 'отжимания', 'отжиманий'],
  swing: ['мах', 'маха', 'махов'],
  thruster: ['трастер', 'трастера', 'трастеров'],
  lunge: ['выпад', 'выпада', 'выпадов'],
}
export const familyNoun = (family: string) => NOUNS[family]
