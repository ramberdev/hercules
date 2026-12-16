import { useState } from 'react'
import { AdviceBanner } from '../components/AdviceBanner'
import { ExerciseBrowser, ExerciseInfo } from '../components/Exercises'
import { MuscleIcon } from '../components/Figure'
import { Confirm, Icon, Modal, PageHeader, Section, Segmented, Stat } from '../components/ui'
import { dayNumber } from '../lib/date'
import { plural, range, unit, weightLabel } from '../lib/format'
import { MUSCLE_LABEL } from '../lib/library'
import { duplicatePlan, exercisesOf, lastDone, minutesOf, newPlan, patchPlan, plansInOrder } from '../lib/plans'
import { hasContent } from '../lib/session'
import { adviceFor, currentVariant } from '../lib/training'
import { useToday } from '../lib/hooks'
import { useNav } from '../nav'
import { useStore } from '../store'
import type { Block, EmomTask, LibraryExercise, Plan } from '../types'

export const taskText = (t: EmomTask) => `${t.reps} × ${t.name}`
export const exercisesCount = (n: number) => `${n} ${plural(n, ['упражнение', 'упражнения', 'упражнений'])}`

export const agoText = (date: string, today: string) => {
  const n = dayNumber(today) - dayNumber(date)
  return n <= 0 ? 'сегодня' : n === 1 ? 'вчера' : `${n} ${plural(n, ['день', 'дня', 'дней'])} назад`
}

/** Строка под названием: сколько упражнений, сколько займёт, когда делали. */
export const usePlanNote = () => {
  const { data } = useStore()
  const today = useToday()
  return (p: Plan) => {
    if (!hasContent(p.blocks)) return 'пока без упражнений'
    const last = lastDone(data.workouts, p.id)
    const n = exercisesOf(p.blocks).length + p.blocks.filter((b) => b.kind === 'emom').length
    return `${exercisesCount(n)} · ~${minutesOf(p.blocks)} мин${last ? ` · ${agoText(last.date, today)}` : ''}`
  }
}

export function WorkoutsScreen() {
  const [tab, setTab] = useState<'plans' | 'exercises'>('plans')
  const [info, setInfo] = useState<LibraryExercise | null>(null)
  return (
    <>
      <h1 className="h1 px-1 pt-2">Тренировки</h1>
      <Segmented label="Раздел" value={tab} options={[['plans', 'Мои тренировки'], ['exercises', 'Упражнения']]} onChange={setTab} />
      {tab === 'plans' ? <Plans /> : <ExerciseBrowser onPick={setInfo} />}
      {info && <ExerciseInfo exercise={info} onClose={() => setInfo(null)} />}
    </>
  )
}

/** Сначала имя, потом упражнения: безымянных пустышек в списке не остаётся. */
export function CreatePlan({ onClose }: { onClose: () => void }) {
  const { update } = useStore()
  const { openPage } = useNav()
  const [name, setName] = useState('')
  const create = () => {
    const p = newPlan(crypto.randomUUID(), name.trim(), Date.now())
    update((d) => ({ ...d, plans: [...d.plans, p] }))
    onClose()
    openPage({ edit: p.id })
  }
  return (
    <Modal title="Новая тренировка" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) create() }}>
        <input type="text" className="field" aria-label="Название тренировки" placeholder="Например, «Грудь и трицепс»" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <button type="submit" className="btn btn-main mt-3 h-14 w-full text-lg" disabled={!name.trim()}>Выбрать упражнения</button>
      </form>
    </Modal>
  )
}

function Plans() {
  const { data } = useStore()
  const { openPage } = useNav()
  const note = usePlanNote()
  const [creating, setCreating] = useState(false)
  const [menu, setMenu] = useState<string | null>(null)
  const [showArchive, setShowArchive] = useState(false)
  const plans = plansInOrder(data.plans, data.workouts)
  const archive = data.plans.filter((p) => p.archived)
  const row = (p: Plan) => (
    <li key={p.id} className="card flex items-center gap-2 p-4">
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openPage({ plan: p.id })}>
        <span className="block text-lg leading-snug font-bold tracking-tight">{p.name}</span>
        <span className="block text-sm text-dim">{note(p)}</span>
        <span className="mt-1 block text-sm text-dim">{[...new Set(exercisesOf(p.blocks).map((e) => MUSCLE_LABEL[e.muscle]))].join(', ')}</span>
      </button>
      <button type="button" className="btn btn-icon" aria-label={`Действия: ${p.name}`} onClick={() => setMenu(p.id)}><Icon name="dots" /></button>
    </li>
  )
  const picked = data.plans.find((p) => p.id === menu)
  return (
    <>
      <button type="button" className="btn btn-main h-14 w-full text-lg" onClick={() => setCreating(true)}><Icon name="plus" size={20} /> Создать тренировку</button>
      {plans.length > 0 ? <ul className="space-y-3">{plans.map(row)}</ul> : (
        <div className="card p-6 text-center text-dim">Тренировок пока нет. Придумай название, выбери упражнения из базы и нажимай «Начать».</div>
      )}
      {archive.length > 0 && (
        <section>
          <button type="button" className="btn btn-quiet px-3 text-dim" aria-expanded={showArchive} onClick={() => setShowArchive(!showArchive)}>Архив · {archive.length} <Icon name={showArchive ? 'up' : 'down'} size={18} /></button>
          {showArchive && <ul className="mt-2 space-y-3">{archive.map(row)}</ul>}
        </section>
      )}
      {creating && <CreatePlan onClose={() => setCreating(false)} />}
      {picked && <PlanMenu plan={picked} onClose={() => setMenu(null)} />}
    </>
  )
}

