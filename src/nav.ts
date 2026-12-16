import { createContext, use } from 'react'

export type Tab = 'home' | 'workouts' | 'stats' | 'body'
export type Section = 'plans' | 'exercises'
/** plan — страница тренировки, edit — её редактор */
export type Page = 'journal' | 'settings' | { plan: string } | { edit: string }
export type SheetKind = 'steps' | 'sleep' | 'activity' | 'water' | 'measure'

export interface Nav {
  openSheet: (kind: SheetKind, date?: string) => void
  openPage: (page: Page) => void
  goTo: (tab: Tab) => void
  createPlan: () => void
  startWorkout: (planId: string) => void
  resumeWorkout: () => void
}

export const NavContext = createContext<Nav | null>(null)
export const useNav = () => {
  const n = use(NavContext)
  if (!n) throw new Error('NavContext не найден')
  return n
}
