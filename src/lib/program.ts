import type { Muscle } from '../types'

/** Основная мышечная группа движения: нужна для статистики нагрузки. */
const MUSCLES: Record<string, Muscle> = {
  squat: 'legs', lunge: 'legs', rdl: 'glutes', swing: 'glutes', pushup: 'chest', 'floor-press': 'chest',
  'row-one-arm': 'back', 'row-two': 'back', thruster: 'shoulders', carry: 'core',
}
export const familyMuscle = (family: string): Muscle => MUSCLES[family] ?? 'core'

/** Родительный падеж для тоста «Новый рекорд: 25 отжиманий». */
const NOUNS: Record<string, readonly [string, string, string]> = {
  squat: ['приседание', 'приседания', 'приседаний'],
  pushup: ['отжимание', 'отжимания', 'отжиманий'],
  swing: ['мах', 'маха', 'махов'],
  thruster: ['трастер', 'трастера', 'трастеров'],
  lunge: ['выпад', 'выпада', 'выпадов'],
}
export const familyNoun = (family: string) => NOUNS[family]
