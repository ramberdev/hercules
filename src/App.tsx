import { useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Toasts } from './components/Celebration'
import { Icon, type IconName } from './components/ui'
import { hasContent, resume, startSession } from './lib/session'
import { HistoryScreen } from './screens/History'
import { ProgressScreen } from './screens/Progress'
import { SettingsScreen } from './screens/Settings'
import { Summary } from './screens/Summary'
import { TodayScreen } from './screens/Today'
import { Workout } from './screens/Workout'
import { useStore } from './store'
import type { WorkoutId } from './types'

const TABS = [
  ['today', 'Сегодня', 'bolt'],
  ['progress', 'Прогресс', 'chart'],
  ['history', 'История', 'list'],
  ['settings', 'Настройки', 'gear'],
] as const satisfies [string, string, IconName][]
type Tab = (typeof TABS)[number][0]

export function App() {
  const { data, update, notify } = useStore()
  const [tab, setTab] = useState<Tab>('today')
  // После перезагрузки посреди подхода сразу возвращаемся в тренировку.
  const [training, setTraining] = useState(() => data.active !== null && data.active.pausedAt === null)
  const [summaryId, setSummaryId] = useState<string | null>(null)
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()

  const summary = data.workouts.find((w) => w.id === summaryId)
  const overlay = (training && data.active) || summary

  const start = (id: WorkoutId) => {
    if (!hasContent(data.program[id])) {
      notify(`В тренировке ${id} нет упражнений`, 'error', 'Добавь их в настройках программы')
      return
    }
    update((d) => ({ ...d, active: startSession(d.program, id, Date.now(), crypto.randomUUID()) }))
    setTraining(true)
  }
  const proceed = () => {
    update((d) => (d.active ? { ...d, active: resume(d.active, Date.now()) } : d))
    setTraining(true)
  }
  const go = (t: Tab) => {
    setTab(t)
    window.scrollTo(0, 0)
  }

  return (
    <>
      <div inert={!!overlay}>
        <main className="mx-auto max-w-[480px] space-y-4 px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-[calc(env(safe-area-inset-bottom)+6.5rem)]">
          {needRefresh && (
            <div className="glass flex items-center justify-between gap-3 p-3">
              <span>Доступна новая версия</span>
              <button type="button" className="btn btn-on" onClick={() => void updateServiceWorker(true)}>Обновить</button>
            </div>
          )}
          {tab === 'today' && <TodayScreen onStart={start} onResume={proceed} />}
          {tab === 'progress' && <ProgressScreen />}
          {tab === 'history' && <HistoryScreen />}
          {tab === 'settings' && <SettingsScreen />}
        </main>
        <nav aria-label="Разделы" className="fixed inset-x-0 bottom-0 z-30 border-t border-cyan/15 bg-void/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg">
          <div className="mx-auto grid max-w-[480px] grid-cols-4">
            {TABS.map(([id, label, icon]) => (
              <button
                key={id} type="button" onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors ${tab === id ? 'glow-cyan' : 'text-dim'}`}
              >
                <Icon name={icon} size={24} />
                {label}
              </button>
            ))}
          </div>
        </nav>
      </div>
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
        <Summary
          workout={summary}
          onClose={() => {
            setSummaryId(null)
            go('today')
          }}
        />
      )}
      <Toasts />
    </>
  )
}
