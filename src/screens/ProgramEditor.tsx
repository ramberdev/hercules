import { useState } from 'react'
import { Confirm, Field, Icon, NumberInput, PageHeader, Segmented } from '../components/ui'
import { range, unit, weightLabel } from '../lib/format'
import { defaultProgram } from '../lib/program'
import { currentVariant, mapBlock, mapExercise, moveExercise, MUSCLE_IDS, MUSCLE_LABEL } from '../lib/training'
import { useStore } from '../store'
import type { Block, CircuitBlock, EmomBlock, EmomTask, Exercise, ExerciseType, Muscle, Program, Variant, WorkoutId } from '../types'

const uid = () => crypto.randomUUID()
type Edit = (fn: (p: Program) => Program) => void

const newExercise = (): Exercise => {
  const id = uid()
  const variant: Variant = { id: uid(), name: 'Новое упражнение', type: 'reps', weight: 19, min: 8, max: 12 }
  return { id, family: id, muscle: 'legs', restSec: 0, toReserve: false, ladder: [variant], variantId: variant.id }
}

const TextInput = ({ value, label, onCommit }: { value: string; label: string; onCommit: (s: string) => void }) => {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="text" className="field" aria-label={label} maxLength={80} value={draft ?? value}
      onChange={(e) => { setDraft(e.target.value); if (e.target.value.trim()) onCommit(e.target.value.trim()) }}
      onBlur={() => setDraft(null)}
    />
  )
}

export function ProgramEditor({ onBack }: { onBack: () => void }) {
  const { data, update, notify } = useStore()
  const [tab, setTab] = useState<WorkoutId>('A')
  const [resetting, setResetting] = useState(false)
  const edit: Edit = (fn) => update((d) => ({ ...d, program: fn(d.program) }))

  return (
    <>
      <PageHeader title="Программа" onBack={onBack} />
      <p className="px-3 text-sm text-dim">Изменения сохраняются сразу и действуют со следующей тренировки. Прошлые записи не меняются.</p>
      <Segmented label="Тренировка" value={tab} options={[['A', 'Тренировка A'], ['B', 'Тренировка B']]} onChange={setTab} />
      {data.program[tab].map((b) =>
        b.kind === 'circuit' ? <CircuitEditor key={b.id} block={b} tab={tab} edit={edit} /> : <EmomEditor key={b.id} block={b} edit={edit} />,
      )}
      <button type="button" className="btn btn-danger w-full" onClick={() => setResetting(true)}>Вернуть программу по умолчанию</button>
      {resetting && (
        <Confirm
          title="Вернуть исходную программу?" danger yes="Вернуть"
          text="Все правки упражнений и выбранные варианты сложности в A и B сбросятся. История останется."
          onYes={() => { edit(defaultProgram); setResetting(false); notify('Программа сброшена к исходной') }}
          onClose={() => setResetting(false)}
        />
      )}
    </>
  )
}

const CircuitEditor = ({ block, tab, edit }: { block: CircuitBlock; tab: WorkoutId; edit: Edit }) => {
  const [open, setOpen] = useState<string | null>(null)
  const patch = (p: Partial<CircuitBlock>) => edit((x) => mapBlock(x, block.id, (b) => ({ ...b, ...p }) as Block))
  const move = (id: string, dir: -1 | 1) => edit((p) => ({ ...p, [tab]: moveExercise(p[tab], id, dir) }))
  return (
    <section className="card p-4">
      <h2 className="h2 mb-3">{block.name}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Кругов"><NumberInput label={`${block.name}: кругов`} value={block.rounds} min={1} max={20} onCommit={(rounds) => patch({ rounds })} /></Field>
        <Field label="Отдых после круга, с"><NumberInput label={`${block.name}: отдых после круга, секунд`} value={block.restSec} max={600} onCommit={(restSec) => patch({ restSec })} /></Field>
      </div>
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {block.exercises.map((e) => {
          const v = currentVariant(e)
          const expanded = open === e.id
          return (
            <li key={e.id} className="py-2">
              <div className="flex items-center gap-1">
                <button type="button" className="min-h-12 min-w-0 flex-1 text-left" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : e.id)}>
                  <span className="block font-semibold">{v.name}</span>
                  <span className="text-sm text-dim">{range(v.min, v.max)} {unit(v.type)} · {weightLabel(v.weight)}</span>
                </button>
                <button type="button" className="btn px-2" aria-label={`Выше: ${v.name}`} onClick={() => move(e.id, -1)}><Icon name="up" size={18} /></button>
                <button type="button" className="btn px-2" aria-label={`Ниже: ${v.name}`} onClick={() => move(e.id, 1)}><Icon name="down" size={18} /></button>
              </div>
              {expanded && (
                <ExerciseEditor
                  ex={e}
                  onChange={(fn) => edit((p) => mapExercise(p, e.id, fn))}
                  onDelete={() => edit((p) => mapBlock(p, block.id, (b) => (b.kind === 'circuit' ? { ...b, exercises: b.exercises.filter((x) => x.id !== e.id) } : b)))}
                />
              )}
            </li>
          )
        })}
        {block.exercises.length === 0 && <li className="py-4 text-center text-dim">Упражнений нет, блок будет пропущен.</li>}
      </ul>
      <button
        type="button" className="btn mt-3 w-full"
        onClick={() => {
          const e = newExercise()
          patch({ exercises: [...block.exercises, e] })
          setOpen(e.id)
        }}
      >
        <Icon name="plus" size={18} /> Добавить упражнение
      </button>
    </section>
  )
}

const TYPES: [ExerciseType, string][] = [['reps', 'Повторы'], ['reps_per_side', 'На сторону'], ['time', 'Время']]

