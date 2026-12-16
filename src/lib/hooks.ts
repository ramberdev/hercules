import { useEffect, useState } from 'react'
import { toKey } from './date'

/** Текущее время, обновляется, пока active = true. */
export const useNow = (active: boolean, ms = 200) => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, ms)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [active, ms])
  return now
}

/** Сегодняшняя дата: переключается сама, если приложение открыто через полночь. */
export const useToday = () => toKey(new Date(useNow(true, 30_000)))

/** Держит экран включённым. Возвращает false, если браузер этого не умеет или отказал. */
export const useWakeLock = (active: boolean) => {
  const [held, setHeld] = useState(true)
  useEffect(() => {
    if (!active) return
    let lock: WakeLockSentinel | null = null
    let stopped = false
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (stopped) return void next.release()
        lock = next
        setHeld(true)
      } catch {
        if (!stopped) setHeld(false)
      }
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release().catch(() => {})
    }
  }, [active])
  return held
}
