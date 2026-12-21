import { useEffect, useMemo, useRef, useState } from 'react'
import { num } from '../lib/format'
import { scrollBehavior } from '../lib/motion'
import { hapticTick } from '../lib/telegram'
import { useStore } from '../store'
import { PlatesPanel } from './Plates'
import { Modal, NumberInput } from './ui'

const ROW = 44

interface WheelProps {
  label: string
  options: number[]
  value: number
  onChange: (n: number) => void
  format?: (n: number) => string
}

/**
 * Глубина барабана: выбранное число крупное и резкое, соседние уходят назад.
 * Чем дальше число от середины, тем оно меньше, бледнее, мягче и сильнее прижато к центру.
 * Стили ставятся мимо React, чтобы ехать вровень с пальцем.
 */
const paint = (box: HTMLElement, rows: (HTMLElement | null)[], lit: Set<number>) => {
  const at = box.scrollTop / ROW
  const near = new Set<number>()
  for (let i = Math.max(0, Math.floor(at) - 3); i <= Math.min(rows.length - 1, Math.ceil(at) + 3); i++) near.add(i)
  for (const i of lit) if (!near.has(i)) rows[i]?.style.setProperty('visibility', 'hidden')
  for (const i of near) {
    const row = rows[i]
    if (!row) continue
    const d = i - at
    const far = Math.abs(d)
    const focus = Math.max(0, 1 - far)
    const scale = 0.36 + 0.26 * Math.max(0, 1 - far / 3) + 0.4 * focus * focus * (3 - 2 * focus)
    row.style.visibility = 'visible'
    row.style.transform = `perspective(420px) translateY(${-Math.sign(d) * Math.max(0, far - 0.6) ** 1.5 * 5}px) rotateX(${Math.max(-70, Math.min(70, d * -24))}deg) scale(${scale})`
    row.style.opacity = String(Math.max(0, 1 - far * 0.34))
    row.style.filter = far < 0.35 ? 'none' : `blur(${Math.min(1.6, (far - 0.35) * 0.75)}px)`
  }
  lit.clear()
  for (const i of near) lit.add(i)
}

/** Барабан: крутится пальцем, колесом мыши и стрелками, останавливается на значении. */
export const Wheel = ({ label, options, value, onChange, format = String }: WheelProps) => {
  const { data } = useStore()
  const box = useRef<HTMLDivElement>(null)
  const rows = useRef<(HTMLDivElement | null)[]>([])
  const lit = useRef(new Set<number>())
  const index = Math.max(0, options.indexOf(value))
  const shown = useRef(-1)

  // Прокрутка к значению при открытии и когда его поменяли не пальцем.
  useEffect(() => {
    if (shown.current === index || !box.current) return
    shown.current = index
    box.current.scrollTop = index * ROW
    paint(box.current, rows.current, lit.current)
  }, [index])

  const go = (i: number) => box.current?.scrollTo({ top: Math.min(options.length - 1, Math.max(0, i)) * ROW, behavior: scrollBehavior() })
  // Список постоянен, пока открыто окно: сотни строк не пересобираются на каждом шаге прокрутки.
  const list = useMemo(() => options.map((o, i) => (
    <div key={o} onClick={() => go(i)} className="h-11 snap-center">
      <div ref={(el) => { rows.current[i] = el }} className="wheel-row flex h-full items-center justify-center text-[34px] font-bold tracking-tight whitespace-nowrap tabular-nums">{format(o)}</div>
    </div>
  )), [options])
  return (
    <div
      ref={box} role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={value} aria-valuetext={format(value)}
      aria-valuemin={options[0]} aria-valuemax={options.at(-1)}
      className="wheel relative h-[220px] min-w-0 flex-1 snap-y snap-mandatory overflow-x-hidden overflow-y-scroll overscroll-contain rounded-2xl text-center"
      onScroll={(e) => {
        paint(e.currentTarget, rows.current, lit.current)
        const i = Math.min(options.length - 1, Math.max(0, Math.round(e.currentTarget.scrollTop / ROW)))
        if (i === shown.current) return
        shown.current = i
        if (data.settings.vibration) hapticTick()
        onChange(options[i])
      }}
      onKeyDown={(e) => {
        const step = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key]
        if (!step) return
        e.preventDefault()
        go(index + step)
      }}
    >
      <div style={{ height: ROW * 2 }} />
      {list}
      <div style={{ height: ROW * 2 }} />
    </div>
  )
}

