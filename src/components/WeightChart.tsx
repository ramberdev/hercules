import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDate } from '../lib/date'
import { num } from '../lib/format'
import type { WeightPoint } from '../lib/stats'

const dayLabel = (day: number) =>
  new Date(day * 86_400_000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' })

const Tip = ({ active, payload }: { active?: boolean; payload?: readonly { payload?: WeightPoint }[] }) => {
  const p = payload?.[0]?.payload
  if (!active || !p) return null
  return (
    <div className="rounded-xl border border-line bg-panel px-3 py-2 text-sm">
      <div className="text-dim">{formatDate(p.date)}</div>
      <div className="font-semibold">{num(p.kg)} кг</div>
      <div className="text-dim">среднее {num(p.avg)} кг</div>
    </div>
  )
}

const Key = ({ color, text, dashed }: { color: string; text: string; dashed?: boolean }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="w-4 border-t-2" style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }} />
    {text}
  </span>
)

export default function WeightChart({ points, goal }: { points: WeightPoint[]; goal: number }) {
  const all = [...points.map((p) => p.kg), goal]
  const lo = Math.floor(Math.min(...all) - 1)
  const step = Math.max(1, Math.ceil((Math.max(...all) + 1 - lo) / 4))
  const ticks = Array.from({ length: 5 }, (_, i) => lo + i * step)
  const first = points[0].day
  const last = points.at(-1)!.day
  return (
    <figure>
      <div className="h-60" role="img" aria-label={`График веса: от ${num(points[0].kg)} до ${num(points.at(-1)!.kg)} кг, цель ${num(goal)} кг`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 12, right: 10, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid stroke="#23233a" vertical={false} />
            <XAxis
              dataKey="day" type="number" domain={first === last ? [first - 3, last + 3] : [first, last]} tickFormatter={dayLabel}
              allowDecimals={false} tickCount={4} minTickGap={28} stroke="#2a2a44" tick={{ fill: '#a6abc8', fontSize: 12 }} tickLine={false}
            />
            <YAxis domain={[ticks[0], ticks[4]]} width={34} ticks={ticks} interval={0} axisLine={false} tickLine={false} tick={{ fill: '#a6abc8', fontSize: 12 }} />
            <Tooltip content={<Tip />} cursor={{ stroke: '#a6abc8', strokeDasharray: '3 3' }} />
            <ReferenceLine y={goal} stroke="#39ff14" strokeDasharray="6 5" label={{ value: `Цель ${num(goal)}`, position: 'insideBottomLeft', fill: '#eef1ff', fontSize: 12 }} />
            <Line
              dataKey="kg" stroke="#00f0ff" strokeWidth={1.5} isAnimationActive={false}
              dot={{ r: points.length > 60 ? 2 : 4, fill: '#00f0ff', stroke: '#0d0d16', strokeWidth: 1.5 }} activeDot={{ r: 6 }}
              style={{ filter: 'drop-shadow(0 0 5px rgb(0 240 255 / .6))' }}
            />
            <Line dataKey="avg" stroke="#ff2bd6" strokeWidth={2.5} dot={false} isAnimationActive={false} style={{ filter: 'drop-shadow(0 0 5px rgb(255 43 214 / .6))' }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-dim">
        <Key color="#00f0ff" text="вес" />
        <Key color="#ff2bd6" text="среднее за 7 дней" />
        <Key color="#39ff14" text="цель" dashed />
      </figcaption>
    </figure>
  )
}
