import type { AppData, Exercise } from '../types'
import { num } from '../lib/format'
import { mapBlock, mapExercise } from '../lib/plans'
import { changeSessionExercise } from '../lib/session'
import { adviceFor, currentVariant } from '../lib/training'
import { useStore } from '../store'

/** Правит упражнение в тренировке и, если она уже идёт, в её снимке. */
const changeExercise = (d: AppData, exerciseId: string, fn: (e: Exercise) => Exercise): AppData => ({
  ...d,
  plans: mapExercise(d.plans, exerciseId, fn),
  active: d.active && changeSessionExercise(d.active, exerciseId, fn, d.workouts),
})

export const switchVariant = (d: AppData, exerciseId: string, variantId: string) => changeExercise(d, exerciseId, (e) => ({ ...e, variantId }))

const setWeight = (d: AppData, exerciseId: string, weight: number) =>
  changeExercise(d, exerciseId, (e) => ({ ...e, ladder: e.ladder.map((v) => (v.id === currentVariant(e).id ? { ...v, weight } : v)) }))

export const setBlockRest = (d: AppData, blockId: string, restSec: number): AppData => ({
  ...d,
  plans: mapBlock(d.plans, blockId, (b) => (b.kind === 'circuit' ? { ...b, restSec } : b)),
  active: d.active && {
    ...d.active,
    blocks: d.active.blocks.map((b) => (b.id === blockId && b.kind === 'circuit' ? { ...b, restSec } : b)),
  },
})

export const AdviceBanner = ({ ex, blockId, blockRest, showName }: { ex: Exercise; blockId: string; blockRest: number; showName?: boolean }) => {
  const { data, update, notify } = useStore()
  const advice = adviceFor(data.workouts, ex, blockRest)
  if (!advice) return null
  const { title, text, button, done, apply } =
    advice.kind === 'harder'
      ? { title: 'Пора усложнить:', text: `→ ${advice.next.name}`, button: 'Перейти', done: `Новый вариант: ${advice.next.name}`, apply: (d: AppData) => switchVariant(d, ex.id, advice.next.id) }
      : advice.kind === 'heavier'
        ? { title: 'Пора прибавить вес:', text: `→ ${num(advice.weight, 2)} кг`, button: 'Прибавить', done: `Новый вес: ${num(advice.weight, 2)} кг`, apply: (d: AppData) => setWeight(d, ex.id, advice.weight) }
        : { title: 'Пора сократить отдых:', text: `${blockRest} → ${advice.restSec} с`, button: 'Сократить', done: `Отдых теперь ${advice.restSec} с`, apply: (d: AppData) => setBlockRest(d, blockId, advice.restSec) }
  return (
    <div className="flex items-center gap-3 rounded-3xl bg-leaf p-3 pl-4">
      <div className="min-w-0 flex-1 text-[15px]">
        {showName && <div className="text-sm text-dim">{currentVariant(ex).name}</div>}
        <span className="font-semibold text-green">{title}</span> {text}
      </div>
      <button type="button" className="btn btn-main shrink-0" onClick={() => { update(apply); notify(done) }}>{button}</button>
    </div>
  )
}
