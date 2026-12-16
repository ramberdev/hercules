import { useEffect, useRef, useState } from 'react'
import { num } from '../lib/format'
import { Modal, NumberInput } from './ui'

const ROW = 44

interface WheelProps {
  label: string
  options: number[]
  value: number
  onChange: (n: number) => void
  format?: (n: number) => string
}

/** Барабан: крутится пальцем, колесом мыши и стрелками, останавливается на значении. */
export const Wheel = ({ label, options, value, onChange, format = String }: WheelProps) => {
  const box = useRef<HTMLDivElement>(null)
  const index = Math.max(0, options.indexOf(value))
  const shown = useRef(-1)

  // Прокрутка к значению при открытии и когда его поменяли не пальцем.
  useEffect(() => {
    if (shown.current === index || !box.current) return
    shown.current = index
    box.current.scrollTop = index * ROW
  }, [index])

  const go = (i: number) => box.current?.scrollTo({ top: Math.min(options.length - 1, Math.max(0, i)) * ROW, behavior: 'smooth' })
  return (
    <div
      ref={box} role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={value} aria-valuetext={format(value)}
      aria-valuemin={options[0]} aria-valuemax={options.at(-1)}
      className="wheel relative h-[220px] min-w-0 flex-1 snap-y snap-mandatory overflow-y-scroll overscroll-contain rounded-2xl text-center"
      onScroll={(e) => {
        const i = Math.min(options.length - 1, Math.max(0, Math.round(e.currentTarget.scrollTop / ROW)))
        if (i === shown.current) return
        shown.current = i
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
      {options.map((o, i) => (
        <div key={o} onClick={() => go(i)} className={`flex h-11 snap-center items-center justify-center whitespace-nowrap tabular-nums ${i === index ? 'text-2xl font-bold' : 'text-lg text-dim'}`}>{format(o)}</div>
      ))}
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
  const [start] = useState(value)
  if (f.kind === 'rest') return <Wheel label={f.label} options={including(REST, start)} value={value} onChange={onChange} format={restText} />
  if (f.kind === 'number') return <Wheel label={f.label} options={including(series(f.min, f.max), start)} value={value} onChange={onChange} />
  const whole = Math.floor(value)
  const part = round2(value - whole)
  return (
    <div className="flex min-w-0 flex-1">
      <Wheel label={`${f.label}, целые`} options={including(series(0, 300), Math.floor(start))} value={whole} onChange={(n) => onChange(round2(n + part))} />
      <Wheel label={`${f.label}, доли`} options={including(FRACTIONS, round2(start - Math.floor(start)))} value={part} onChange={(n) => onChange(round2(whole + n))} format={(n) => `,${num(n, 2).slice(2) || '0'}`} />
    </div>
  )
}

interface WheelSheetProps {
  title: string
  fields: WheelField[]
  hint?: string
  onSave: (values: number[]) => void
  onClose: () => void
}

/** Нижняя панель с барабанами. Значения применяются по «Готово». */
export const WheelSheet = ({ title, fields, hint, onSave, onClose }: WheelSheetProps) => {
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
            <div className="pointer-events-none absolute inset-x-0 top-[88px] h-11 rounded-2xl bg-mist" />
            {fields.map((f, i) => (
              <div key={f.label} className={`flex min-w-0 ${f.kind === 'weight' ? 'flex-[1.5]' : 'flex-1'}`}><FieldWheel field={f} value={values[i]} onChange={(n) => set(i, n)} /></div>
            ))}
          </div>
        )}
      </div>
      {hint && <p className="mt-3 px-2 text-sm text-dim">{hint}</p>}
      <button type="button" className="btn btn-main mt-3 h-14 w-full text-lg" onClick={() => { onSave(values); onClose() }}>Готово</button>
      <button type="button" className="btn btn-quiet mt-1 w-full text-dim" onClick={() => setTyping(!typing)}>{typing ? 'Выбрать прокруткой' : 'Ввести числом'}</button>
    </Modal>
  )
}
