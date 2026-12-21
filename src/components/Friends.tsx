import { useEffect, useState } from 'react'
import { weekStart } from '../lib/date'
import { num, plural } from '../lib/format'
import { addScore, ranking } from '../lib/friends'
import { useToday } from '../lib/hooks'
import { addShared, planLink, readLink, scoreLink, weekScore, type SharedPlan, type SharedScore } from '../lib/share'
import { accountId, accountName, shareLink, startParam } from '../lib/telegram'
import { useNav } from '../nav'
import { useStore } from '../store'
import type { Friend, Plan } from '../types'
import { Card, Icon, Modal } from './ui'

const workoutsText = (n: number) => `${n} ${plural(n, ['тренировка', 'тренировки', 'тренировок'])}`
const details = (f: Pick<Friend, 'kg' | 'records'>) => `${num(f.kg, 0)} кг${f.records ? ` · ${f.records} ${plural(f.records, ['рекорд', 'рекорда', 'рекордов'])}` : ''}`
const myId = accountId && Number(accountId).toString(36)

const useShare = () => {
  const { notify } = useStore()
  return async (make: () => Promise<{ url: string; text: string } | null>) => {
    try {
      const link = await make()
      if (link && (await shareLink(link.url, link.text)) === 'copied') notify('Ссылка скопирована')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify('Не получилось поделиться', 'error')
    }
  }
}

export const useSharePlan = () => {
  const { data, notify } = useStore()
  const share = useShare()
  return (p: Plan) => share(async () => {
    const url = await planLink(p, data.custom)
    if (!url) notify('Тренировка не помещается в ссылку', 'error', 'Раздели её на две и отправь по очереди')
    return url === null ? null : { url, text: `Тренировка «${p.name}». Открой ссылку, и она появится у тебя в Hercules` }
  })
}

/** Таблица недели: свой счёт считается сам, счёт друзей приходит их ссылками. */
export const FriendsCard = () => {
  const { data, update } = useStore()
  const today = useToday()
  const share = useShare()
  const mine = weekScore(data.workouts, today)
  if (!myId) return null
  const me: Friend = { id: myId, name: accountName || 'Я', ...mine }
  const table = ranking([...data.friends.filter((f) => f.id !== myId), me], mine.week)
  const silent = data.friends.filter((f) => f.week !== mine.week && f.id !== myId)
  const remove = (f: Friend) => (
    <button type="button" className="grid size-12 shrink-0 place-items-center text-dim" aria-label={`Убрать из таблицы: ${f.name}`} onClick={() => update((d) => ({ ...d, friends: d.friends.filter((x) => x.id !== f.id) }))}><Icon name="close" size={18} /></button>
  )
  return (
    <Card title="Неделя с друзьями">
      <ol className="divide-y divide-line">
        {table.map((f, i) => (
          <li key={f.id} className="flex min-h-14 items-center gap-3 py-1">
            <span className={`grid size-9 shrink-0 place-items-center rounded-full font-semibold ${i === 0 && f.workouts > 0 ? 'bg-green text-on' : 'bg-mist'}`}>{i + 1}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{f.name}{f.id === myId && <span className="font-normal text-dim"> · ты</span>}</span><span className="block text-sm text-dim">{details(f)}</span></span>
            <span className="shrink-0 font-semibold">{workoutsText(f.workouts)}</span>
            {f.id !== myId && remove(f)}
          </li>
        ))}
        {silent.map((f) => (
          <li key={f.id} className="flex min-h-14 items-center gap-3 py-1 text-dim">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mist">–</span>
            <span className="min-w-0 flex-1"><span className="block truncate">{f.name}</span><span className="block text-sm">на этой неделе счёт не присылали</span></span>
            {remove(f)}
          </li>
        ))}
      </ol>
      <button type="button" className="btn btn-main mt-3 h-14 w-full" onClick={() => void share(async () => ({ url: await scoreLink(me), text: `Мой счёт за неделю в Hercules: ${workoutsText(me.workouts)}, ${details(me)}. Открой ссылку, чтобы добавить меня в таблицу` }))}><Icon name="share" size={20} /> Отправить свой счёт</button>
      <p className="mt-2 text-sm text-dim">Отправь его в общий чат. Друзья откроют ссылку и увидят тебя в своей таблице, а ты откроешь их ссылки. Сам счёт не обновляется: присылайте свежий после тренировки.</p>
    </Card>
  )
}

const SEEN = 'hercules-link'

/** Открыли приложение по ссылке друга: показываем, что внутри, и добавляем только после согласия. */
export const Incoming = () => {
  const { data, update, notify } = useStore()
  const { goTo, openPage } = useNav()
  const [got, setGot] = useState<SharedPlan | SharedScore | null>(null)
  useEffect(() => {
    // Перезагрузка страницы не должна предлагать то же самое ещё раз.
    if (!startParam || sessionStorage.getItem(SEEN) === startParam) return
    sessionStorage.setItem(SEEN, startParam)
    void readLink(startParam).then((x) => (x ? setGot(x) : notify('Ссылка не читается', 'error', 'Попроси прислать её ещё раз или обнови Hercules')))
  }, [notify])
  if (!got) return null
  const close = () => setGot(null)

  if (got.kind === 'score') {
    const { friend: f } = got
    const own = f.id === myId
    const old = f.week !== weekStart(new Date().toLocaleDateString('sv-SE'))
    return (
      <Modal title={own ? 'Это твой счёт' : `Счёт: ${f.name}`} onClose={close}>
        <div className="card p-5 text-center">
          <p className="big text-3xl">{workoutsText(f.workouts)}</p>
          <p className="mt-1 text-dim">{details(f)}{old && ' · за прошлую неделю'}</p>
        </div>
        <button type="button" className="btn btn-main mt-3 h-14 w-full text-lg" onClick={() => {
          if (!own) update((d) => ({ ...d, friends: addScore(d.friends, f) }))
          close()
          goTo('stats')
        }}>{own ? 'Открыть таблицу' : 'Добавить в таблицу'}</button>
      </Modal>
    )
  }

  const items = got.blocks.flatMap((b) => (b.kind === 'circuit' ? b.exercises.map((e) => `${e.base.name}, ${b.rounds} × ${e.min === e.max ? e.min : `${e.min}–${e.max}`}`) : [`EMOM, ${b.minutes} мин`]))
  return (
    <Modal title={got.name} onClose={close}>
      <p className="mb-3 px-1 text-dim">С тобой поделились тренировкой.</p>
      <ul className="card divide-y divide-line px-4">{items.map((t, i) => <li key={i} className="py-3">{t}</li>)}</ul>
      <button type="button" className="btn btn-main mt-3 h-14 w-full text-lg" onClick={() => {
        const id = crypto.randomUUID()
        update((d) => addShared(d, got, id, () => crypto.randomUUID(), Date.now()))
        close()
        goTo('workouts')
        openPage({ plan: id })
        notify('Тренировка добавлена')
      }}>Добавить к себе</button>
      {data.plans.some((p) => p.name === got.name) && <p className="mt-2 px-1 text-sm text-dim">Тренировка с таким названием у тебя уже есть. Эта добавится отдельно.</p>}
    </Modal>
  )
}
