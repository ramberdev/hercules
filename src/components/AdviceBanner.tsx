import type { AppData, Exercise } from '../types'
import { mapSessionExercise } from '../lib/session'
import { adviceFor, currentVariant, mapBlock, mapExercise } from '../lib/training'
import { useStore } from '../store'

/** Меняет вариант в программе и, если тренировка уже идёт, в её снимке. */
export const switchVariant = (d: AppData, exerciseId: string, variantId: string): AppData => {
  const set = (e: Exercise) => ({ ...e, variantId })
  return {
    ...d,
    program: mapExercise(d.program, exerciseId, set),
    active: d.active && mapSessionExercise(d.active, exerciseId, set),
  }
}

const setBlockRest = (d: AppData, blockId: string, restSec: number): AppData => ({
  ...d,
  program: mapBlock(d.program, blockId, (b) => (b.kind === 'circuit' ? { ...b, restSec } : b)),
  active: d.active && {
    ...d.active,
    blocks: d.active.blocks.map((b) => (b.id === blockId && b.kind === 'circuit' ? { ...b, restSec } : b)),
  },
})

export const AdviceBanner = ({ ex, blockId, blockRest, showName }: { ex: Exercise; blockId: string; blockRest: number; showName?: boolean }) => {
  const { data, update, notify } = useStore()
  const advice = adviceFor(data.workouts, ex, blockRest)
  if (!advice) return null
  const harder = advice.kind === 'harder'
  const apply = () => {
    update((d) => (harder ? switchVariant(d, ex.id, advice.next.id) : setBlockRest(d, blockId, advice.restSec)))
    notify(harder ? `Новый вариант: ${advice.next.name}` : `Отдых теперь ${advice.restSec} с`)
  }
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-acid/50 bg-acid/8 p-3">
      <div className="min-w-0 flex-1 text-[15px]">
        {showName && <div className="text-sm text-dim">{currentVariant(ex).name}</div>}
        <span className="font-semibold text-acid">{harder ? 'Пора усложнить:' : 'Пора сократить отдых:'}</span>{' '}
        {harder ? `→ ${advice.next.name}` : `${blockRest} → ${advice.restSec} с`}
      </div>
      <button type="button" className="btn shrink-0 border-acid/60 text-acid" onClick={apply}>
        {harder ? 'Перейти' : 'Сократить'}
      </button>
    </div>
  )
}
