import type { AppData, Exercise } from '../types'
import { switchSessionVariant } from '../lib/session'
import { adviceFor, currentVariant, mapBlock, mapExercise } from '../lib/training'
import { useStore } from '../store'

/** Меняет вариант в программе и, если тренировка уже идёт, в её снимке. */
export const switchVariant = (d: AppData, exerciseId: string, variantId: string): AppData => ({
  ...d,
  program: mapExercise(d.program, exerciseId, (e) => ({ ...e, variantId })),
  active: d.active && switchSessionVariant(d.active, exerciseId, variantId, d.workouts),
})

export const setBlockRest = (d: AppData, blockId: string, restSec: number): AppData => ({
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
    <div className="flex items-center gap-3 rounded-3xl bg-leaf p-3 pl-4">
      <div className="min-w-0 flex-1 text-[15px]">
        {showName && <div className="text-sm text-dim">{currentVariant(ex).name}</div>}
        <span className="font-semibold text-green">{harder ? 'Пора усложнить:' : 'Пора сократить отдых:'}</span>{' '}
        {harder ? `→ ${advice.next.name}` : `${blockRest} → ${advice.restSec} с`}
      </div>
      <button type="button" className="btn btn-main shrink-0" onClick={apply}>{harder ? 'Перейти' : 'Сократить'}</button>
    </div>
  )
}
