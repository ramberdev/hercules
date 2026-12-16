/** Все даты: локальный часовой пояс, строка YYYY-MM-DD. */
const pad = (n: number) => String(n).padStart(2, '0')

export const toKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const fromKey = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const isDateKey = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toKey(fromKey(s)) === s

export const addDays = (key: string, n: number): string => {
  const d = fromKey(key)
  return toKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}

/** Порядковый номер дня: через UTC, чтобы перевод часов не съедал сутки. */
export const dayNumber = (key: string): number => {
  const d = fromKey(key)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
}

export const weekday = (key: string): number => fromKey(key).getDay()

/** Понедельник недели, в которую входит дата. */
export const weekStart = (key: string): string => addDays(key, -((weekday(key) + 6) % 7))

export const formatDate = (key: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }) =>
  fromKey(key).toLocaleDateString('ru-RU', opts)

export const formatClock = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const rest = `${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
  return h ? `${h}:${rest}` : rest
}

/** Номер недели ISO: неделя принадлежит году, в который попал её четверг. */
export const weekNumber = (key: string): number => {
  const thursday = addDays(weekStart(key), 3)
  return Math.floor((dayNumber(thursday) - dayNumber(`${thursday.slice(0, 4)}-01-01`)) / 7) + 1
}
