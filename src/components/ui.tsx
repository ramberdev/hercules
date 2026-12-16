import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useLeave } from '../lib/motion'
import { useBack } from '../lib/telegram'

/* ── Иконки ────────────────────────────────────────── */
const PATHS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  stats: 'M12 3a9 9 0 109 9h-9zM15.5 3.6A9 9 0 0120.4 8.5H15.5z',
  body: 'M12 7a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM6 10c4-1 8-1 12 0M9.5 9.5V22M14.5 9.5V22M9.5 15.5h5',
  menu: 'M4 6h16M9 12h11M4 18h16',
  share: 'M12 15V3M8 6.5L12 3l4 3.5M8 10H5v11h14V10h-3',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  repeat: 'M17 3l3 3-3 3M20 6H8a4 4 0 00-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 004-4v-1',
  library: 'M4 4h16v16H4zM4 12h16M8 4v8M12 4v8M15 5.5l2.5 6M8 12v8M12 12v8M16 12v8',
  calendar: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 14h.01M12 14h.01M15 14h.01M9 17h.01M12 17h.01',
  flame: 'M12 3c1 4 6 6 6 11a6 6 0 01-12 0c0-2 1-3.5 2-4.5C8.5 11 9.5 12 10.5 12 12 9 10.5 6 12 3z',
  steps: 'M3 16l2-8 4 1c1 3 3 4.5 6 5l4 1c2 .5 2 2 2 4H3zM10 11l-1.5 2M13 13l-1.5 2',
  moon: 'M20 14.5A8.5 8.5 0 119.5 4 7 7 0 0020 14.5z',
  drop: 'M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z',
  dumbbell: 'M8.5 12h7M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5',
  ruler: 'M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2',
  camera: 'M4 8h4l1.5-3h5L16 8h4v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
  timer: 'M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l2.5 2M9.5 2.5h5',
  dots: 'M6 12h.01M12 12h.01M18 12h.01',
  right: 'M9 5l7 7-7 7',
  back: 'M15 5l-7 7 7 7',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l13 8-13 8z',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
} as const
export type IconName = keyof typeof PATHS

export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
    <path d={PATHS[name]} />
  </svg>
)

/* ── Карточка ──────────────────────────────────────── */
export const Card = ({ title, aside, children, className = '' }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`card p-4 ${className}`}>
    {(title || aside) && (
      <header className="mb-3 flex items-baseline justify-between gap-3">
        {title && <h2 className="h2">{title}</h2>}
        {aside && <div className="text-right text-sm text-dim">{aside}</div>}
      </header>
    )}
    {children}
  </section>
)

export const Section = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => (
  <section className="space-y-2">
    <div className="flex items-center justify-between gap-3">
      <h2 className="section">{title}</h2>
      {aside}
    </div>
    {children}
  </section>
)

/** Липкая шапка: контент под ней размывается. */
export const TopBar = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="topbar flex min-h-12 items-center justify-between gap-3">
    <h1 className="h1 px-1">{title}</h1>
    {children}
  </header>
)

export const PageHeader = ({ title, onBack, aside }: { title: string; onBack: () => void; aside?: ReactNode }) => (
  <header className="topbar grid grid-cols-[3rem_1fr_3rem] items-center">
    <button type="button" className="btn btn-icon" onClick={onBack} aria-label="Назад"><Icon name="back" /></button>
    <h1 className="h2 text-center">{title}</h1>
    {aside}
  </header>
)

export const Stat = ({ label, value }: { label: string; value: ReactNode }) => (
  <div className="min-w-0">
    <div className="big text-xl">{value}</div>
    <div className="mt-0.5 text-sm text-dim">{label}</div>
  </div>
)

/* ── Прогресс ──────────────────────────────────────── */
const unitRatio = (x: number) => Math.min(1, Math.max(0, x))

export const Bar = ({ ratio, label, color = 'var(--color-olive)' }: { ratio: number; label: string; color?: string }) => (
  <div className="h-2 rounded-full bg-mist" role="progressbar" aria-label={label} aria-valuenow={Math.round(unitRatio(ratio) * 100)} aria-valuemin={0} aria-valuemax={100}>
    <div className="bar-in h-full rounded-full transition-[width] duration-500" style={{ width: `${unitRatio(ratio) * 100}%`, background: ratio >= 1 ? 'var(--color-green)' : color }} />
  </div>
)

/** Полукруглый датчик с иконкой в разрыве снизу. */
export const Gauge = ({ ratio, value, label, icon, onClick }: { ratio: number; value: string; label: string; icon: IconName; onClick: () => void }) => {
  const len = 2 * Math.PI * 42 * 0.78
  const arc = { cx: 50, cy: 50, r: 42, fill: 'none', strokeWidth: 5, strokeLinecap: 'round' as const, transform: 'rotate(129.6 50 50)' }
  return (
    <button type="button" onClick={onClick} className="group flex flex-col items-center" aria-label={`${label}: ${value}`}>
      <span className="relative block aspect-square w-full max-w-[86px]">
        <svg viewBox="0 0 100 100" className="size-full" aria-hidden="true">
          <circle {...arc} stroke="var(--color-card)" strokeDasharray={`${len} 400`} />
          {ratio > 0 && <circle {...arc} className="arc-in" stroke={ratio >= 1 ? 'var(--color-green)' : 'var(--color-olive)'} strokeDasharray={`${len * unitRatio(ratio)} 400`} />}
        </svg>
        <span className="absolute inset-0 grid place-items-center text-[15px] font-semibold tabular-nums">{value}</span>
        <span className="absolute inset-x-0 bottom-0 grid place-items-center text-dim"><Icon name={icon} size={19} /></span>
      </span>
      <span className="text-xs text-dim">{label}</span>
    </button>
  )
}

