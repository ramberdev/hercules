import { useState } from 'react'
import { ExercisePicker, toBlocks } from '../components/Exercises'
import { MuscleIcon } from '../components/Figure'
import { restText, WheelSheet, type WheelField } from '../components/Wheel'
import { Icon, Modal, PageHeader } from '../components/ui'
import { range, unit, weightLabel } from '../lib/format'
import { linkNext, mapBlock, mapExercise, moveBlock, moveInBlock, patchPlan, removeExercise, unlink } from '../lib/plans'
import { currentVariant } from '../lib/training'
import { useStore } from '../store'
import type { Block, CircuitBlock, EmomBlock, EmomTask, Exercise, Plan } from '../types'

const uid = () => crypto.randomUUID()
type EditBlocks = (fn: (blocks: Block[]) => Block[]) => void

const Tile = ({ label, value, onClick, name }: { label: string; value: string; onClick: () => void; name: string }) => (
  <button type="button" onClick={onClick} aria-label={`${label}, ${name}: ${value}`} className="min-h-14 min-w-0 rounded-2xl bg-bg px-1 py-2 text-center">
    <span className="block text-xs text-dim">{label}</span>
    <span className="block font-semibold tabular-nums">{value}</span>
  </button>
)

export function PlanEditor({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, update } = useStore()
  const plan = data.plans.find((p) => p.id === id)
  const [adding, setAdding] = useState(() => plan?.blocks.length === 0)
  const [name, setName] = useState(plan?.name ?? '')
  if (!plan) return <PageHeader title="Тренировка удалена" onBack={onBack} />
  const edit = (fn: (p: Plan) => Plan) => update((d) => ({ ...d, plans: patchPlan(d.plans, id, fn) }))
  const editBlocks: EditBlocks = (fn) => edit((p) => ({ ...p, blocks: fn(p.blocks) }))
  const addEmom = () => editBlocks((bs) => [...bs, { kind: 'emom', id: uid(), name: 'EMOM', minutes: 10, odd: [], even: [] }])

  return (
    <>
      <PageHeader title="Редактор" onBack={onBack} />
      <input type="text" className="field text-lg font-semibold" aria-label="Название тренировки" maxLength={60} value={name}
        onChange={(e) => { setName(e.target.value); const next = e.target.value.trim(); if (next) edit((p) => ({ ...p, name: next })) }}
        onBlur={() => setName(plan.name)} />
      {plan.blocks.map((b, i) =>
        b.kind === 'circuit'
          ? <CircuitEditor key={b.id} block={b} first={i === 0} last={i === plan.blocks.length - 1} canLink={plan.blocks[i + 1]?.kind === 'circuit'} editBlocks={editBlocks} />
          : <EmomEditor key={b.id} block={b} first={i === 0} last={i === plan.blocks.length - 1} editBlocks={editBlocks} />,
      )}
      {!plan.blocks.length && <p className="card p-6 text-center text-dim">Добавь упражнения из базы или создай свои.</p>}
      <button type="button" className="btn btn-main h-14 w-full text-lg" onClick={() => setAdding(true)}><Icon name="plus" size={20} /> Добавить упражнения</button>
      <button type="button" className="btn w-full" onClick={addEmom}><Icon name="timer" size={18} /> Добавить EMOM</button>
      <p className="px-3 text-sm text-dim">Всё сохраняется сразу. Прошлые записи в журнале не меняются.</p>
      {adding && <ExercisePicker onDone={(list) => editBlocks((bs) => [...bs, ...toBlocks(data, list)])} onClose={() => setAdding(false)} />}
    </>
  )
}

const Order = ({ name, first, last, onMove }: { name: string; first: boolean; last: boolean; onMove: (dir: -1 | 1) => void }) => (
  <>
    <button type="button" className="btn btn-icon btn-quiet shadow-none" disabled={first} aria-label={`Выше: ${name}`} onClick={() => onMove(-1)}><Icon name="up" size={18} /></button>
    <button type="button" className="btn btn-icon btn-quiet shadow-none" disabled={last} aria-label={`Ниже: ${name}`} onClick={() => onMove(1)}><Icon name="down" size={18} /></button>
  </>
)

interface CircuitProps {
  block: CircuitBlock
  first: boolean
  last: boolean
  canLink: boolean
  editBlocks: EditBlocks
}