const series = (from: number, to: number, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step)
const including = (list: number[], n: number) => (list.includes(n) ? list : [...list, n].sort((a, b) => a - b))

export const restText = (sec: number) =>
  sec === 0 ? 'нет' : sec < 60 ? `${sec} с` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

export type WheelField =
  | { kind: 'weight'; label: string; value: number }
  | { kind: 'rest'; label: string; value: number }
  | { kind: 'number'; label: string; value: number; min: number; max: number }

const REST = [...series(0, 180, 5), ...series(195, 600, 15)]
const FRACTIONS = [0, 0.25, 0.5, 0.75]
const round2 = (n: number) => Math.round(n * 100) / 100

const FieldWheel = ({ field: f, value, onChange }: { field: WheelField; value: number; onChange: (n: number) => void }) => {
  // Список строится от исходного значения, чтобы не меняться под пальцем.
  const [[main, parts]] = useState(() => [
    f.kind === 'rest' ? including(REST, value) : f.kind === 'number' ? including(series(f.min, f.max), value) : including(series(0, 300), Math.floor(value)),
    including(FRACTIONS, round2(value - Math.floor(value))),
  ])
  if (f.kind === 'rest') return <Wheel label={f.label} options={main} value={value} onChange={onChange} format={restText} />
  if (f.kind === 'number') return <Wheel label={f.label} options={main} value={value} onChange={onChange} />
  const whole = Math.floor(value)
  const part = round2(value - whole)
  return (
    <div className="flex min-w-0 flex-1">
      <Wheel label={`${f.label}, целые`} options={main} value={whole} onChange={(n) => onChange(round2(n + part))} />
      <Wheel label={`${f.label}, доли`} options={parts} value={part} onChange={(n) => onChange(round2(whole + n))} format={(n) => `,${num(n, 2).slice(2) || '0'}`} />
    </div>
  )
}

interface WheelSheetProps {
  title: string
  fields: WheelField[]
  hint?: string
  /** первое поле — вес штанги: показать, какие блины вешать */
  barbell?: boolean
  onSave: (values: number[]) => void
  onClose: () => void
}

/** Нижняя панель с барабанами. Значения применяются по «Готово». */
export const WheelSheet = ({ title, fields, hint, barbell, onSave, onClose }: WheelSheetProps) => {
  const [values, setValues] = useState(() => fields.map((f) => f.value))
  const [typing, setTyping] = useState(false)
  // Два барабана веса сообщают о себе порознь, поэтому правим последнее состояние, а не снимок рендера.
  const set = (i: number, n: number) => setValues((v) => v.map((x, k) => (k === i ? n : x)))
  return (
    <Modal title={title} onClose={onClose}>
      <div className="card p-4">
        <div className="flex gap-3">
          {fields.map((f) => <div key={f.label} className={`text-center text-sm text-dim ${f.kind === 'weight' ? 'flex-[1.5]' : 'flex-1'}`}>{f.label}</div>)}
        </div>
        {typing ? (
          <div className="mt-2 flex gap-3">
            {fields.map((f, i) => (
              <div key={f.label} className={f.kind === 'weight' ? 'flex-[1.5]' : 'flex-1'}>
                <NumberInput label={`${f.label}, ввод`} value={values[i]} min={f.kind === 'number' ? f.min : 0} max={f.kind === 'weight' ? 1000 : 3600} decimals={f.kind === 'weight'} onCommit={(n) => set(i, n)} className="field text-center text-xl font-semibold" />
              </div>
            ))}
          </div>
        ) : (
          <div className="relative mt-2 flex gap-3">
            <div className="pointer-events-none absolute inset-x-0 glass-on top-[86px] h-12 rounded-full" />
            {fields.map((f, i) => (
              <div key={f.label} className={`flex min-w-0 ${f.kind === 'weight' ? 'flex-[1.5]' : 'flex-1'}`}><FieldWheel field={f} value={values[i]} onChange={(n) => set(i, n)} /></div>
            ))}
          </div>
        )}
      </div>
      {barbell && <PlatesPanel weight={values[0]} />}
      {hint && <p className="mt-3 px-2 text-sm text-dim">{hint}</p>}
      <button type="button" className="btn btn-main mt-3 h-14 w-full text-lg" onClick={() => { onSave(values); onClose() }}>Готово</button>
      <button type="button" className="btn btn-quiet mt-1 w-full text-dim" onClick={() => setTyping(!typing)}>{typing ? 'Выбрать прокруткой' : 'Ввести числом'}</button>
    </Modal>
  )
}
