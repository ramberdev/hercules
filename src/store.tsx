import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AppData } from './types'
import { restoreAfterReload } from './lib/session'
import { loadData, parseData, serialize, STORAGE_KEY } from './lib/storage'

export interface Toast {
  id: number
  text: string
  detail?: string
  tone: 'info' | 'error' | 'record'
}

interface Store {
  data: AppData
  update: (fn: (d: AppData) => AppData) => void
  toast: Toast | null
  notify: (text: string, tone?: Toast['tone'], detail?: string) => void
}

const Ctx = createContext<Store | null>(null)
let toastId = 0

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => {
    const d = loadData(localStorage)
    return d.active ? { ...d, active: restoreAfterReload(d.active, Date.now()) } : d
  })
  const [toast, setToast] = useState<Toast | null>(null)

  const notify = useCallback<Store['notify']>((text, tone = 'info', detail) => {
    setToast({ id: ++toastId, text, tone, detail })
  }, [])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), toast.tone === 'info' ? 2500 : 4500)
    return () => clearTimeout(id)
  }, [toast])

  useEffect(() => {
    const text = serialize(data)
    if (localStorage.getItem(STORAGE_KEY) === text) return
    try {
      localStorage.setItem(STORAGE_KEY, text)
    } catch {
      notify('Не удалось сохранить данные', 'error', 'В браузере закончилось место. Сделай экспорт в настройках')
    }
  }, [data, notify])

  // Вторая открытая вкладка не должна затирать изменения первой.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return
      const res = parseData(e.newValue)
      if (res.ok) setData(res.data)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  const value = useMemo(() => ({ data, update: setData, toast, notify }), [data, toast, notify])
  return <Ctx value={value}>{children}</Ctx>
}

export const useStore = () => {
  const s = use(Ctx)
  if (!s) throw new Error('StoreProvider не найден')
  return s
}
