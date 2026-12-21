import type { Friend } from '../types'

/** Новый счёт заменяет прежний того же человека. Старая ссылка свежую запись не перебивает. */
export const addScore = (friends: Friend[], f: Friend): Friend[] => {
  const old = friends.find((x) => x.id === f.id)
  if (old && (old.week > f.week || (old.week === f.week && old.workouts > f.workouts))) return friends
  return [...friends.filter((x) => x.id !== f.id), f]
}

export const ranking = (friends: Friend[], week: string) =>
  friends.filter((f) => f.week === week).sort((a, b) => b.workouts - a.workouts || b.kg - a.kg || a.name.localeCompare(b.name, 'ru'))
