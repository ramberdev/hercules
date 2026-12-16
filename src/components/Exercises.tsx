import { useId, useMemo, useState } from 'react'
import { formatDate } from '../lib/date'
import { num, unit, weightLabel } from '../lib/format'
import {
  asLibrary, EQUIPMENT, EQUIPMENT_IDS, filterExercises, groupExercises, isWeighted, LIBRARY, MECHANIC_LABEL, MUSCLE_IDS, MUSCLE_LABEL, NO_FILTER, TARGETS, toPlanExercise, type Filter,
} from '../lib/library'
import { patchPlan, singleBlock, syncCustom } from '../lib/plans'
import { lastLog, personalRecords, workSets } from '../lib/training'
import { useStore } from '../store'
import type { AppData, CustomExercise, Equipment, ExerciseType, LibraryExercise, Muscle } from '../types'
import { MuscleIcon } from './Figure'
import { Confirm, Field, Icon, Modal, Segmented } from './ui'

const uid = () => crypto.randomUUID()

/** Упражнения из базы → отдельные блоки тренировки, с весом прошлого раза. */
export const toBlocks = (d: AppData, list: LibraryExercise[]) =>
  list.map((e) => {
    const last = lastLog(d.workouts, e.family)
    const top = last && last.variantId === e.id ? Math.max(...workSets(last).map((s) => s.weight)) : undefined
    return singleBlock(uid(), toPlanExercise(e, uid(), top))
  })

const subtitle = (e: LibraryExercise) => `${e.target} · ${EQUIPMENT[e.equipment].label.toLowerCase()}`

/* ── Список с поиском и фильтрами ──────────────────── */
interface BrowserProps {
  onPick: (e: LibraryExercise) => void
  selected?: string[]
}

