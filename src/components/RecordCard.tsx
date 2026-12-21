import { useEffect, useState } from 'react'
import { formatDate } from '../lib/date'
import { num, unit } from '../lib/format'
import { inTelegram } from '../lib/telegram'
import { oneRepMax } from '../lib/training'
import { useStore } from '../store'
import type { RecordEntry } from '../lib/training'
import { Modal } from './ui'

const W = 1080
const H = 1350
const PAD = 90

const wrap = (g: CanvasRenderingContext2D, text: string, width: number) => {
  const lines = ['']
  for (const word of text.split(' ')) {
    const next = `${lines.at(-1)} ${word}`.trim()
    if (g.measureText(next).width > width && lines.at(-1)) lines.push(word)
    else lines[lines.length - 1] = next
  }
  return lines
}

/** Рисуем сами: так картинка одинакова на всех телефонах и не нужен сервер. */
const draw = async (r: RecordEntry): Promise<HTMLCanvasElement> => {
  await Promise.all(['Рекорд', 'Record 1'].map((t) => document.fonts.load('800 80px Inter', t))).catch(() => {})
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const bg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, H * 0.7)
  bg.addColorStop(0, '#d9dad0')
  bg.addColorStop(1, '#b6b7a8')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)
  const ink = '#111922'
  const font = (size: number, weight = 800) => { g.font = `${weight} ${size}px Inter, sans-serif` }

  // Знак приложения, тот же, что на иконке.
  g.save()
  g.translate(PAD - 20, PAD - 20)
  g.scale(0.25, 0.25)
  g.strokeStyle = ink
  g.lineCap = 'round'
  g.lineWidth = 16
  g.beginPath()
  g.arc(256, 256, 176, -Math.PI / 2, Math.PI)
  g.stroke()
  g.lineWidth = 30
  g.stroke(new Path2D('M190 256H322M190 196V316M322 196V316M144 222V290M368 222V290'))
  g.restore()
  g.fillStyle = ink
  g.textBaseline = 'alphabetic'
  font(52, 700)
  g.fillText('Hercules', PAD + 120, PAD + 63)

  font(44, 600)
  g.globalAlpha = 0.65
  g.fillText('Личный рекорд', PAD, 400)
  g.globalAlpha = 1
  font(88)
  const lines = wrap(g, r.name, W - PAD * 2).slice(0, 4)
  lines.forEach((l, i) => g.fillText(l, PAD, 505 + i * 100))

  const big = r.weight > 0 ? `${num(r.weight, 2)} кг × ${r.value}` : r.type === 'time' ? `${r.value} с` : `${r.value} ${unit('reps')}`
  let size = 230
  do font((size -= 10)); while (g.measureText(big).width > W - PAD * 2)
  g.fillText(big, PAD - 6, 1060)

  const max = r.type === 'time' ? null : oneRepMax(r.weight, r.value)
  font(44, 600)
  g.globalAlpha = 0.65
  const notes = [r.type === 'reps_per_side' && 'на каждую сторону', max && r.value > 1 && `максимум на раз около ${num(max)} кг`].filter(Boolean).join(' · ')
  if (notes) g.fillText(notes, PAD, 1140, W - PAD * 2)
  g.fillText(formatDate(r.date, { day: 'numeric', month: 'long', year: 'numeric' }), PAD, H - PAD)
  return c
}

export function RecordCard({ record, onClose }: { record: RecordEntry; onClose: () => void }) {
  const { notify } = useStore()
  const [image, setImage] = useState<{ url: string; file: File } | null>(null)
  useEffect(() => {
    let live = true
    void draw(record).then((c) => c.toBlob((b) => b && live && setImage({ url: c.toDataURL('image/png'), file: new File([b], 'hercules-record.png', { type: 'image/png' }) })))
    return () => { live = false }
  }, [record])
  const canShare = image && navigator.canShare?.({ files: [image.file] })
  const canCopy = typeof ClipboardItem !== 'undefined'
  const run = async (work: () => Promise<void>, done?: string) => {
    try {
      await work()
      if (done) notify(done)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify('Не получилось', 'error', 'Нажми на картинку и подержи, чтобы сохранить её')
    }
  }
  return (
    <Modal title="Карточка рекорда" onClose={onClose}>
      <div className="aspect-[4/5] overflow-hidden rounded-3xl bg-mist">
        {image && <img src={image.url} alt={`Личный рекорд: ${record.name}, ${record.value} ${unit(record.type)}`} className="size-full [-webkit-touch-callout:default]" />}
      </div>
      <div className="mt-3 grid gap-2">
        {canShare && <button type="button" className="btn btn-main h-14 text-lg" onClick={() => void run(() => navigator.share({ files: [image.file] }))}>Отправить</button>}
        {image && canCopy && <button type="button" className={`btn ${canShare ? '' : 'btn-main h-14 text-lg'}`} onClick={() => void run(() => navigator.clipboard.write([new ClipboardItem({ 'image/png': image.file })]), 'Картинка скопирована')}>Скопировать картинку</button>}
        {image && !inTelegram && <a className="btn" href={image.url} download="hercules-record.png">Сохранить файл</a>}
      </div>
      {inTelegram && <p className="mt-3 text-center text-sm text-dim">Или нажми на картинку и подержи, чтобы сохранить её.</p>}
    </Modal>
  )
}
