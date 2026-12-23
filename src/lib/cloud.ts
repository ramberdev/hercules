import type { AppData } from '../types'
import { addScore } from './friends'
import { defaultData, parseData } from './storage'

/**
 * Синхронизация с облаком Telegram: до 1024 записей по 4096 символов на человека.
 * Данные сжимаются и режутся на куски. Куски каждой версии лежат под своими именами,
 * а запись meta, указывающая на них, меняется последней: обрыв посередине ничего не портит.
 */
export interface CloudKV {
  get: (keys: string[]) => Promise<Record<string, string>>
  set: (key: string, value: string) => Promise<void>
  keys: () => Promise<string[]>
  remove: (keys: string[]) => Promise<void>
}

const CHUNK = 4096
const MAX_KEYS = 480
const META = 'meta'
const PARTS = ['main', 'live'] as const
type PartName = (typeof PARTS)[number]
interface Part { rev: string; n: number }
/** wipe — когда аккаунт в последний раз очистили: всё, что записано раньше, другие устройства должны выбросить. */
interface Meta { v: 1; rev: string; at: number; wipe?: number; main: Part; live: Part }

const toBase64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
const pipe = async (bytes: Uint8Array, through: GenericTransformStream) =>
  new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(through as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer())

/** Первый символ — способ упаковки: старые телефоны не умеют сжимать. */
export const encode = async (text: string): Promise<string> => {
  const raw = new TextEncoder().encode(text)
  return typeof CompressionStream === 'undefined' ? `r${toBase64(raw)}` : `g${toBase64(await pipe(raw, new CompressionStream('gzip')))}`
}
export const decode = async (packed: string): Promise<string> => {
  const bytes = Uint8Array.from(atob(packed.slice(1)), (c) => c.charCodeAt(0))
  return new TextDecoder().decode(packed[0] === 'g' ? await pipe(bytes, new DecompressionStream('gzip')) : bytes)
}

/** Идущая тренировка меняется каждый подход, история редко, поэтому они хранятся отдельно. */
const split = ({ active, ...rest }: AppData): Record<PartName, string> => ({ main: JSON.stringify(rest), live: JSON.stringify(active) })
/** Отметка «приложение живо» тикает каждые 10 секунд: ради неё одной в облако не пишем. */
const stamp = (d: AppData): Record<PartName, string> => split({ ...d, active: d.active && { ...d.active, lastSeen: 0 } })

const union = <T extends { id: string }>(newer: T[], older: T[]) => [...newer, ...older.filter((o) => !newer.some((n) => n.id === o.id))]

/** Два устройства менялись независимо: записи складываются, в споре побеждает более поздняя сторона. */
export const merge = (newer: AppData, older: AppData): AppData => {
  const workouts = union(newer.workouts, older.workouts).sort((a, b) => a.startedAt - b.startedAt)
  const active = newer.active ?? older.active
  return {
    ...newer,
    plans: union(newer.plans, older.plans),
    custom: union(newer.custom, older.custom),
    activities: union(newer.activities, older.activities),
    workouts,
    weights: { ...older.weights, ...newer.weights },
    steps: { ...older.steps, ...newer.steps },
    sleep: { ...older.sleep, ...newer.sleep },
    water: { ...older.water, ...newer.water },
    exerciseNotes: { ...older.exerciseNotes, ...newer.exerciseNotes },
    friends: newer.friends.reduce(addScore, older.friends),
    measures: Object.fromEntries(Object.keys(newer.measures).map((k) => {
      const id = k as keyof AppData['measures']
      return [id, { ...older.measures[id], ...newer.measures[id] }]
    })) as AppData['measures'],
    active: active && workouts.some((w) => w.id === active.id) ? null : active,
  }
}

export interface LocalSide {
  read: () => AppData
  replace: (fn: (cur: AppData) => AppData) => void
  /** аккаунт очистили на другом устройстве: здесь надо убрать то, чего в облаке нет */
  wiped?: (at: number) => void
}
/** Что это устройство знает об облаке. dirty — есть правки, которых там ещё нет. */
interface Known {
  rev: string | null
  dirty: boolean
  at: number
  wipe?: number
  /** здесь нажали «Удалить всё», но облако ещё не стёрто */
  wiping?: boolean
}
export interface CloudStatus {
  state: 'idle' | 'saving' | 'saved' | 'error'
  at: number | null
  error?: string
  /** облако прочитать нельзя, поможет только запись заново */
  broken?: boolean
}
class Broken extends Error {}

const chunkKeys = (name: PartName, p: Part) => Array.from({ length: p.n }, (_, i) => `${name}_${p.rev}_${i}`)

export class CloudSync {
  status: CloudStatus = { state: 'idle', at: null }
  private listeners = new Set<() => void>()
  private base: Record<PartName, string>
  private known: Known
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | null = null
  private again = false
  private retry = 0