function CircuitEditor({ block: b, first, last, canLink, editBlocks }: CircuitProps) {
  const { update } = useStore()
  const [menu, setMenu] = useState<string | null>(null)
  const [sheet, setSheet] = useState<{ ex?: Exercise; what: 'sets' | 'range' | 'weight' } | null>(null)
  const isSuper = b.exercises.length > 1
  const title = isSuper ? 'Суперсет' : currentVariant(b.exercises[0]).name
  const picked = b.exercises.find((e) => e.id === menu)
  const patchVariant = (id: string, p: { weight?: number; min?: number; max?: number }) =>
    update((d) => ({ ...d, plans: mapExercise(d.plans, id, (e) => ({ ...e, ladder: e.ladder.map((v) => (v.id === currentVariant(e).id ? { ...v, ...p } : v)) })) }))

  return (
    <section className="card p-4" aria-label={title}>
      {isSuper && <header className="-mt-1 mb-1 flex items-center"><h2 className="h2 flex-1">Суперсет</h2><Order name={title} first={first} last={last} onMove={(dir) => editBlocks((bs) => moveBlock(bs, b.id, dir))} /></header>}
      <ul className="space-y-4">
        {b.exercises.map((e, i) => {
          const v = currentVariant(e)
          return (
            <li key={e.id}>
              <div className="flex items-center gap-2">
                <MuscleIcon muscle={e.muscle} />
                <span className="min-w-0 flex-1 leading-snug font-semibold">{v.name}</span>
                {isSuper
                  ? <Order name={v.name} first={i === 0} last={i === b.exercises.length - 1} onMove={(dir) => editBlocks((bs) => bs.map((x) => (x.id === b.id && x.kind === 'circuit' ? moveInBlock(x, e.id, dir) : x)))} />
                  : <Order name={v.name} first={first} last={last} onMove={(dir) => editBlocks((bs) => moveBlock(bs, b.id, dir))} />}
                <button type="button" className="btn btn-icon btn-quiet shadow-none" aria-label={`Действия: ${v.name}`} onClick={() => setMenu(e.id)}><Icon name="dots" /></button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Tile label={v.type === 'time' ? 'Секунды' : v.type === 'reps_per_side' ? 'На сторону' : 'Повторы'} name={v.name} value={range(v.min, v.max)} onClick={() => setSheet({ ex: e, what: 'range' })} />
                <Tile label="Вес" name={v.name} value={weightLabel(v.weight)} onClick={() => setSheet({ ex: e, what: 'weight' })} />
              </div>
            </li>
          )
        })}
      </ul>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Tile label={isSuper ? 'Круги' : 'Подходы'} name={title} value={String(b.rounds)} onClick={() => setSheet({ what: 'sets' })} />
        <Tile label="Отдых" name={title} value={restText(b.restSec)} onClick={() => setSheet({ what: 'sets' })} />
      </div>

      {sheet?.what === 'sets' && (
        <WheelSheet title={title} fields={[{ kind: 'number', label: isSuper ? 'Круги' : 'Подходы', value: b.rounds, min: 1, max: 20 }, { kind: 'rest', label: 'Отдых', value: b.restSec }]}
          onSave={([rounds, restSec]) => update((d) => ({ ...d, plans: mapBlock(d.plans, b.id, (x) => (x.kind === 'circuit' ? { ...x, rounds, restSec } : x)) }))} onClose={() => setSheet(null)} />
      )}
      {sheet?.ex && sheet.what !== 'sets' && (
        <ExerciseSheet ex={sheet.ex} what={sheet.what} onSave={(p) => patchVariant(sheet.ex!.id, p)} onClose={() => setSheet(null)} />
      )}
      {picked && (
        <ExerciseMenu ex={picked} onClose={() => setMenu(null)}
          onDelete={() => editBlocks((bs) => removeExercise(bs, picked.id))}
          onLink={canLink ? () => editBlocks((bs) => linkNext(bs, b.id)) : undefined}
          onUnlink={isSuper ? () => editBlocks((bs) => unlink(bs, b.id, uid)) : undefined} />
      )}
    </section>
  )
}

const ExerciseSheet = ({ ex, what, onSave, onClose }: { ex: Exercise; what: 'range' | 'weight'; onSave: (p: { weight?: number; min?: number; max?: number }) => void; onClose: () => void }) => {
  const v = currentVariant(ex)
  const top = v.type === 'time' ? 300 : 100
  const fields: WheelField[] = what === 'weight'
    ? [{ kind: 'weight', label: 'Вес, кг', value: v.weight }]
    : [{ kind: 'number', label: `От, ${unit(v.type)}`, value: v.min, min: 1, max: top }, { kind: 'number', label: `До, ${unit(v.type)}`, value: v.max, min: 1, max: top }]
  return (
    <WheelSheet title={v.name} fields={fields} onClose={onClose} hint={what === 'weight' ? 'Для двух гантелей укажи общий вес. Ноль означает свой вес.' : 'Приложение ведёт тебя от нижней границы к верхней.'}
      onSave={([a, b]) => onSave(what === 'weight' ? { weight: a } : { min: Math.min(a, b), max: Math.max(a, b) })} />
  )
}

interface MenuProps {
  ex: Exercise
  onClose: () => void
  onDelete: () => void
  onLink?: () => void
  onUnlink?: () => void
}

