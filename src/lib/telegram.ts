import { useEffect, useRef, useState } from 'react'

/** unknown — добавить можно, но Telegram не знает, есть ли уже иконка. */
type HomeIcon = 'unsupported' | 'unknown' | 'added' | 'missed'

/** Нужная нам часть window.Telegram.WebApp. */
interface WebApp {
  colorScheme: 'light' | 'dark'
  ready: () => void
  expand: () => void
  isVersionAtLeast: (v: string) => boolean
  setHeaderColor: (c: string) => void
  setBackgroundColor: (c: string) => void
  setBottomBarColor: (c: string) => void
  disableVerticalSwipes: () => void
  enableClosingConfirmation: () => void
  disableClosingConfirmation: () => void
  onEvent: (e: string, fn: () => void) => void
  offEvent: (e: string, fn: () => void) => void
  openTelegramLink: (url: string) => void
  addToHomeScreen: () => void
  checkHomeScreenStatus: (done: (status: HomeIcon) => void) => void
  BackButton: { show: () => void; hide: () => void; onClick: (fn: () => void) => void }
  HapticFeedback: {
    impactOccurred: (s: 'light' | 'medium' | 'heavy') => void
    notificationOccurred: (s: 'success' | 'warning' | 'error') => void
    selectionChanged: () => void
  }
  CloudStorage: {
    setItem: (key: string, value: string, done: (e: string | null) => void) => void
    getItems: (keys: string[], done: (e: string | null, values?: Record<string, string>) => void) => void
    getKeys: (done: (e: string | null, keys?: string[]) => void) => void
    removeItems: (keys: string[], done: (e: string | null) => void) => void
  }
}

/** Telegram передаёт параметры запуска в адресе. После перезагрузки их хранит sessionStorage. */
const launch = (): URLSearchParams | null => {
  if (typeof location === 'undefined') return null
  const hash = new URLSearchParams(location.hash.slice(1))
  if (hash.has('tgWebAppVersion')) return hash
  try {
    const saved = JSON.parse(sessionStorage.getItem('__telegram__initParams') ?? 'null')
    return saved?.tgWebAppVersion ? new URLSearchParams(saved) : null
  } catch {
    return null
  }
}
const params = launch()
export const inTelegram = params !== null

const initData = new URLSearchParams(params?.get('tgWebAppData') ?? '')
const user = ((): { id?: unknown; first_name?: unknown } | null => {
  try {
    return JSON.parse(initData.get('user') ?? 'null')
  } catch {
    return null
  }
})()

/** У каждого аккаунта на устройстве свои записи. Это лишь имя хранилища, не проверка входа. */
export const accountId = Number.isSafeInteger(user?.id) ? String(user!.id) : ''
export const accountName = typeof user?.first_name === 'string' ? user.first_name.trim().slice(0, 40) : ''

/** То, что пришло по ссылке друга: t.me/бот?startapp=… */
export const startParam = initData.get('start_param') ?? params?.get('tgWebAppStartParam') ?? ''

/** Внутри Telegram открывает выбор чата, на сайте — системное окно или буфер обмена. */
export const shareLink = async (url: string, text: string): Promise<'opened' | 'copied'> => {
  if (app) app.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`)
  else if (navigator.share) await navigator.share({ url, text })
  else {
    await navigator.clipboard.writeText(`${text}\n${url}`)
    return 'copied'
  }
  return 'opened'
}

let app: WebApp | null = null
export const telegram = () => app

/** Скрипт Telegram загружается только внутри Telegram: обычный сайт по-прежнему без внешних запросов. */
export const connectTelegram = async (): Promise<WebApp | null> => {
  if (!inTelegram) return null
  await new Promise<void>((resolve) => {
    const s = document.createElement('script')
    s.src = 'https://telegram.org/js/telegram-web-app.js'
    s.onload = s.onerror = () => resolve()
    setTimeout(resolve, 6000)
    document.head.append(s)
  })
  app = (window as { Telegram?: { WebApp?: WebApp } }).Telegram?.WebApp ?? null
  if (!app) return null
  document.documentElement.dataset.tg = ''
  app.ready()
  app.expand()
  // Иначе прокрутка барабана вниз сворачивает приложение.
  if (app.isVersionAtLeast('7.7')) app.disableVerticalSwipes()
  app.BackButton.onClick(() => backStack.at(-1)?.())
  return app
}

/* Кнопка «Назад» Telegram закрывает то, что открыто последним. */
const backStack: (() => void)[] = []
export const useBack = (onBack: () => void, active = true) => {
  const fn = useRef(onBack)
  useEffect(() => { fn.current = onBack })
  useEffect(() => {
    if (!inTelegram || !active) return
    const entry = () => fn.current()
    backStack.push(entry)
    app?.BackButton.show()
    return () => {
      backStack.splice(backStack.indexOf(entry), 1)
      if (!backStack.length) app?.BackButton.hide()
    }
  }, [active])
}

/** Иконка мини-приложения на экране телефона. null — добавить нельзя или она уже есть. */
export const useHomeIcon = (onAdded: () => void): (() => void) | null => {
  const [status, setStatus] = useState<HomeIcon>('unsupported')
  const done = useRef(onAdded)
  useEffect(() => { done.current = onAdded })
  useEffect(() => {
    if (!app?.isVersionAtLeast('8.0')) return
    const tg = app
    const added = () => {
      setStatus('added')
      done.current()
    }
    tg.onEvent('homeScreenAdded', added)
    tg.checkHomeScreenStatus(setStatus)
    return () => tg.offEvent('homeScreenAdded', added)
  }, [])
  return status === 'missed' || status === 'unknown' ? () => app?.addToHomeScreen() : null
}

/** Лёгкий щелчок при смене значения. На iPhone доступен только внутри Telegram. */
export const hapticTick = () => app?.HapticFeedback.selectionChanged()