export function ExerciseBrowser({ onPick, selected }: BrowserProps) {
  const { data } = useStore()
  const [tab, setTab] = useState<'base' | 'mine'>('base')
  const [f, setF] = useState<Filter>(NO_FILTER)
  const [creating, setCreating] = useState(false)
  const patch = (p: Partial<Filter>) => setF((x) => ({ ...x, ...p }))
  const mine = useMemo(() => data.custom.map(asLibrary), [data.custom])
  const source = tab === 'base' ? LIBRARY : mine
  const found = filterExercises(source, f)
  const groups = groupExercises(found, f.muscle)
  const filtered = f.query || f.muscle || f.mechanic || f.equipment || f.weighted !== null
  const toggles = [
    ['Многосуставные', f.mechanic === 'compound', () => patch({ mechanic: f.mechanic === 'compound' ? null : 'compound' })],
    ['Изолирующие', f.mechanic === 'isolation', () => patch({ mechanic: f.mechanic === 'isolation' ? null : 'isolation' })],
    ['С весом', f.weighted === true, () => patch({ weighted: f.weighted === true ? null : true, equipment: null })],
    ['Без веса', f.weighted === false, () => patch({ weighted: f.weighted === false ? null : false, equipment: null })],
  ] as const
  const equipment = EQUIPMENT_IDS.filter((id) => f.weighted === null || EQUIPMENT[id].weighted === f.weighted)

  return (
    <div className="space-y-3">
      <Segmented label="Источник упражнений" value={tab} options={[['base', `База · ${LIBRARY.length}`], ['mine', `Мои · ${mine.length}`]]} onChange={setTab} />
      <input type="search" className="field rounded-full" aria-label="Поиск упражнений" placeholder="Найти упражнение" value={f.query} onChange={(e) => patch({ query: e.target.value })} />
      <div className="no-bar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Группа мышц">
        {[null, ...MUSCLE_IDS].map((m) => (
          <button key={m ?? 'all'} type="button" aria-pressed={f.muscle === m} className={`btn shrink-0 px-4 ${f.muscle === m ? 'btn-on' : ''}`} onClick={() => patch({ muscle: m })}>{m ? MUSCLE_LABEL[m] : 'Все мышцы'}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {toggles.map(([label, on, toggle]) => <button key={label} type="button" aria-pressed={on} className={`btn px-2 ${on ? 'btn-on' : ''}`} onClick={toggle}>{label}</button>)}
      </div>
      <select className="field rounded-full" aria-label="Снаряд" value={f.equipment ?? ''} onChange={(e) => patch({ equipment: (e.target.value || null) as Equipment | null })}>
        <option value="">Любой снаряд</option>
        {equipment.map((id) => <option key={id} value={id}>{EQUIPMENT[id].label}</option>)}
      </select>
      {tab === 'mine' && <button type="button" className="btn w-full" onClick={() => setCreating(true)}><Icon name="plus" size={18} /> Создать упражнение</button>}

      {groups.map(([title, list]) => (
        <section key={title} aria-label={title}>
          <h3 className="section mb-2 flex justify-between pr-3">{title}<span className="font-normal">{list.length}</span></h3>
          <ul className="card divide-y divide-line px-4">
            {list.map((e) => {
              const on = selected?.includes(e.id)
              return (
                <li key={e.id}>
                  <button type="button" aria-pressed={on} className="flex min-h-16 w-full items-center gap-3 py-2 text-left" onClick={() => onPick(e)}>
                    <MuscleIcon muscle={e.muscle} />
                    <span className="min-w-0 flex-1">
                      <span className="block leading-snug font-semibold">{e.name}</span>
                      <span className="block text-sm text-dim">{subtitle(e)}</span>
                      <span className="block text-sm text-dim">{MECHANIC_LABEL[e.mechanic]}</span>
                    </span>
                    {selected ? (
                      <span className={`grid size-8 shrink-0 place-items-center rounded-full border ${on ? 'border-green bg-green text-on' : 'border-edge-strong'}`}>{on && <Icon name="check" size={18} />}</span>
                    ) : <Icon name="right" size={18} />}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {groups.length === 0 && (
        <div className="card p-6 text-center text-dim">
          <p>{tab === 'mine' && mine.length === 0 ? 'Здесь появятся упражнения, которые ты создашь сам.' : 'Ничего не нашлось.'}</p>
          {filtered && <button type="button" className="btn mt-3" onClick={() => setF(NO_FILTER)}>Сбросить фильтры</button>}
        </div>
      )}
      {creating && <ExerciseForm name={f.query} onClose={() => setCreating(false)} onSaved={(e) => { setF(NO_FILTER); if (selected) onPick(asLibrary(e)) }} />}
    </div>
  )
}

/* ── Выбор для тренировки ──────────────────────────── */
export function ExercisePicker({ single, onDone, onClose }: { single?: boolean; onDone: (list: LibraryExercise[]) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<LibraryExercise[]>([])
  const toggle = (e: LibraryExercise) => {
    if (single) {
      onDone([e])
      onClose()
      return
    }
    setPicked((list) => (list.some((x) => x.id === e.id) ? list.filter((x) => x.id !== e.id) : [...list, e]))
  }
  return (
    <Modal title={single ? 'Выбери упражнение' : 'Выбери упражнения'} onClose={onClose}>
      <ExerciseBrowser onPick={toggle} selected={picked.map((e) => e.id)} />
      {!single && (
        <div className="sticky bottom-0 pt-3">
          <button type="button" className="btn btn-main btn-solid h-14 w-full text-lg" disabled={!picked.length} onClick={() => { onDone(picked); onClose() }}>{picked.length ? `Добавить: ${picked.length}` : 'Отметь нужные'}</button>
        </div>
      )}
    </Modal>
  )
}

/* ── Своё упражнение ───────────────────────────────── */
const TYPES: [ExerciseType, string][] = [['reps', 'Повторы'], ['reps_per_side', 'На сторону'], ['time', 'Время']]

export function ExerciseForm({ exercise, name = '', onClose, onSaved }: { exercise?: CustomExercise; name?: string; onClose: () => void; onSaved?: (e: CustomExercise) => void }) {
  const { update, notify } = useStore()
  const [e, setE] = useState<CustomExercise>(() => exercise ?? {
    id: uid(), name, muscle: 'chest', target: TARGETS.chest[0], mechanic: 'compound', equipment: 'dumbbell', type: 'reps',
  })
  const patch = (p: Partial<CustomExercise>) => setE((x) => ({ ...x, ...p }))
  const weighted = isWeighted(e)
  const save = () => {
    const next = { ...e, name: e.name.trim() }
    update((d) => ({
      ...d,
      custom: exercise ? d.custom.map((x) => (x.id === next.id ? next : x)) : [...d.custom, next],
      plans: exercise ? syncCustom(d.plans, next) : d.plans,
    }))
    notify(exercise ? 'Упражнение изменено' : 'Упражнение добавлено в «Мои»')
    onSaved?.(next)
    onClose()
  }
  return (
    <Modal title={exercise ? 'Изменить упражнение' : 'Новое упражнение'} onClose={onClose}>
      <div className="card space-y-4 p-4">
        <Field label="Название"><input type="text" className="field" aria-label="Название упражнения" maxLength={80} value={e.name} onChange={(x) => patch({ name: x.target.value })} /></Field>
        <Field label="Группа мышц">
          <select className="field" aria-label="Группа мышц упражнения" value={e.muscle} onChange={(x) => { const muscle = x.target.value as Muscle; patch({ muscle, target: TARGETS[muscle][0] }) }}>
            {MUSCLE_IDS.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}
          </select>
        </Field>
        {TARGETS[e.muscle].length > 1 && (
          <Field label="Целевая мышца">
            <select className="field" aria-label="Целевая мышца" value={e.target} onChange={(x) => patch({ target: x.target.value })}>
              {TARGETS[e.muscle].map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
        )}
        <Field label="Тип движения"><Segmented label="Тип движения" value={e.mechanic} options={[['compound', 'Многосуставное'], ['isolation', 'Изолирующее']]} onChange={(mechanic) => patch({ mechanic })} /></Field>
        <Field label="Нагрузка"><Segmented label="Нагрузка" value={weighted ? 'yes' : 'no'} options={[['yes', 'С весом'], ['no', 'Без веса']]} onChange={(x) => patch({ equipment: x === 'yes' ? 'dumbbell' : 'none' })} /></Field>
        <Field label="Снаряд">
          <select className="field" aria-label="Снаряд упражнения" value={e.equipment} onChange={(x) => patch({ equipment: x.target.value as Equipment })}>
            {EQUIPMENT_IDS.filter((id) => EQUIPMENT[id].weighted === weighted).map((id) => <option key={id} value={id}>{EQUIPMENT[id].label}</option>)}
          </select>
        </Field>
        <Field label="Что считать"><Segmented label="Что считать" value={e.type} options={TYPES} onChange={(type) => patch({ type })} /></Field>
      </div>
      <button type="button" className="btn btn-main mt-3 h-14 w-full text-lg" disabled={!e.name.trim()} onClick={save}>Сохранить</button>
    </Modal>
  )
}

/* ── Карточка упражнения из базы ───────────────────── */
export function ExerciseInfo({ exercise: e, onClose }: { exercise: LibraryExercise; onClose: () => void }) {
  const { data, update, notify } = useStore()
  const [mode, setMode] = useState<'plan' | 'edit' | 'delete' | null>(null)
  const heading = useId()
  const own = data.custom.find((c) => c.id === e.id)
  const records = personalRecords(data.workouts).filter((r) => r.key.split('|')[1] === e.id)
  const plans = data.plans.filter((p) => !p.archived)
  if (mode === 'edit' && own) return <ExerciseForm exercise={own} onClose={onClose} />
  if (mode === 'delete')
    return (
      <Confirm title="Удалить упражнение?" danger yes="Удалить" text={`«${e.name}» исчезнет из списка «Мои». В тренировках и журнале оно останется.`}
        onYes={() => { update((d) => ({ ...d, custom: d.custom.filter((c) => c.id !== e.id) })); notify('Упражнение удалено'); onClose() }} onClose={() => setMode(null)} />
    )
  if (mode === 'plan')
    return (
      <Modal title="В какую тренировку?" onClose={() => setMode(null)}>
        <div className="grid gap-2">
          {plans.map((p) => (
            <button key={p.id} type="button" className="btn" onClick={() => {
              update((d) => ({ ...d, plans: patchPlan(d.plans, p.id, (x) => ({ ...x, blocks: [...x.blocks, ...toBlocks(d, [e])] })) }))
              notify(`Добавлено в «${p.name}»`)
              onClose()
            }}>{p.name}</button>
          ))}
        </div>
      </Modal>
    )
  return (
    <Modal title={e.name} onClose={onClose}>
      <div className="space-y-3">
        <dl className="card divide-y divide-line px-4">
          {[
            ['Группа мышц', MUSCLE_LABEL[e.muscle]], ['Целевая мышца', e.target], ['Тип движения', MECHANIC_LABEL[e.mechanic]],
            ['Нагрузка', isWeighted(e) ? 'С весом' : 'Без веса'], ['Снаряд', EQUIPMENT[e.equipment].label],
          ].map(([k, v]) => <div key={k} className="flex min-h-12 items-center justify-between gap-3"><dt className="text-dim">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
        </dl>
        {records.length > 0 && (
          <section className="card p-4" aria-labelledby={heading}>
            <h3 id={heading} className="h2 mb-2">Лучшие подходы</h3>
            <ul className="space-y-1">
              {records.map((r) => <li key={r.key} className="flex justify-between gap-3"><span>{weightLabel(r.weight)} × <b>{num(r.value)}</b> {unit(r.type)}</span><span className="text-sm text-dim">{formatDate(r.date)}</span></li>)}
            </ul>
          </section>
        )}
        <button type="button" className="btn btn-main h-14 w-full text-lg" disabled={!plans.length} onClick={() => setMode('plan')}>{plans.length ? 'Добавить в тренировку' : 'Сначала создай тренировку'}</button>
        {own && (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn" onClick={() => setMode('edit')}>Изменить</button>
            <button type="button" className="btn btn-danger" onClick={() => setMode('delete')}><Icon name="trash" size={18} /> Удалить</button>
          </div>
        )}
      </div>
    </Modal>
  )
}
