export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5]
export const BARS = [20, 15, 10]

/** Наименьший набор блинов на одну сторону. Если ровно не набрать, берёт ближайший вес снизу; rest — сколько не хватает всего. */
export const platesFor = (total: number, bar: number, plates: number[]): { side: number[]; rest: number } | null => {
  if (total < bar) return null
  // Считаем в сотых килограмма, чтобы 1,25 не копило ошибку. Жадный выбор ошибается на неполных наборах: 30 из [25, 15].
  const goal = Math.floor(Math.round((total - bar) * 100) / 2)
  const sizes = plates.map((p) => Math.round(p * 100)).sort((a, b) => b - a)
  const best: (number[] | undefined)[] = [[]]
  let top = 0
  for (let w = 25; w <= goal; w += 25)
    for (const p of sizes) {
      const from = w >= p ? best[w - p] : undefined
      const now = best[w]
      if (from && (!now || from.length + 1 < now.length)) {
        best[w] = [...from, p]
        top = w
      }
    }
  return { side: best[top]!.toSorted((a, b) => b - a).map((p) => p / 100), rest: Math.round((total - bar) * 100 - top * 2) / 100 }
}