function ExerciseEditor({ ex, onChange, onDelete }: { ex: Exercise; onChange: (fn: (e: Exercise) => Exercise) => void; onDelete: () => void }) {
  const [deleting, setDeleting] = useState(false)
  const v = currentVariant(ex)
  const patch = (p: Partial<Variant>) => onChange((e) => ({ ...e, ladder: e.ladder.map((x) => (x.id === v.id ? { ...x, ...p } : x)) }))
  const addVariant = () => {
    const next = { ...v, id: uid(), name: `${v.name}, сложнее` }
    onChange((e) => {
      const i = e.ladder.findIndex((x) => x.id === v.id)
      return { ...e, ladder: e.ladder.toSpliced(i + 1, 0, next), variantId: next.id }
    })
  }
  const removeVariant = () =>
    onChange((e) => {
      const i = e.ladder.findIndex((x) => x.id === v.id)
      const ladder = e.ladder.filter((x) => x.id !== v.id)
      return { ...e, ladder, variantId: ladder[Math.max(0, i - 1)].id }
    })
  const u = v.type === 'time' ? 'с' : 'повт.'

  return (
    <div className="space-y-3 pt-2 pb-3">
      <Field label="Вариант, от лёгкого к сложному">
        <select className="field" aria-label="Текущий вариант" value={v.id} onChange={(e) => onChange((x) => ({ ...x, variantId: e.target.value }))}>
          {ex.ladder.map((x, i) => <option key={x.id} value={x.id}>{i + 1}. {x.name}</option>)}
        </select>
      </Field>
      <Field label="Название варианта"><TextInput key={v.id} label="Название варианта" value={v.name} onCommit={(name) => patch({ name })} /></Field>
      <Segmented label="Тип" value={v.type} options={TYPES} onChange={(type) => patch({ type })} />
      <Field label="Мышцы, для статистики">
        <select className="field" aria-label="Мышцы" value={ex.muscle} onChange={(e) => onChange((x) => ({ ...x, muscle: e.target.value as Muscle }))}>
          {MUSCLE_IDS.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`От, ${u}`}><NumberInput label={`От, ${u}`} value={v.min} min={1} max={3600} onCommit={(min) => patch({ min, max: Math.max(min, v.max) })} /></Field>
        <Field label={`До, ${u}`}><NumberInput label={`До, ${u}`} value={v.max} min={v.min} max={3600} onCommit={(max) => patch({ max })} /></Field>
        <Field label="Вес, кг (0 = свой)"><NumberInput label="Вес, кг" value={v.weight} max={1000} decimals onCommit={(weight) => patch({ weight })} /></Field>
        <Field label="Отдых после, с"><NumberInput label="Отдых после упражнения, с" value={ex.restSec} max={600} onCommit={(restSec) => onChange((e) => ({ ...e, restSec }))} /></Field>
      </div>
      <p className="text-sm text-dim">Отдых после упражнения работает внутри круга. В конце круга действует отдых блока.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn text-sm" onClick={addVariant}><Icon name="plus" size={16} /> Вариант</button>
        <button type="button" className="btn text-sm" disabled={ex.ladder.length < 2} onClick={removeVariant}>Убрать вариант</button>
      </div>
      <button type="button" className="btn btn-danger w-full" onClick={() => setDeleting(true)}><Icon name="trash" size={18} /> Удалить упражнение</button>
      {deleting && (
        <Confirm title="Удалить упражнение?" danger yes="Удалить" text={`«${v.name}» исчезнет из программы вместе со всеми вариантами. Прошлые результаты останутся в истории.`}
          onYes={onDelete} onClose={() => setDeleting(false)} />
      )}
    </div>
  )
}

const EmomEditor = ({ block, edit }: { block: EmomBlock; edit: Edit }) => {
  const patch = (p: Partial<EmomBlock>) => edit((x) => mapBlock(x, block.id, (b) => ({ ...b, ...p }) as Block))
  const side = (key: 'odd' | 'even', title: string) => {
    const tasks = block[key]
    const set = (id: string, p: Partial<EmomTask>) => patch({ [key]: tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) })
    return (
      <div className="mt-4">
        <h3 className="mb-2 text-sm text-dim">{title}</h3>
        <div className="space-y-4">
          {tasks.map((t) => (
            <div key={t.id} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <div className="col-span-3"><TextInput label="Название задания, например «махов гантелью»" value={t.name} onCommit={(name) => set(t.id, { name })} /></div>
              <Field label="Повторы"><NumberInput label={`${t.name}: повторы`} value={t.reps} min={1} max={500} onCommit={(reps) => set(t.id, { reps })} /></Field>
              <Field label="Вес, кг"><NumberInput label={`${t.name}: вес, кг`} value={t.weight} max={1000} decimals onCommit={(weight) => set(t.id, { weight })} /></Field>
              <button type="button" className="btn btn-danger px-3" aria-label={`Убрать: ${t.name}`} onClick={() => patch({ [key]: tasks.filter((x) => x.id !== t.id) })}><Icon name="trash" size={18} /></button>
            </div>
          ))}
        </div>
        <button type="button" className="btn mt-3 w-full text-sm" onClick={() => patch({ [key]: [...tasks, { id: uid(), name: 'повторов', reps: 10, weight: 0 }] })}>
          <Icon name="plus" size={16} /> Добавить задание
        </button>
      </div>
    )
  }
  return (
    <section className="card p-4">
      <h2 className="h2 mb-3">{block.name}</h2>
      <Field label="Минут"><NumberInput label="EMOM: минут" value={block.minutes} min={1} max={60} onCommit={(minutes) => patch({ minutes })} /></Field>
      {side('odd', 'Нечётные минуты')}
      {side('even', 'Чётные минуты')}
    </section>
  )
}
