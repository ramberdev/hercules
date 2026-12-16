import { CloudSync, type CloudKV } from './cloud'
import { loadData, serialize, STORAGE_KEY } from './storage'
import { accountId, type telegram } from './telegram'

/** Обёртка над CloudStorage: обещания вместо обратных вызовов и предел ожидания. */
const call = <T>(run: (done: (e: string | null, v?: T) => void) => void) =>
  new Promise<T>((resolve, reject) => {
    const late = setTimeout(() => reject(new Error('Облако Telegram не отвечает')), 12_000)
    run((e, v) => {
      clearTimeout(late)
      if (e) reject(new Error(`Облако Telegram: ${e}`))
      else resolve(v as T)
    })
  })

export const connectCloud = (tg: ReturnType<typeof telegram>): CloudSync | null => {
  if (!tg?.isVersionAtLeast('6.9') || !accountId) return null
  const store = tg.CloudStorage
  const kv: CloudKV = {
    get: async (keys) => {
      const out: Record<string, string> = {}
      for (let i = 0; i < keys.length; i += 40) Object.assign(out, await call<Record<string, string>>((done) => store.getItems(keys.slice(i, i + 40), done)))
      return out
    },
    set: (key, value) => call((done) => store.setItem(key, value, done)),
    keys: () => call((done) => store.getKeys(done)),
    remove: async (keys) => { if (keys.length) await call((done) => store.removeItems(keys, done)) },
  }
  // До запуска интерфейса источник данных — localStorage, потом его сменит StoreProvider.
  const local = { read: () => loadData(localStorage), replace: (fn: Parameters<ConstructorParameters<typeof CloudSync>[1]['replace']>[0]) => localStorage.setItem(STORAGE_KEY, serialize(fn(loadData(localStorage)))) }
  return new CloudSync(kv, local, localStorage, `${STORAGE_KEY}-cloud`)
}