function ExerciseMenu({ ex, onClose, onDelete, onLink, onUnlink }: MenuProps) {
  const { update } = useStore()
  const [picking, setPicking] = useState(false)
  const v = currentVariant(ex)
  const change = (fn: (e: Exercise) => Exercise) => update((d) => ({ ...d, plans: mapExercise(d.plans, ex.id, fn) }))
  const run = (fn: () => void) => () => { fn(); onClose() }
  if (picking)
    return (
      <ExercisePicker single onClose={onClose} onDone={([e]) => change((x) => (x.ladder.some((y) => y.id === e.id) ? x : { ...x, ladder: [...x.ladder, { ...v, id: e.id, name: e.name, type: e.type }] }))} />
    )
  return (
    <Modal title={v.name} onClose={onClose}>
      <div className="grid gap-2">
        {onLink && <button type="button" className="btn" onClick={run(onLink)}>В суперсет со следующим</button>}
        {onUnlink && <button type="button" className="btn" onClick={run(onUnlink)}>Разъединить суперсет</button>}
        <button type="button" className="btn btn-danger" onClick={run(onDelete)}><Icon name="trash" size={18} /> Убрать из тренировки</button>
      </div>
      <h3 className="section mt-5">От лёгкого к сложному</h3>
      <p className="mt-1 mb-3 px-3 text-sm text-dim">Когда вариант станет лёгким, приложение предложит следующий.</p>
      <div className="grid gap-2">
        {ex.ladder.map((x) => (
          <div key={x.id} className="flex gap-2">
            <button type="button" aria-pressed={x.id === v.id} className={`btn flex-1 ${x.id === v.id ? 'btn-on' : ''}`} onClick={() => change((e) => ({ ...e, variantId: x.id }))}>{x.name}</button>
            {ex.ladder.length > 1 && x.id !== v.id && <button type="button" className="btn btn-icon btn-danger" aria-label={`Убрать вариант: ${x.name}`} onClick={() => change((e) => ({ ...e, ladder: e.ladder.filter((y) => y.id !== x.id) }))}><Icon name="trash" size={18} /></button>}
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setPicking(true)}><Icon name="plus" size={18} /> Добавить вариант сложнее</button>
      </div>
    </Modal>
  )
}

function EmomEditor({ block: b, first, last, editBlocks }: { block: EmomBlock; first: boolean; last: boolean; editBlocks: EditBlocks }) {
  const [adding, setAdding] = useState<'odd' | 'even' | null>(null)
  const [task, setTask] = useState<{ side: 'odd' | 'even'; t: EmomTask } | null>(null)
  const [minutes, setMinutes] = useState(false)
  const patch = (fn: (x: EmomBlock) => Partial<EmomBlock>) => editBlocks((bs) => bs.map((x) => (x.id === b.id && x.kind === 'emom' ? { ...x, ...fn(x) } : x)))
  const side = (key: 'odd' | 'even', title: string) => (
    <div className="mt-4">
      <h3 className="mb-1 text-sm text-dim">{title}</h3>
      <ul className="divide-y divide-line">
        {b[key].map((t) => (
          <li key={t.id} className="flex items-center gap-2 py-1">
            <button type="button" className="min-h-12 flex-1 text-left" aria-label={`Настроить: ${t.name}`} onClick={() => setTask({ side: key, t })}><span className="font-semibold">{t.reps} × {t.name}</span> <span className="text-sm text-dim">{weightLabel(t.weight)}</span></button>
            <button type="button" className="btn btn-icon btn-quiet text-dim shadow-none" aria-label={`Убрать: ${t.name}`} onClick={() => patch((x) => ({ [key]: x[key].filter((y) => y.id !== t.id) }))}><Icon name="trash" size={18} /></button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn mt-1 w-full" onClick={() => setAdding(key)}><Icon name="plus" size={18} /> Задание</button>
    </div>
  )
  return (
    <section className="card p-4" aria-label="EMOM">
      <header className="flex items-center">
        <h2 className="h2 flex-1">EMOM</h2>
        <Order name="EMOM" first={first} last={last} onMove={(dir) => editBlocks((bs) => moveBlock(bs, b.id, dir))} />
        <button type="button" className="btn btn-icon btn-quiet text-danger shadow-none" aria-label="Удалить EMOM" onClick={() => editBlocks((bs) => bs.filter((x) => x.id !== b.id))}><Icon name="trash" size={18} /></button>
      </header>
      <p className="mb-2 text-sm text-dim">Каждую минуту новое задание, остаток минуты отдых.</p>
      <div className="grid"><Tile label="Минут" name="EMOM" value={String(b.minutes)} onClick={() => setMinutes(true)} /></div>
      {side('odd', 'Нечётные минуты')}
      {side('even', 'Чётные минуты')}
      {minutes && <WheelSheet title="EMOM" fields={[{ kind: 'number', label: 'Минут', value: b.minutes, min: 1, max: 60 }]} onSave={([n]) => patch(() => ({ minutes: n }))} onClose={() => setMinutes(false)} />}
      {adding && <ExercisePicker onClose={() => setAdding(null)} onDone={(list) => patch((x) => ({ [adding]: [...x[adding], ...list.map((e) => ({ id: uid(), name: e.name, reps: 10, weight: 0 }))] }))} />}
      {task && (
        <WheelSheet title={task.t.name} fields={[{ kind: 'number', label: 'Повторы', value: task.t.reps, min: 1, max: 100 }, { kind: 'weight', label: 'Вес, кг', value: task.t.weight }]}
          onSave={([reps, weight]) => patch((x) => ({ [task.side]: x[task.side].map((y) => (y.id === task.t.id ? { ...y, reps, weight } : y)) }))} onClose={() => setTask(null)} />
      )}
    </section>
  )
}
