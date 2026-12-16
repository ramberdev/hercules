import { createContext, use } from 'react'
import type { WorkoutId } from './types'

export type Tab = 'home' | 'stats' | 'body'
export type Page = 'journal' | 'settings' | 'program'
export type SheetKind = 'steps' | 'sleep' | 'activity' | 'water' | 'measure'

export interface Nav {
  openSheet: (kind: SheetKind, date?: string) => void
  openPage: (page: Page) => void
  startWorkout: (id: WorkoutId) => void
  resumeWorkout: () => void
}

export const NavContext = createContext<Nav | null>(null)
export const useNav = () => {
  const n = use(NavContext)
  if (!n) throw new Error('NavContext не найден')
  return n
}
