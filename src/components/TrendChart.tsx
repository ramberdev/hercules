import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDate } from '../lib/date'
import { num } from '../lib/format'
import type { WeightPoint } from '../lib/stats'

const DOT = 'var(--color-clay)'
const AVG = 'var(--color-teal)'
const GOAL = 'var(--color-green)'
const dayLabel = (day: number) =>
  new Date(day * 86_400_000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' })

const Key = ({ color, text, dashed }: { color: string; text: string; dashed?: boolean }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="w-4 border-t-2" style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }} />{text}
  </span>
)

/** Точки, среднее за 7 дней (для веса) и линия цели. */
export default function TrendChart({ points, goal, unit, average }: { points: WeightPoint[]; goal?: number; unit: string; average?: boolean }) {
  const all = points.map((p) => p.kg).concat(goal ?? [])
  const lo = Math.floor(Math.min(...all) - 1)
  const step = Math.max(1, Math.ceil((Math.max(...all) + 1 - lo) / 4))
  const ticks = Array.from({ length: 5 }, (_, i) => lo + i * step)
  const first = points[0].day
  const last = points.at(-1)!.day
  const tip = ({ active, payload }: { active?: boolean; payload?: readonly { payload?: WeightPoint }[] }) => {
    const p = payload?.[0]?.payload
    if (!active || !p) return null
    return (
      <div className="rounded-2xl border border-line bg-card px-3 py-2 text-sm">
        <div className="text-dim">{formatDate(p.date)}</div>
        <div className="font-semibold">{num(p.kg)} {unit}</div>
        {average && <div className="text-dim">среднее {num(p.avg)} {unit}</div>}
      </div>
    )
  }
  return (
    <figure>
      <div className="h-56" role="img" aria-label={`График: от ${num(points[0].kg)} до ${num(points.at(-1)!.kg)} ${unit}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 12, right: 10, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis
              dataKey="day" type="number" domain={first === last ? [first - 3, last + 3] : [first, last]} tickFormatter={dayLabel}
              allowDecimals={false} tickCount={4} minTickGap={28} stroke="var(--color-edge)" tick={{ fill: 'var(--color-dim)', fontSize: 12 }} tickLine={false}
            />
            <YAxis domain={[ticks[0], ticks[4]]} width={34} ticks={ticks} interval={0} axisLine={false} tickLine={false} tick={{ fill: 'var(--color-dim)', fontSize: 12 }} />
            <Tooltip content={tip} cursor={{ stroke: 'var(--color-dim)', strokeDasharray: '3 3' }} />
            {goal !== undefined && <ReferenceLine y={goal} stroke={GOAL} strokeDasharray="6 5" label={{ value: `Цель ${num(goal)}`, position: 'insideBottomLeft', fill: 'var(--color-ink)', fontSize: 12 }} />}
            <Line dataKey="kg" stroke={DOT} strokeWidth={average ? 1.5 : 2} isAnimationActive={false} dot={{ r: points.length > 60 ? 2 : 4, fill: DOT, stroke: 'var(--color-card)', strokeWidth: 1.5 }} activeDot={{ r: 6 }} />
            {average && <Line dataKey="avg" stroke={AVG} strokeWidth={2.5} dot={false} isAnimationActive={false} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {average && (
        <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-dim">
          <Key color={DOT} text="вес" /><Key color={AVG} text="среднее за 7 дней" />{goal !== undefined && <Key color={GOAL} text="цель" dashed />}
        </figcaption>
      )}
    </figure>
  )
}