  constructor(private kv: CloudKV, private local: LocalSide, private memory: Pick<Storage, 'getItem' | 'setItem'>, private memoryKey: string) {
    this.known = JSON.parse(memory.getItem(memoryKey) ?? 'null') ?? { rev: null, dirty: false, at: 0 }
    // Если прошлый раз правки не успели уйти, неизвестно какие: отправим всё.
    this.base = this.known.dirty ? { main: '', live: '' } : stamp(local.read())
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  getStatus = () => this.status
  attach = (local: LocalSide) => { this.local = local }

  private setStatus(s: CloudStatus) {
    this.status = s
    this.listeners.forEach((fn) => fn())
  }
  private remember(patch: Partial<Known>) {
    this.known = { ...this.known, ...patch }
    this.memory.setItem(this.memoryKey, JSON.stringify(this.known))
  }

  /** Данные на устройстве поменялись. */
  changed = (d: AppData) => {
    const now = stamp(d)
    if (PARTS.every((p) => now[p] === this.base[p])) return
    this.remember({ dirty: true, at: Date.now() })
    if (this.status.state !== 'saving') this.setStatus({ ...this.status, state: 'saving' })
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.sync(), 1200)
  }

  /**
   * Полная очистка аккаунта. Обычная правка тут не годится: при слиянии с версией другого устройства
   * удалённое вернулось бы. Намерение запоминается сразу и переживает обрыв связи и перезапуск.
   */
  wipe = async (): Promise<void> => {
    const now = Date.now()
    this.remember({ dirty: true, at: now, wipe: now, wiping: true })
    this.setStatus({ state: 'saving', at: this.status.at })
    // Если уже шла сверка, очистка начнётся следующим проходом: ждём именно её.
    do await this.sync()
    while (this.known.wiping && this.status.state !== 'error')
  }

  /** Сверка с облаком: сначала забираем чужие правки, потом отправляем свои. */
  sync = (force = false): Promise<void> => {
    clearTimeout(this.timer)
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = this.run(force).then(
      () => {
        this.retry = 0
        this.setStatus({ state: this.known.dirty ? 'saving' : 'saved', at: Date.now() })
      },
      (e: unknown) => {
        this.setStatus({ state: 'error', at: this.status.at, error: e instanceof Error ? e.message : 'Нет связи с облаком Telegram', broken: e instanceof Broken })
        if (!(e instanceof Broken)) this.timer = setTimeout(() => void this.sync(), Math.min(60_000, 3000 * 2 ** this.retry++))
      },
    ).finally(() => {
      this.running = null
      if (this.again) {
        this.again = false
        void this.sync()
      }
    })
    return this.running
  }

  private async readMeta(): Promise<Meta | null> {
    const text = (await this.kv.get([META]))[META]
    if (!text) return null
    try {
      return JSON.parse(text) as Meta
    } catch {
      throw new Broken('Запись в облаке повреждена')
    }
  }

  private async pull(meta: Meta): Promise<AppData> {
    const keys = PARTS.map((p) => chunkKeys(p, meta[p]))
    const got = await this.kv.get(keys.flat())
    // Пока читали, другое устройство могло записать новую версию и убрать эти куски.
    if (keys.flat().some((k) => !got[k])) {
      const fresh = await this.readMeta()
      if (fresh && fresh.rev !== meta.rev) return this.pull(fresh)
      throw new Broken('В облаке не хватает части данных')
    }
    let text: string
    try {
      const [main, live] = await Promise.all(keys.map((k) => decode(k.map((x) => got[x]).join(''))))
      text = JSON.stringify({ ...JSON.parse(main), active: JSON.parse(live) })
    } catch {
      throw new Broken('Данные в облаке не читаются')
    }
    const res = parseData(text)
    if (!res.ok) throw new Broken(res.error.replace('Файл создан', 'Данные в облаке созданы'))
    return res.data
  }