/** Вложенные кольца: снаружи внутрь в порядке списка. Значок стоит там, докуда дошло кольцо. */
export const Rings = ({ rings, label }: { rings: { ratio: number; color: string; icon: IconName }[]; label: string }) => (
  <svg viewBox="0 0 200 200" className="w-full" role="img" aria-label={label}>
    <g transform="rotate(-90 100 100)" fill="none" strokeWidth="17" strokeLinecap="round">
      {rings.map(({ ratio, color }, i) => {
        const r = 88 - i * 25
        const len = 2 * Math.PI * r
        return (
          <g key={i}>
            <circle cx="100" cy="100" r={r} stroke="var(--color-bg)" />
            {ratio > 0 && <circle className="arc-in" cx="100" cy="100" r={r} stroke={color} strokeDasharray={`${len * unitRatio(ratio)} ${len}`} />}
          </g>
        )
      })}
    </g>
    {rings.map(({ ratio, color, icon }, i) => {
      const r = 88 - i * 25
      const a = 2 * Math.PI * unitRatio(ratio)
      return (
        <g key={i} className="turn-in" style={{ '--turn': `${-360 * unitRatio(ratio)}deg` } as CSSProperties}><g transform={`translate(${100 + r * Math.sin(a)} ${100 - r * Math.cos(a)})`}>
          <circle r="12" fill={color} stroke="var(--color-card)" strokeWidth="2" />
          <path d={PATHS[icon]} transform="scale(.6) translate(-12 -12)" fill="none" stroke="var(--color-on)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g></g>
      )
    })}
  </svg>
)

export const Ring = ({ ratio, pulse, children, size, width = 7, color = 'var(--color-ink)' }: { ratio: number; pulse?: boolean; children?: ReactNode; size: number; width?: number; color?: string }) => {
  const len = 2 * Math.PI * 44
  return (
    <div className={`relative shrink-0 ${pulse ? 'ring-pulse' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r="44" fill="none" stroke="var(--color-mist)" strokeWidth={width} />
        {ratio > 0 && <circle cx="50" cy="50" r="44" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={`${len * unitRatio(ratio)} ${len}`} />}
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
    return decimals ? Math.round(n * 100) / 100 : Math.round(n)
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
    <div className="mb-1 pl-1 text-sm text-dim" aria-hidden="true">{label}</div>
    {children}
  </div>
)

/** Стеклянная подложка выбранного пункта: переезжает, а не перескакивает. */
export const SlidingPill = ({ count, index }: { count: number; index: number }) => (
  <span aria-hidden="true" className={`glass-on slide absolute inset-y-1 left-1 rounded-full ${index < 0 ? 'opacity-0' : ''}`} style={{ width: `calc((100% - 0.5rem) / ${count})`, transform: `translateX(${Math.max(0, index) * 100}%)` }} />
)

export const Segmented = <T extends string>({ value, options, onChange, label }: { value: T | null; options: [T, string][]; onChange: (v: T) => void; label: string }) => (
  <div role="group" aria-label={label} className="relative grid rounded-full bg-mist p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    <SlidingPill count={options.length} index={options.findIndex(([v]) => v === value)} />
    {options.map(([v, text]) => (
      <button key={v} type="button" aria-pressed={v === value} className="btn btn-quiet relative px-2" onClick={() => onChange(v)}>
        {text}
      </button>
    ))}
  </div>
)

/* ── Диалог ────────────────────────────────────────── */
export const Modal = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  // До закрытия: копию для ухода можно снять только с открытого окна.
  useLeave(ref, 'sheet')
  useBack(onClose)
  // Раньше эффектов содержимого: барабаны могут прокрутиться только в уже открытом окне.
  useLayoutEffect(() => {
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
      className="sheet-in glass-sheet mx-auto mt-auto mb-2 max-h-[92dvh] w-[calc(100%-1rem)] max-w-[464px] overflow-y-auto rounded-[2.25rem] p-0 text-ink"
    >
      <div className="px-4 pt-4 pb-[calc(var(--safe-b)+0.75rem)]">
        <header className="mb-3 flex items-center justify-between gap-3">
          <h2 id={id} className="pl-1 text-xl font-bold tracking-tight">{title}</h2>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Закрыть"><Icon name="close" size={20} /></button>
        </header>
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
    <div className="px-1 text-dim">{text}</div>
    <div className="mt-5 grid gap-2">
      <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-main'}`} onClick={onYes}>{yes}</button>
      {children}
      <button type="button" className="btn" onClick={onClose}>Отмена</button>
    </div>
  </Modal>
)