function PlanMenu({ plan, onClose, onDeleted }: { plan: Plan; onClose: () => void; onDeleted?: () => void }) {
  const { update, notify } = useStore()
  const { openPage } = useNav()
  const [deleting, setDeleting] = useState(false)
  if (deleting)
    return (
      <Confirm title="Удалить тренировку?" danger yes="Удалить" text={`«${plan.name}» исчезнет из списка. Выполненные тренировки останутся в журнале. Если она ещё пригодится, лучше убрать её в архив.`}
        onYes={() => { update((d) => ({ ...d, plans: d.plans.filter((p) => p.id !== plan.id) })); notify('Тренировка удалена'); onClose(); onDeleted?.() }} onClose={onClose} />
    )
  return (
    <Modal title={plan.name} onClose={onClose}>
      <div className="grid gap-2">
        <button type="button" className="btn" onClick={() => { onClose(); openPage({ edit: plan.id }) }}>Редактировать</button>
        <button type="button" className="btn" onClick={() => { update((d) => ({ ...d, plans: [...d.plans, duplicatePlan(plan, () => crypto.randomUUID(), Date.now())] })); notify('Копия создана'); onClose() }}>Создать копию</button>
        <button type="button" className="btn" onClick={() => { update((d) => ({ ...d, plans: patchPlan(d.plans, plan.id, (p) => ({ ...p, archived: !p.archived })) })); notify(plan.archived ? 'Тренировка возвращена' : 'Тренировка в архиве'); onClose() }}>{plan.archived ? 'Вернуть из архива' : 'В архив'}</button>
        <button type="button" className="btn btn-danger" onClick={() => setDeleting(true)}><Icon name="trash" size={18} /> Удалить</button>
      </div>
    </Modal>
  )
}

/* ── Страница тренировки ───────────────────────────── */
export function PlanScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const { data } = useStore()
  const { openPage, startWorkout, resumeWorkout } = useNav()
  const note = usePlanNote()
  const [menu, setMenu] = useState(false)
  const p = data.plans.find((x) => x.id === id)
  if (!p) return <PageHeader title="Тренировка удалена" onBack={onBack} />
  const ready = hasContent(p.blocks)
  const advised = p.blocks.flatMap((b) => (b.kind === 'circuit' ? b.exercises.filter((e) => adviceFor(data.workouts, e, b.restSec)).map((e) => ({ b, e })) : []))
  return (
    <>
      <PageHeader title="Тренировка" onBack={onBack} aside={<button type="button" className="btn btn-icon" aria-label="Действия с тренировкой" onClick={() => setMenu(true)}><Icon name="dots" /></button>} />
      <div className="px-1">
        <h2 className="h1">{p.name}</h2>
        <p className="mt-1 text-dim">{note(p)}{p.archived && ' · в архиве'}</p>
      </div>
      {data.active ? (
        <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={resumeWorkout}><Icon name="play" size={20} /> {data.active.workoutId === p.id ? 'Продолжить' : `Продолжить «${data.active.name}»`}</button>
      ) : (
        <button type="button" className="btn btn-main h-16 w-full text-lg" disabled={!ready} onClick={() => startWorkout(p.id)}><Icon name="play" size={20} /> Начать</button>
      )}
      {advised.map(({ b, e }) => <AdviceBanner key={e.id} ex={e} blockId={b.id} blockRest={b.restSec} showName />)}
      <Section title="Упражнения" aside={<button type="button" className="btn btn-quiet -my-2 px-3 text-sm text-dim" onClick={() => openPage({ edit: p.id })}>Изменить <Icon name="right" size={16} /></button>}>
        <div className="space-y-3">
          {p.blocks.map((b) => <BlockView key={b.id} block={b} />)}
          {!p.blocks.length && <button type="button" className="btn w-full" onClick={() => openPage({ edit: p.id })}><Icon name="plus" size={18} /> Добавить упражнения</button>}
        </div>
      </Section>
      {menu && <PlanMenu plan={p} onClose={() => setMenu(false)} onDeleted={onBack} />}
    </>
  )
}

const BlockView = ({ block: b }: { block: Block }) => (
  <div className="card p-4">
    {b.kind === 'emom' ? (
      <>
        <div className="flex items-baseline justify-between"><span className="font-semibold">EMOM</span><Stat label="" value={`${b.minutes} мин`} /></div>
        <p className="text-sm text-dim">Нечётные: {b.odd.map(taskText).join(' + ') || 'отдых'}</p>
        <p className="text-sm text-dim">Чётные: {b.even.map(taskText).join(' + ') || 'отдых'}</p>
      </>
    ) : (
      <>
        {b.exercises.length > 1 && <p className="mb-2 text-sm text-dim">Суперсет, {b.rounds} {plural(b.rounds, ['круг', 'круга', 'кругов'])}</p>}
        <ul className="space-y-3">
          {b.exercises.map((e) => {
            const v = currentVariant(e)
            return (
              <li key={e.id} className="flex items-center gap-3">
                <MuscleIcon muscle={e.muscle} />
                <div className="min-w-0"><div className="leading-snug font-semibold">{v.name}</div><div className="text-sm text-dim">{b.rounds} × {range(v.min, v.max)} {unit(v.type)} · {weightLabel(v.weight)}</div></div>
              </li>
            )
          })}
        </ul>
      </>
    )}
  </div>
)

