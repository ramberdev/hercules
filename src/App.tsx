import { useEffect, useMemo, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Toasts } from './components/Celebration'
import { Incoming } from './components/Friends'
import { Sheet } from './components/Sheets'
import { Icon, SlidingPill, type IconName } from './components/ui'
import { useToday } from './lib/hooks'
import { useLeave } from './lib/motion'
import { useBack } from './lib/telegram'
import { applyTheme } from './lib/theme'
import { hasContent, resume, startSession } from './lib/session'
import { NavContext, type Nav, type Page, type Section, type SheetKind, type Tab } from './nav'
import { BodyScreen } from './screens/Body'
import { HomeScreen } from './screens/Home'
import { JournalScreen } from './screens/Journal'
import { PlanEditor } from './screens/PlanEditor'
import { SettingsScreen } from './screens/Settings'
import { StatsScreen } from './screens/Stats'
import { Summary } from './screens/Summary'
import { Workout } from './screens/Workout'
import { CreatePlan, PlanScreen, WorkoutsScreen } from './screens/Workouts'
import { useStore } from './store'

const TABS: [Tab, string, IconName][] = [['home', 'Главная', 'home'], ['workouts', 'Тренировки', 'dumbbell'], ['stats', 'Статистика', 'stats'], ['body', 'Тело', 'body']]
const SECTIONS: [Section | 'create', string, IconName][] = [['plans', 'Мои тренировки', 'dumbbell'], ['create', 'Создать', 'plus'], ['exercises', 'Упражнения', 'library']]
const MENU: [SheetKind | 'workout', string, IconName][] = [
  ['activity', 'Активность', 'flame'], ['measure', 'Вес и замеры', 'ruler'], ['workout', 'Тренировка', 'dumbbell'], ['sleep', 'Сон', 'moon'], ['steps', 'Шаги', 'steps'], ['water', 'Вода', 'drop'],
]

