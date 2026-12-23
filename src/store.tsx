import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppData } from './types'
import type { CloudSync } from './lib/cloud'
import { telegram } from './lib/telegram'
import { restoreAfterReload } from './lib/session'
import { defaultData, loadData, parseData, serialize, STORAGE_KEY } from './lib/storage'
import { listPhotos, replacePhotos } from './lib/photos'
import { toKey } from './lib/date'

export interface Toast {
  id: number
  text: string
  detail?: string
  tone: 'info' | 'error' | 'record'
}

interface Store {
  data: AppData
  update: (fn: (d: AppData) => AppData) => void
  /** удаляет всё: записи, фото, облако. true — готово, false — облако сотрётся, когда появится связь */
  wipe: () => Promise<boolean>
  /** облако Telegram, вне Telegram его нет */
  cloud: CloudSync | null
  toast: Toast | null
  notify: (text: string, tone?: Toast['tone'], detail?: string) => void
}

const Ctx = createContext<Store | null>(null)
let toastId = 0

export function StoreProvider({ children, cloud }: { children: ReactNode; cloud: CloudSync | null }) {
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

  const latest = useRef(data)
  useLayoutEffect(() => {
    latest.current = data
    cloud?.changed(data)
  }, [data, cloud])

  useEffect(() => {
    if (!cloud) return
    cloud.attach({ read: () => latest.current, replace: setData, wiped: (at) => {
      const day = toKey(new Date(at))
      localStorage.removeItem(`${STORAGE_KEY}-backup`)
      void listPhotos().then((list) => replacePhotos(list.filter((p) => p.date > day))).catch(() => {})
    } })
    // Ушли из приложения — отправляем сразу, вернулись — смотрим, нет ли правок с другого устройства.
    const check = () => void cloud.sync()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    const tg = telegram()
    const guard = () => (cloud.getStatus().state === 'saving' ? tg?.enableClosingConfirmation() : tg?.disableClosingConfirmation())
    const stop = cloud.subscribe(guard)
    check()
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
      stop()
    }
  }, [cloud])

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

  const wipe = useCallback(async () => {
    const empty = defaultData()
    // Сразу на диск: если приложение закроют в эту секунду, старые записи не должны вернуться.
    localStorage.setItem(STORAGE_KEY, serialize(empty))
    localStorage.removeItem(`${STORAGE_KEY}-backup`)
    localStorage.removeItem('hercules-steps-tip')
    const cloudDone = cloud?.wipe()
    setData(empty)
    await replacePhotos([])
    if (!cloudDone) return true
    // Без связи облако молчит до 12 секунд: столько не ждём, очистка доедет сама.
    return Promise.race([cloudDone.then(() => cloud?.getStatus().state !== 'error'), new Promise<boolean>((r) => setTimeout(() => r(false), 5000))])
  }, [cloud])

  const value = useMemo(() => ({ data, update: setData, wipe, cloud, toast, notify }), [data, wipe, cloud, toast, notify])
  return <Ctx value={value}>{children}</Ctx>
}

export const useStore = () => {
  const s = use(Ctx)
  if (!s) throw new Error('StoreProvider не найден')
  return s
}
