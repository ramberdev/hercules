import { plural } from '../lib/format'
import { MUSCLE_IDS, MUSCLE_LABEL } from '../lib/library'
import type { Muscle } from '../types'
import { Figure, VIEW } from './Figure'

const C = 160
const RADII = [30, 45, 60, 75]
const SHADE = [0.4, 0.6, 0.8, 1]
const STEP = (2 * Math.PI) / MUSCLE_IDS.length
const at = (r: number, a: number) => [C + r * Math.sin(a), C - r * Math.cos(a)] as const

/** Дуга сектора. Зазор между секторами одинаковый в точках, поэтому на внутренних кольцах угол меньше. */
const arc = (r: number, a: number) => {
  const half = STEP / 2 - 7.5 / r
  const [x0, y0] = at(r, a - half)
  const [x1, y1] = at(r, a + half)
  return `M${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}`
}

/** Рабочие подходы тренировки по мышцам: одна дуга на каждые три подхода, четыре дуги — десять и больше. */
export const MuscleWheel = ({ sets }: { sets: Record<Muscle, number> }) => (
  <svg
    viewBox="4 10 312 296" className="mx-auto w-full max-w-[290px]" role="img"
    aria-label={`Подходы по мышцам: ${MUSCLE_IDS.filter((m) => sets[m]).map((m) => `${MUSCLE_LABEL[m]} ${sets[m]}`).join(', ') || `0 ${plural(0, ['подход', 'подхода', 'подходов'])}`}`}
  >
    <clipPath id="muscle-dot"><circle cx="23" cy="23" r="23" /></clipPath>
    {MUSCLE_IDS.map((m, i) => {
      const a = i * STEP
      const level = Math.min(4, Math.ceil(sets[m] / 3))
      const [x, y] = at(114, a)
      const side = Math.sin(a) < -0.01 ? -1 : 1
      return (
        <g key={m}>
          <g fill="none" strokeLinecap="round">
            {RADII.map((r, k) => (k < level
              ? <g key={r} opacity={SHADE[k]}><path className="pop-in" style={{ animationDelay: `${k * 70 + i * 30}ms` }} d={arc(r, a)} stroke="var(--color-ink)" strokeWidth="11" /></g>
              : <g key={r}><path d={arc(r, a)} stroke="var(--color-edge)" strokeWidth="11" /><path d={arc(r, a)} stroke="var(--color-card)" strokeWidth="8.6" /></g>
            ))}
          </g>
          <g transform={`translate(${x - 23} ${y - 23})`}>
            <circle cx="23" cy="23" r="23" fill="var(--color-bg)" />
            <g clipPath="url(#muscle-dot)"><Figure muscle={m} view={VIEW[m]} width={46} height={46} /></g>
          </g>
          <text x={x + side * 30} y={y + 5} textAnchor={side < 0 ? 'end' : 'start'} fontSize="15" fontWeight="600" fill={sets[m] ? 'var(--color-ink)' : 'var(--color-dim)'}>{sets[m]}</text>
        </g>
      )
    })}
  </svg>
)