const NavButton = ({ label, icon, on, onClick }: { label: string; icon: IconName; on: boolean; onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-current={on ? 'page' : undefined} className={`tab relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-full text-xs font-medium ${on ? 'tab-on' : ''}`}>
    <Icon name={icon} size={23} />{label}
  </button>
)

const AddMenu = ({ onClose, onPick }: { onClose: () => void; onPick: (kind: SheetKind | 'workout') => void }) => {
  const ref = useRef<HTMLDivElement>(null)
  useLeave(ref, 'fade')
  useBack(onClose)
  const pop = (i: number) => ({ animationDelay: `${(MENU.length - i) * 28}ms` })
  return (
    <div ref={ref} className="fade-in fixed inset-0 z-40 bg-bg/70 backdrop-blur-2xl" role="dialog" aria-modal="true" aria-label="Добавить" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="mx-auto flex h-full max-w-[480px] flex-col items-end justify-end gap-3 px-4 pb-[calc(var(--safe-b)+5.25rem)]">
        {MENU.map(([kind, label, icon], i) => (
          <button key={kind} type="button" autoFocus={i === 0} className="menu-in flex items-center gap-4 text-lg font-medium" style={pop(i)} onClick={() => onPick(kind)}>
            {label}<span className="float grid size-14 place-items-center rounded-full"><Icon name={icon} size={24} /></span>
          </button>
        ))}
        <button type="button" className="spin-in float grid size-14 place-items-center rounded-full" aria-label="Закрыть меню"><Icon name="close" size={24} /></button>
      </div>
    </div>
  )
}

export function App() {
  const { data, update, notify } = useStore()
  const today = useToday()
  const [tab, setTab] = useState<Tab>('home')
  // Куда сдвигается экран: вглубь, назад или вбок между вкладками.
  const [move, setMove] = useState('page-tab')
  const [section, setSection] = useState<Section>('plans')
  const [creating, setCreating] = useState(false)
  const [pages, setPages] = useState<Page[]>([])
  const [sheet, setSheet] = useState<{ kind: SheetKind; date: string } | null>(null)
  const [menu, setMenu] = useState(false)
  // После перезагрузки посреди подхода сразу возвращаемся в тренировку.
  const [training, setTraining] = useState(() => data.active !== null && data.active.pausedAt === null)
  const [summaryId, setSummaryId] = useState<string | null>(null)
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()

  const go = (t: Tab) => {
    setMove('page-tab')
    setTab(t)
    setSection('plans')
    setPages([])
    window.scrollTo(0, 0)
  }
  useEffect(() => applyTheme(data.settings.theme), [data.settings.theme])

  const nav = useMemo<Nav>(() => ({
    goTo: go,
    createPlan: () => setCreating(true),
    openSheet: (kind, date) => setSheet({ kind, date: date ?? today }),
    openPage: (page) => {
      setMove('page-push')
      setPages((p) => [...p, page])
      window.scrollTo(0, 0)
    },
    startWorkout: (id) => {
      const plan = data.plans.find((p) => p.id === id)
      if (!plan || !hasContent(plan.blocks)) {
        notify('В тренировке нет упражнений', 'error', 'Добавь их в редакторе')
        return
      }
      update((d) => ({ ...d, active: startSession(plan, d.workouts, Date.now(), crypto.randomUUID()) }))
      setTraining(true)
    },
    resumeWorkout: () => {
      update((d) => (d.active ? { ...d, active: resume(d.active, Date.now()) } : d))
      setTraining(true)
    },
  }), [data.plans, notify, today, update])

  const back = () => {
    setMove('page-back')
    setPages((p) => p.slice(0, -1))
    window.scrollTo(0, 0)
  }

  const openSection = (s: Section) => {
    go('workouts')
    setSection(s)
  }
  const page = pages.at(-1)
  useBack(() => go('home'), tab === 'workouts')
  useBack(back, pages.length > 0)
  const where = page ? JSON.stringify(page) : `${tab}/${section}`
  const summary = data.workouts.find((w) => w.id === summaryId)
  const overlay = (training && data.active) || summary

  return (
    <NavContext value={nav}>
      <div inert={!!overlay || menu}>
        <main className="mx-auto max-w-[480px] space-y-4 px-4 pb-[calc(var(--safe-b)+10rem)]">
          {needRefresh && (
            <div className="card mt-[calc(var(--safe-t)+0.75rem)] flex items-center justify-between gap-3 p-3 pl-4">
              <span>Доступна новая версия</span>
              <button type="button" className="btn btn-main" onClick={() => void updateServiceWorker(true)}>Обновить</button>
            </div>
          )}
          <div key={where} className={`${move} space-y-4`}>
          {page === 'journal' ? <JournalScreen onBack={back} />
            : page === 'settings' ? <SettingsScreen onBack={back} />
            : page && 'plan' in page ? <PlanScreen key={page.plan} id={page.plan} onBack={back} />
            : page ? <PlanEditor key={page.edit} id={page.edit} onBack={back} />
            : tab === 'workouts' ? <WorkoutsScreen section={section} onBack={() => go('home')} />
            : tab === 'home' ? <HomeScreen />
            : tab === 'stats' ? <StatsScreen />
            : <BodyScreen />}
          </div>
        </main>
        <div className="dock pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[480px] px-4 pb-[calc(var(--safe-b)+0.75rem)]">
          {!page && tab !== 'workouts' && (
            <div className="mb-2 flex justify-end">
              <button type="button" className="float pointer-events-auto grid size-14 place-items-center rounded-full" onClick={() => setMenu(true)} aria-label="Добавить запись"><Icon name="plus" size={26} /></button>
            </div>
          )}
          <nav aria-label="Разделы" key={tab === 'workouts' ? 'sections' : 'tabs'} className={`dock-in float pointer-events-auto relative grid rounded-full p-1 ${tab === 'workouts' ? 'grid-cols-3' : 'grid-cols-4'}`}>
            {tab === 'workouts'
              ? <SlidingPill count={3} index={page ? -1 : SECTIONS.findIndex(([id]) => id === section)} />
              : <SlidingPill count={4} index={page ? -1 : TABS.findIndex(([id]) => id === tab)} />}
            {tab === 'workouts'
              ? SECTIONS.map(([id, label, icon]) => <NavButton key={id} label={label} icon={icon} on={section === id && !page} onClick={() => (id === 'create' ? setCreating(true) : openSection(id))} />)
              : TABS.map(([id, label, icon]) => <NavButton key={id} label={label} icon={icon} on={tab === id && !page} onClick={() => go(id)} />)}
          </nav>
        </div>
      </div>

      {menu && (
        <AddMenu
          onClose={() => setMenu(false)}
          onPick={(kind) => {
            if (kind !== 'workout') nav.openSheet(kind)
            else if (data.active) nav.resumeWorkout()
            else go('workouts')
          }}
        />
      )}
      {creating && <CreatePlan onClose={() => setCreating(false)} />}
      {sheet && <Sheet kind={sheet.kind} date={sheet.date} onClose={() => setSheet(null)} />}
      {training && data.active && (
        <Workout
          session={data.active}
          onExit={() => setTraining(false)}
          onFinished={(id) => {
            setTraining(false)
            setSummaryId(id)
          }}
        />
      )}
      {summary && !(training && data.active) && (
        <Summary workout={summary} onClose={() => { setSummaryId(null); go('home') }} />
      )}
      <Incoming />
      <Toasts />
    </NavContext>
  )
}
