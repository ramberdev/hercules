import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'

/* ── Иконки ────────────────────────────────────────── */
const PATHS = {
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  chart: 'M3 20h18M6 16l4-5 4 3 5-8',
  list: 'M4 6h16M4 12h16M4 18h10',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5',
  back: 'M15 5l-7 7 7 7',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l13 8-13 8z',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M4 12l6 6L20 6',
  close: 'M6 6l12 12M18 6L6 18',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
} as const
export type IconName = keyof typeof PATHS

export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
    <path d={PATHS[name]} />
  </svg>
)

/* ── Карточка ──────────────────────────────────────── */
export const Card = ({ title, aside, hot, children }: { title?: ReactNode; aside?: ReactNode; hot?: boolean; children: ReactNode }) => (
  <section className={`glass p-4 ${hot ? 'glass-hot' : ''}`}>
    {(title || aside) && (
      <header className="mb-3 flex items-baseline justify-between gap-3">
        {title && <h2 className="h2">{title}</h2>}
        {aside && <div className="text-right text-sm text-dim">{aside}</div>}
      </header>
    )}
    {children}
  </section>
)

/** Цифры одинаковой ширины: в Orbitron нет табличного набора, поэтому каждой цифре даём свою ячейку. */
export const Digits = ({ value, className = '' }: { value: string; className?: string }) => (
  <span className={`font-display font-bold tabular-nums ${className}`}>
    <span className="sr-only">{value}</span>
    <span aria-hidden="true" className="inline-flex">
      {[...value].map((c, i) => (
        <span key={i} className="inline-block text-center" style={{ width: /\d/.test(c) ? '0.86em' : '0.38em' }}>
          {c}
        </span>
      ))}
    </span>
  </span>
)

export const Stat = ({ label, value, tone = '' }: { label: string; value: ReactNode; tone?: string }) => (
  <div className="min-w-0">
    <div className={`font-display text-xl font-bold ${tone}`}>{value}</div>
    <div className="mt-0.5 text-sm text-dim">{label}</div>
  </div>
)

/* ── Прогресс ──────────────────────────────────────── */
export const Bar = ({ ratio, label, mark, done }: { ratio: number; label: string; mark?: number; done?: boolean }) => {
  const pct = Math.round(Math.min(1, Math.max(0, ratio)) * 100)
  return (
    <div className="relative h-3 rounded-full bg-line/70" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{
          width: `${pct}%`,
          background: done ? 'var(--color-acid)' : 'linear-gradient(90deg, var(--color-cyan), var(--color-pink))',
          boxShadow: pct ? `0 0 12px ${done ? 'rgb(57 255 20 / .5)' : 'rgb(0 240 255 / .4)'}` : 'none',
        }}
      />
      {mark !== undefined && mark > 0 && mark < 1 && (
        <div className="absolute -top-1 h-5 w-0.5 rounded bg-ink" style={{ left: `${mark * 100}%` }} />
      )}
    </div>
  )
}

export const Ring = ({ ratio, pulse, children, size = 270 }: { ratio: number; pulse?: boolean; children: ReactNode; size?: number }) => {
  const id = useId()
  const r = 92
  const len = 2 * Math.PI * r
  return (
    <div className="relative mx-auto aspect-square w-full" style={{ maxWidth: size }}>
      <svg viewBox="0 0 200 200" className={`size-full -rotate-90 overflow-visible ${pulse ? 'ring-pulse' : ''}`} style={{ transformOrigin: 'center' }} aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#00f0ff" />
            <stop offset="1" stopColor="#ff2bd6" />
          </linearGradient>
        </defs>
        <circle cx="100" cy="100" r={r} fill="none" stroke="var(--color-line)" strokeWidth="8" />
        <circle
          cx="100" cy="100" r={r} fill="none" stroke={`url(#${id})`} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={len} strokeDashoffset={len * (1 - Math.min(1, Math.max(0, ratio)))}
          style={{ filter: 'drop-shadow(0 0 7px rgb(0 240 255 / .6))' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

/* ── Ввод чисел ────────────────────────────────────── */
interface NumberInputProps {
  value: number | null
  onCommit: (n: number) => void
  label: string
  min?: number
  max?: number
  decimals?: boolean
  className?: string
  style?: CSSProperties
  disabled?: boolean
  placeholder?: string
}

/** Текстовое поле с цифровой клавиатурой: понимает запятую, отдаёт число в пределах min–max при каждом верном вводе. */
export const NumberInput = ({ value, onCommit, label, min = 0, max = 1e6, decimals, className = 'field', style, disabled, placeholder }: NumberInputProps) => {
  const [draft, setDraft] = useState<string | null>(null)
  const parse = (text: string): number | null => {
    const n = Number(text.replace(',', '.').replace(/\s/g, ''))
    if (!text.trim() || !Number.isFinite(n)) return null
    return decimals ? Math.round(n * 10) / 10 : Math.round(n)
  }
  return (
    <input
      type="text"
      inputMode={decimals ? 'decimal' : 'numeric'}
      enterKeyHint="done"
      autoComplete="off"
      aria-label={label}
      className={className}
      style={style}
      disabled={disabled}
      placeholder={placeholder}
      value={draft ?? (value === null ? '' : String(value).replace('.', ','))}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setDraft(e.target.value)
        const n = parse(e.target.value)
        if (n !== null && n >= min && n <= max) onCommit(n)
      }}
      onBlur={() => {
        const n = draft === null ? null : parse(draft)
        if (n !== null) onCommit(Math.min(max, Math.max(min, n)))
        setDraft(null)
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0">
    <div className="mb-1 text-sm text-dim" aria-hidden="true">{label}</div>
    {children}
  </div>
)

export const Segmented = <T extends string>({ value, options, onChange, label }: { value: T | null; options: [T, string][]; onChange: (v: T) => void; label: string }) => (
  <div role="group" aria-label={label} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    {options.map(([v, text]) => (
      <button key={v} type="button" aria-pressed={v === value} className={`btn px-2 ${v === value ? 'btn-on' : ''}`} onClick={() => onChange(v)}>
        {text}
      </button>
    ))}
  </div>
)

/* ── Диалог ────────────────────────────────────────── */
export const Modal = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    d?.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="glass m-auto w-[calc(100%-2rem)] max-w-[420px] bg-panel p-0 text-ink"
    >
      <div className="p-5">
        <h2 id={id} className="h2 mb-3">{title}</h2>
        {children}
      </div>
    </dialog>
  )
}

interface ConfirmProps {
  title: string
  text: ReactNode
  yes: string
  danger?: boolean
  onYes: () => void
  onClose: () => void
  children?: ReactNode
}
export const Confirm = ({ title, text, yes, danger, onYes, onClose, children }: ConfirmProps) => (
  <Modal title={title} onClose={onClose}>
    <div className="text-dim">{text}</div>
    <div className="mt-5 grid gap-2">
      <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-main'}`} onClick={onYes}>{yes}</button>
      {children}
      <button type="button" className="btn" onClick={onClose}>Отмена</button>
    </div>
  </Modal>
)
