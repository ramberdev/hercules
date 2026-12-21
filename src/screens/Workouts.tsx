import { useState } from 'react'
import { AdviceBanner } from '../components/AdviceBanner'
import { ExerciseBrowser, ExerciseInfo, ExerciseSheet } from '../components/Exercises'
import { MuscleIcon } from '../components/Figure'
import { useSharePlan } from '../components/Friends'
import { MuscleWheel } from '../components/MuscleWheel'
import { Confirm, Icon, Modal, PageHeader, Section, Stat } from '../components/ui'
import { dayNumber, weekNumber, weekStart } from '../lib/date'
import { plural, range, unit, weightLabel } from '../lib/format'
import { MUSCLE_LABEL, type ExerciseRef } from '../lib/library'
import { duplicatePlan, exercisesOf, lastDone, minutesOf, newPlan, patchPlan, plannedSets, plansInOrder, setsOf } from '../lib/plans'
import { hasContent } from '../lib/session'
import { adviceFor, currentVariant } from '../lib/training'
import { useToday } from '../lib/hooks'
import { useNav } from '../nav'
import { WeekStrip } from './Home'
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

export function WorkoutsScreen({ section, onBack }: { section: 'plans' | 'exercises'; onBack: () => void }) {
  const [info, setInfo] = useState<LibraryExercise | null>(null)
  return (
    <>
      <PageHeader title={section === 'plans' ? 'Тренировки' : 'Упражнения'} onBack={onBack} />
      {section === 'plans' ? <Plans /> : <ExerciseBrowser onPick={setInfo} />}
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

const ThisWeek = () => {
  const { data } = useStore()
  const { openPage } = useNav()
  const today = useToday()
  const start = weekStart(today)
  const done = data.workouts.filter((w) => w.date >= start && w.date <= today).length
  const planned = data.settings.trainingDays.length
  const goal = planned >= done && planned ? `${done} из ${planned} ${plural(planned, ['тренировки', 'тренировок', 'тренировок'])}` : `${done} ${plural(done, ['тренировка', 'тренировки', 'тренировок'])}${planned ? ` при плане ${planned}` : ''}`
  return (
    <section className="card p-4">
      <p className="text-sm">Текущая неделя</p>
      <h2 className="text-xl font-bold tracking-tight">{goal}</h2>
      <div className="mt-3 flex items-center gap-3 border-t border-line pt-3">
        <div className="min-w-0 flex-1"><WeekStrip date={today} today={today} /></div>
        <button type="button" className="btn glass-on shrink-0 border-0 px-3" onClick={() => openPage('journal')} aria-label={`Журнал, неделя ${weekNumber(today)}`}><Icon name="calendar" size={20} /> {weekNumber(today)}</button>
      </div>
    </section>
  )
}

const Plans = () => {
  const { data } = useStore()
  const { openPage, createPlan, startWorkout, resumeWorkout } = useNav()
  const note = usePlanNote()
  const [menu, setMenu] = useState<string | null>(null)
  const [showArchive, setShowArchive] = useState(false)
  const plans = plansInOrder(data.plans, data.workouts)
  const archive = data.plans.filter((p) => p.archived)
  const { active } = data
  // Идущая тренировка показывается своим снимком: её шаблон могли уже изменить или удалить.
  const next = active ? { id: active.workoutId, name: active.name, blocks: active.blocks } : plans[0]
  const saved = next && data.plans.find((p) => p.id === next.id)
  const others = plans.filter((p) => p.id !== next?.id)
  const picked = data.plans.find((p) => p.id === menu)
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
  return (
    <>
      <ThisWeek />
      {next ? (
        <section className="card space-y-3 p-4" aria-label={next.name}>
          <div className="flex gap-2">
            <button type="button" className="btn glass-on min-w-0 flex-1 justify-between border-0 bg-mist px-4" disabled={!saved} onClick={() => openPage({ plan: next.id })}>
              <span className="truncate text-lg">{next.name}</span>
              <span className="flex shrink-0 items-center gap-1 font-medium">Подробнее <Icon name="right" size={18} /></span>
            </button>
            {saved && <button type="button" className="btn btn-icon" aria-label={`Действия: ${next.name}`} onClick={() => setMenu(next.id)}><Icon name="dots" /></button>}
          </div>
          <div className="rounded-3xl border border-edge p-2"><MuscleWheel sets={plannedSets(next.blocks)} /></div>
          <div className="grid grid-cols-3 gap-2">
            <span className="pill px-1"><Icon name="timer" size={18} /> {minutesOf(next.blocks)} мин</span>
            <span className="pill px-1" aria-label={exercisesCount(exercisesOf(next.blocks).length)}><Icon name="list" size={18} /> {exercisesOf(next.blocks).length} упр.</span>
            <span className="pill px-1"><Icon name="repeat" size={18} /> {setsOf(next.blocks)} {plural(setsOf(next.blocks), ['сет', 'сета', 'сетов'])}</span>
          </div>
          {active
            ? <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={resumeWorkout}>Продолжить тренировку</button>
            : hasContent(next.blocks)
              ? <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={() => startWorkout(next.id)}>Начать тренировку</button>
              : <button type="button" className="btn btn-main h-16 w-full text-lg" onClick={() => openPage({ edit: next.id })}>Добавить упражнения</button>}
        </section>
      ) : (
        <section className="card p-6 text-center">
          <p className="text-dim">Тренировок пока нет. Придумай название, выбери упражнения из базы и нажимай «Начать».</p>
          <button type="button" className="btn btn-main mt-4 h-14 w-full text-lg" onClick={createPlan}><Icon name="plus" size={20} /> Создать тренировку</button>
        </section>
      )}
      {others.length > 0 && <Section title="Другие тренировки"><ul className="space-y-3">{others.map(row)}</ul></Section>}
      {archive.length > 0 && (
        <section>
          <button type="button" className="btn btn-quiet px-3 text-dim" aria-expanded={showArchive} onClick={() => setShowArchive(!showArchive)}>Архив · {archive.length} <Icon name={showArchive ? 'up' : 'down'} size={18} /></button>
          {showArchive && <ul className="mt-2 space-y-3">{archive.map(row)}</ul>}
        </section>
      )}
      {picked && <PlanMenu plan={picked} onClose={() => setMenu(null)} />}
    </>
  )
}

function PlanMenu({ plan, onClose, onDeleted }: { plan: Plan; onClose: () => void; onDeleted?: () => void }) {
  const { update, notify } = useStore()
  const { openPage } = useNav()
  const [deleting, setDeleting] = useState(false)
  const sharePlan = useSharePlan()
  if (deleting)
    return (
      <Confirm title="Удалить тренировку?" danger yes="Удалить" text={`«${plan.name}» исчезнет из списка. Выполненные тренировки останутся в журнале. Если она ещё пригодится, лучше убрать её в архив.`}
        onYes={() => { update((d) => ({ ...d, plans: d.plans.filter((p) => p.id !== plan.id) })); notify('Тренировка удалена'); onClose(); onDeleted?.() }} onClose={onClose} />
    )
  return (
    <Modal title={plan.name} onClose={onClose}>
      <div className="grid gap-2">
        <button type="button" className="btn" onClick={() => { onClose(); openPage({ edit: plan.id }) }}>Редактировать</button>
        <button type="button" className="btn" disabled={!hasContent(plan.blocks)} onClick={() => { void sharePlan(plan); onClose() }}><Icon name="share" size={18} /> Поделиться ссылкой</button>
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
  const [open, setOpen] = useState<ExerciseRef | null>(null)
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
          {p.blocks.map((b) => <BlockView key={b.id} block={b} onOpen={setOpen} />)}
          {!p.blocks.length && <button type="button" className="btn w-full" onClick={() => openPage({ edit: p.id })}><Icon name="plus" size={18} /> Добавить упражнения</button>}
        </div>
      </Section>
      {menu && <PlanMenu plan={p} onClose={() => setMenu(false)} onDeleted={onBack} />}
      {open && <ExerciseSheet exercise={open} onClose={() => setOpen(null)} />}
    </>
  )
}

const BlockView = ({ block: b, onOpen }: { block: Block; onOpen: (e: ExerciseRef) => void }) => (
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
              <li key={e.id}><button type="button" className="flex min-h-12 w-full items-center gap-3 text-left" onClick={() => onOpen({ id: v.id, name: v.name, muscle: e.muscle, type: v.type })}>
                <MuscleIcon muscle={e.muscle} />
                <div className="min-w-0"><div className="leading-snug font-semibold">{v.name}</div><div className="text-sm text-dim">{b.rounds} × {range(v.min, v.max)} {unit(v.type)} · {weightLabel(v.weight)}</div></div>
                <span className="ml-auto text-dim"><Icon name="right" size={18} /></span>
              </button></li>
            )
          })}
        </ul>
      </>
    )}
  </div>
)

