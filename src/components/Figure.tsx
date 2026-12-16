import type { Muscle } from '../types'

/* Собственная схематичная фигура: половина тела рисуется один раз и отражается. */
const HALF = [
  'M60 42Q49 42 40 46Q31 49 30 59L36 84Q40 98 39 112L36 130Q46 136 60 136Z',
  'M32 52Q22 55 20 70L15 100L11 130Q13 138 19 133L26 103L35 76Z',
  'M36 128Q47 136 60 134L57 180L54 214L54 246L41 246L41 214Q35 196 36 172Q33 150 36 128Z',
]
const MUSCLE_PATH: Record<Muscle, string> = {
  chest: 'M41 53Q51 49 59 53L59 70Q48 77 39 68Z',
  shoulders: 'M31 50Q38 47 41 51Q39 61 33 67Q27 62 31 50Z',
  arms: 'M24 70Q31 70 31 78L25 98Q19 98 19 90Z',
  core: 'M47 79L60 79L60 124Q50 120 47 108Z',
  back: 'M41 50L59 50L59 94Q48 90 41 76Z',
  glutes: 'M38 117Q49 114 59 120L59 138Q45 142 37 133Z',
  legs: 'M38 139Q48 144 58 141L55 182Q46 190 39 178Z',
}
export const VIEW: Record<Muscle, string> = {
  chest: '22 32 76 76', shoulders: '22 32 76 76', arms: '8 46 104 104', core: '22 56 76 76', back: '22 32 76 76', glutes: '20 92 80 80', legs: '15 122 90 90',
}
const mirror = 'translate(120 0) scale(-1 1)'

export const Figure = ({ muscle, className, view = '0 0 120 252', ...size }: { muscle?: Muscle; className?: string; view?: string; width?: number; height?: number }) => (
  <svg viewBox={view} className={className} {...size} aria-hidden="true">
    <g fill="var(--color-fig)">
      <circle cx="60" cy="20" r="14" />
      <path d="M53 30h14v16H53z" />
      {HALF.map((d) => <path key={d} d={d} />)}
      <g transform={mirror}>{HALF.map((d) => <path key={d} d={d} />)}</g>
    </g>
    {muscle && (
      <g fill="var(--color-muscle)">
        <path d={MUSCLE_PATH[muscle]} />
        <path d={MUSCLE_PATH[muscle]} transform={mirror} />
      </g>
    )}
  </svg>
)

export const MuscleIcon = ({ muscle }: { muscle: Muscle }) => (
  <span className="block size-12 shrink-0 overflow-hidden rounded-full bg-bg"><Figure muscle={muscle} view={VIEW[muscle]} className="size-full" /></span>
)