  private async run(asked: boolean) {
    const wiping = this.known.wiping
    const force = asked || !!wiping
    // Даём React применить очистку, прежде чем читать данные.
    if (wiping) await new Promise((r) => setTimeout(r, 50))
    let meta = await this.readMeta().catch((e) => { if (force && e instanceof Broken) return null; throw e })
    if (!force) meta = await this.receive(meta)
    // Пока читали облако, здесь нажали «Удалить всё»: этот проход уже не нужен, следующий всё сотрёт.
    if (!wiping && this.known.wiping) return void (this.again = true)
    if (!force && !this.known.dirty) return

    this.setStatus({ ...this.status, state: 'saving' })
    const data = this.local.read()
    const now = stamp(data)
    const parts = split(data)
    const rev = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const next: Meta = { v: 1, rev, at: Date.now(), wipe: Math.max(this.known.wipe ?? 0, meta?.wipe ?? 0), main: meta?.main ?? { rev, n: 0 }, live: meta?.live ?? { rev, n: 0 } }
    for (const name of PARTS) {
      if (meta && !force && now[name] === this.base[name]) continue
      const packed = await encode(parts[name])
      const pieces = Array.from({ length: Math.ceil(packed.length / CHUNK) }, (_, i) => packed.slice(i * CHUNK, (i + 1) * CHUNK))
      if (pieces.length > MAX_KEYS) throw new Error('Данные больше не помещаются в облако Telegram. Сделай экспорт')
      next[name] = { rev, n: pieces.length }
      const keys = chunkKeys(name, next[name])
      for (let i = 0; i < pieces.length; i += 8) await Promise.all(pieces.slice(i, i + 8).map((p, k) => this.kv.set(keys[i + k], p)))
    }
    // Вторая проверка прямо перед записью указателя: вдруг другое устройство успело раньше.
    if (!force && ((await this.readMeta())?.rev ?? null) !== (meta?.rev ?? null)) {
      await this.kv.remove(PARTS.flatMap((p) => (next[p].rev === rev ? chunkKeys(p, next[p]) : [])))
      this.again = true
      return
    }
    await this.kv.set(META, JSON.stringify(next))
    if (wiping) await this.erase(next)
    this.base = now
    const after = stamp(this.local.read())
    this.remember({ rev, dirty: PARTS.some((p) => after[p] !== now[p]), ...(wiping && this.known.wipe === next.wipe && { wiping: false }) })
    if (this.known.dirty) this.again = true
    await this.clean(next, meta).catch(() => {})
  }

  /** Если в облаке новая для нас версия, забирает её. Свои неотправленные правки складывает с ней. */
  private async receive(first: Meta | null): Promise<Meta | null> {
    const meta = first
    if (!meta) {
      // Облако пустое. Если на устройстве есть записи, они уедут туда целиком.
      if (this.known.rev) this.remember({ rev: null, dirty: true })
      return null
    }
    if (meta.rev === this.known.rev) return meta
    const remote = await this.pull(meta)
    // Во время чтения указатель мог смениться, поэтому запоминаем актуальный только при совпадении.
    const check = await this.readMeta()
    if (check && check.rev !== meta.rev) return this.receive(check)
    if (this.known.wiping) return meta
    const { dirty, at, rev, wipe = 0 } = this.known
    const theirsAt = meta.at
    const erased = meta.wipe ?? 0
    this.base = stamp(remote)
    if (erased > wipe && (rev !== null || at < erased)) {
      // Аккаунт очистили на другом устройстве. Остаются только тренировки, начатые уже после этого.
      this.remember({ rev: meta.rev, wipe: erased })
      this.local.wiped?.(erased)
      this.local.replace((cur) => merge(remote, {
        ...defaultData(),
        workouts: cur.workouts.filter((w) => w.startedAt > erased),
        active: cur.active && cur.active.startedAt > erased ? cur.active : null,
      }))
      if (dirty) await new Promise((r) => setTimeout(r, 50))
      return meta
    }
    this.remember({ rev: meta.rev, wipe: Math.max(wipe, erased) })
    this.local.replace((cur) => (!dirty ? remote : at >= theirsAt ? merge(cur, remote) : merge(remote, cur)))
    // Даём React применить данные, прежде чем их читать и отправлять.
    if (dirty) await new Promise((r) => setTimeout(r, 50))
    return meta
  }

  /** Стирает в облаке всё, кроме только что записанной пустой версии. */
  private async erase(meta: Meta) {
    const used = new Set([META, ...PARTS.flatMap((p) => chunkKeys(p, meta[p]))])
    const old = (await this.kv.keys()).filter((k) => !used.has(k))
    for (let i = 0; i < old.length; i += 50) await this.kv.remove(old.slice(i, i + 50))
  }

  /** Убирает заменённые куски и обломки прерванных записей. Свежие чужие не трогает: их может дописывать другое устройство. */
  private async clean(meta: Meta, before: Meta | null) {
    const used = new Set(PARTS.flatMap((p) => chunkKeys(p, meta[p])))
    const replaced = new Set(before ? PARTS.flatMap((p) => chunkKeys(p, before[p])) : [])
    const old = (await this.kv.keys()).filter((k) => {
      const [name, rev] = k.split('_')
      if (!PARTS.includes(name as PartName) || used.has(k)) return false
      return replaced.has(k) || parseInt(rev, 36) < Date.now() - 600_000
    })
    for (let i = 0; i < old.length; i += 50) await this.kv.remove(old.slice(i, i + 50))
  }
}
