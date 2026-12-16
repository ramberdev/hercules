import { describe, expect, it } from 'vitest'
import type { CompletedWorkout, Exercise, LoggedExercise, Rir, WorkoutId } from '../types'
import { addDays, dayNumber, formatClock, isDateKey, toKey, weekStart } from './date'
import { plural, signed } from './format'
import { defaultProgram } from './program'
import * as S from './session'
import { activeStreak, heatmap, nextTrainingDay, stepsStreak, weekSummary, weightPace, weightProgress, weightSeries } from './stats'
import { defaultData, loadData, parseData, serialize, STORAGE_KEY } from './storage'
import {
  adviceFor, goalFor, isNewRecord, moveExercise, nextWorkoutId, personalRecords, recordsBroken, recordText, workoutVolume,
} from './training'

const program = defaultProgram()
const find = (id: string): Exercise => {
  for (const b of [...program.A, ...program.B])
    if (b.kind === 'circuit') {
      const e = b.exercises.find((x) => x.id === id)
      if (e) return e
    }
  throw new Error(id)
}
const squat = find('a-squat')

const log = (values: number[], over: Partial<LoggedExercise> = {}, rir: Rir | null = null): LoggedExercise => ({
  exerciseId: 'a-squat', family: 'squat', variantId: 'squat-goblet', name: 'Гоблет-присед', type: 'reps', weight: 19,
  min: 12, max: 20, rounds: values.length, restSec: 60, sets: values.map((value) => ({ value, rir })), ...over,
})
let clock = 0
const workout = (date: string, exercises: LoggedExercise[] = [], workoutId: WorkoutId = 'A'): CompletedWorkout => ({
  id: `${date}-${clock}`, workoutId, date, startedAt: dayNumber(date) * 86_400_000 + clock++, finishedAt: 0,
  durationSec: 2400, exercises, emoms: [],
})

describe('даты', () => {
  it('использует локальный день, а не UTC', () => {
    expect(toKey(new Date(2026, 0, 5, 0, 5))).toBe('2026-01-05')
    expect(toKey(new Date(2026, 0, 5, 23, 55))).toBe('2026-01-05')
  })
  it('переходит через месяц, год и перевод часов', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(dayNumber('2026-04-01') - dayNumber('2026-03-01')).toBe(31)
  })
  it('начинает неделю с понедельника', () => {
    expect(weekStart('2026-12-20')).toBe('2026-12-14')
    expect(weekStart('2026-12-14')).toBe('2026-12-14')
  })
  it('отклоняет несуществующие даты', () => {
    expect(isDateKey('2026-02-30')).toBe(false)
    expect(isDateKey('2026-02-28')).toBe(true)
  })
  it('форматирует время', () => {
    expect(formatClock(65)).toBe('01:05')
    expect(formatClock(3661)).toBe('1:01:01')
  })
})

describe('формат', () => {
  it('склоняет', () => {
    const d = ['день', 'дня', 'дней'] as const
    expect([1, 2, 5, 11, 12, 21, 112].map((n) => plural(n, d))).toEqual(['день', 'дня', 'дней', 'дней', 'дней', 'день', 'дней'])
  })
  it('не показывает −0', () => {
    expect(signed(-0.04)).toBe('0')
    expect(signed(-0.5)).toBe('−0,5')
  })
})

describe('чередование A/B', () => {
  it('начинает с A и чередует по последней выполненной', () => {
    expect(nextWorkoutId([])).toBe('A')
    expect(nextWorkoutId([workout('2026-12-01')])).toBe('B')
    expect(nextWorkoutId([workout('2026-12-03', [], 'B'), workout('2026-12-01')])).toBe('A')
  })
  it('находит следующий тренировочный день', () => {
    expect(nextTrainingDay([1, 3, 5], '2026-12-18')).toBe('2026-12-21')
    expect(nextTrainingDay([], '2026-12-18')).toBeNull()
  })
})

describe('цель на сегодня', () => {
  it('без истории показывает диапазон', () => {
    expect(goalFor([], squat, 0)).toEqual({ kind: 'range', from: 12, to: 20 })
  })
  it('прибавляет 1–2 повтора к тому же подходу', () => {
    const h = [workout('2026-12-01', [log([15, 14, 13, 12])])]
    expect(goalFor(h, squat, 1)).toEqual({ kind: 'reps', from: 15, to: 16 })
  })
  it('не выходит за верх диапазона', () => {
    const h = [workout('2026-12-01', [log([19, 20, 13, 12])])]
    expect(goalFor(h, squat, 0)).toEqual({ kind: 'reps', from: 20, to: 20 })
    expect(goalFor(h, squat, 1)).toEqual({ kind: 'reps', from: 20, to: 20 })
  })
  it('предлагает вариант сложнее только при полном числе кругов', () => {
    expect(goalFor([workout('2026-12-01', [log([20, 20, 20, 20])])], squat, 0)).toMatchObject({ kind: 'harder', next: { id: 'squat-pause' } })
    expect(goalFor([workout('2026-12-01', [log([20, 20], { rounds: 4 })])], squat, 0).kind).toBe('reps')
  })
  it('в конце лестницы предлагает сократить отдых', () => {
    const e = { ...squat, variantId: 'squat-bulgarian' }
    const l = log([12, 12], { variantId: 'squat-bulgarian', weight: 38, type: 'reps_per_side' })
    expect(goalFor([workout('2026-12-01', [l])], e, 0).kind).toBe('less-rest')
  })
  it('для времени шаг 5 секунд', () => {
    const carry = find('a-carry')
    const l = log([45], { exerciseId: 'a-carry', variantId: 'carry-walk', weight: 38, type: 'time' })
    expect(goalFor([workout('2026-12-01', [l])], carry, 0)).toEqual({ kind: 'reps', from: 50, to: 55 })
  })
  it('после смены варианта начинает с диапазона', () => {
    const h = [workout('2026-12-01', [log([20, 20, 20, 20])])]
    expect(goalFor(h, { ...squat, variantId: 'squat-pause' }, 0).kind).toBe('range')
  })
})

describe('рекомендация по запасу повторов', () => {
  const easy = log([14, 14, 14], {}, 'easy')
  const hard = log([14, 14, 14], {}, 'ok')
  const top = log([20, 20, 20], {}, 'fail')
  const run = (...logs: LoggedExercise[]) => logs.map((l, i) => workout(addDays('2026-12-01', i), [l]))
  it('ждёт три лёгкие тренировки подряд', () => {
    expect(adviceFor(run(easy, easy), squat, 60)).toBeNull()
    expect(adviceFor(run(easy, top, easy), squat, 60)).toMatchObject({ kind: 'harder', next: { id: 'squat-pause' } })
    expect(adviceFor(run(easy, easy, easy, hard), squat, 60)).toBeNull()
  })
  it('требует большинства, а не половины', () => {
    const half = log([14, 14], {}, 'easy')
    half.sets[1].rir = 'ok'
    expect(adviceFor(run(half, half, half), squat, 60)).toBeNull()
  })
  it('в конце лестницы сокращает отдых и не повторяется сразу', () => {
    const e = { ...squat, variantId: 'squat-bulgarian' }
    const l = log([12, 12], { variantId: 'squat-bulgarian', weight: 38, type: 'reps_per_side' })
    expect(adviceFor(run(l, l, l), e, 60)).toEqual({ kind: 'less-rest', restSec: 45 })
    expect(adviceFor(run(l, l, l), e, 45)).toBeNull()
  })
})

describe('объём', () => {
  it('разделяет вес и собственный вес, удваивает повторы на сторону', () => {
    const w = workout('2026-12-01', [
      log([10, 10]),
      log([12], { type: 'reps_per_side' }),
      log([15], { weight: 0 }),
      log([60], { type: 'time', weight: 38 }),
    ])
    expect(workoutVolume(w)).toEqual({ kg: 19 * 20 + 19 * 24, bodyweightReps: 15 })
  })
  it('считает только выполненные минуты EMOM', () => {
    const b = program.B[2]
    if (b.kind !== 'emom') throw new Error()
    const w = { exercises: [], emoms: [{ name: '', odd: b.odd, even: b.even, results: ['done', 'done', 'missed', null] as const }] }
    expect(workoutVolume({ ...w, emoms: [{ ...w.emoms[0], results: [...w.emoms[0].results] }] })).toEqual({ kg: 19 * 12 + 19 * 8, bodyweightReps: 5 })
  })
})

describe('рекорды', () => {
  const h = [workout('2026-12-01', [log([15, 18])]), workout('2026-12-08', [log([19, 17])])]
  it('берёт лучший подход по варианту', () => {
    expect(personalRecords(h)).toMatchObject([{ value: 19, date: '2026-12-08' }])
    expect(personalRecords([...h, workout('2026-12-09', [log([5], { variantId: 'squat-pause' })])])).toHaveLength(2)
  })
  it('первый результат не считается побитым рекордом', () => {
    expect(recordsBroken(h, '2026-12-01', '2026-12-07')).toEqual([])
    expect(recordsBroken(h, '2026-12-08', '2026-12-14')).toMatchObject([{ value: 19 }])
  })
  it('сравнивает с историей и текущей тренировкой', () => {
    const e = log([])
    expect(isNewRecord(h, e, 19, 0)).toBe(false)
    expect(isNewRecord(h, e, 20, 0)).toBe(true)
    expect(isNewRecord(h, e, 20, 20)).toBe(false)
    expect(isNewRecord([], e, 20, 0)).toBe(false)
  })
  it('пишет по-русски', () => {
    expect(recordText('pushup', 'Отжимания от пола', 'reps', 25)).toBe('25 отжиманий')
    expect(recordText('lunge', '', 'reps_per_side', 9)).toBe('9 выпадов на сторону')
    expect(recordText('x', 'Планка', 'time', 70)).toBe('70 с — Планка')
  })
})

describe('серии и тепловая карта', () => {
  const today = '2026-12-17'
  it('не обнуляет серию, пока сегодня не закончилось', () => {
    const steps = { '2026-12-14': 9000, '2026-12-15': 8000, '2026-12-16': 12000 }
    expect(stepsStreak(steps, 8000, today)).toBe(3)
    expect(stepsStreak({ ...steps, [today]: 8500 }, 8000, today)).toBe(4)
    expect(stepsStreak({ ...steps, '2026-12-15': 7999 }, 8000, today)).toBe(1)
  })
  it('не зацикливается при нулевой норме', () => {
    expect(stepsStreak({}, 0, today)).toBe(0)
  })
  it('активная серия учитывает тренировки и шаги', () => {
    expect(activeStreak([workout('2026-12-16')], { '2026-12-15': 8000, [today]: 100 }, 8000, today)).toBe(2)
  })
  it('строит 16 недель с понедельника', () => {
    const map = heatmap([workout('2026-12-16')], { '2026-12-15': 8000, '2026-12-16': 9000 }, 8000, today)
    expect(map).toHaveLength(16)
    const week = map.at(-1)!
    expect(week.map((c) => c.level)).toEqual([0, 1, 2, 0, 0, 0, 0])
    expect(week.map((c) => c.future)).toEqual([false, false, false, false, true, true, true])
    expect(map[0][0].date).toBe('2026-08-31')
  })
})

describe('вес', () => {
  it('усредняет за 7 календарных дней', () => {
    const s = weightSeries({ '2026-12-01': 120, '2026-12-07': 118, '2026-12-08': 116 })
    expect(s.map((p) => p.avg)).toEqual([120, 119, 117])
  })
  it('считает темп за 3 недели', () => {
    const w = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [addDays('2026-12-01', i), 120 - i * 0.1]))
    expect(weightPace(w, '2026-12-15')).toBeCloseTo(-0.7)
    expect(weightPace({ '2026-12-01': 120, '2026-12-03': 119 }, '2026-12-03')).toBeNull()
    expect(weightPace(w, '2027-02-01')).toBeNull()
  })
  it('прогресс ограничен 0–100 %', () => {
    const s = { startWeight: 120, loseKg: 10 }
    expect(weightProgress({ '2026-12-01': 117 }, s)).toMatchObject({ lost: 3, goal: 110, ratio: 0.3 })
    expect(weightProgress({ '2026-12-01': 121 }, s)).toMatchObject({ lost: -1, ratio: 0 })
    expect(weightProgress({}, s)).toMatchObject({ lost: 0 })
  })
  it('итог недели', () => {
    const r = weekSummary(
      {
        workouts: [workout('2026-12-14'), workout('2026-12-16'), workout('2026-12-11')],
        steps: { '2026-12-14': 8000, '2026-12-15': 10000, '2026-12-10': 1 },
        weights: { '2026-12-12': 119, '2026-12-16': 118.2 },
        settings: { trainingDays: [1, 3, 5] },
      },
      '2026-12-17',
    )
    expect(r).toMatchObject({ workouts: 2, planned: 3, avgSteps: 9000 })
    expect(r.weightChange).toBeCloseTo(-0.8)
  })
})

describe('ход тренировки', () => {
  const start = () => S.startSession(program, 'A', 0, 's')
  it('суперсет идёт без отдыха, после пары 60 секунд', () => {
    let s = S.logSet(start(), 15, 10_000)
    expect(s).toMatchObject({ phase: 'work', pos: { block: 0, round: 0, ex: 1 } })
    s = S.logSet(s, 10, 20_000)
    expect(s).toMatchObject({ phase: 'rest', pos: { block: 0, round: 1, ex: 0 } })
    expect(S.restLeftMs(s, 50_000)).toBe(30_000)
    expect(S.restLeftMs(S.extendRest(s, 15), 50_000)).toBe(45_000)
    expect(S.endRest(s).phase).toBe('work')
  })
  it('пауза замораживает все таймеры', () => {
    let s = S.logSet(S.logSet(start(), 15, 0), 10, 0)
    s = S.pause(s, 20_000)
    expect(S.restLeftMs(s, 500_000)).toBe(40_000)
    s = S.resume(s, 500_000)
    expect(S.restLeftMs(s, 510_000)).toBe(30_000)
    expect(S.activeMs(s, 510_000)).toBe(30_000)
  })
  it('долгий перерыв после закрытия превращается в паузу', () => {
    expect(S.restoreAfterReload(start(), 60_000).pausedAt).toBeNull()
    expect(S.restoreAfterReload({ ...start(), lastSeen: 5000 }, 3_600_000).pausedAt).toBe(5000)
  })
  it('отменяет последний подход', () => {
    const s = S.logSet(S.logSet(start(), 15, 0), 10, 0)
    expect(S.undoLastSet(s)).toMatchObject({ phase: 'work', pos: { block: 0, round: 0, ex: 1 }, sets: [{ value: 15 }] })
  })
  it('проходит тренировку A до конца: 4×2 + 3×2 + 3×3 подходов', () => {
    let s = start()
    let n = 0
    while (s.phase !== 'done') {
      s = S.rateLastSet(S.endRest(S.logSet(s, 10, n * 1000)), 'ok')
      if (++n > 100) throw new Error('зациклилось')
    }
    expect(n).toBe(23)
    const w = S.finishSession(s, 100_000)
    expect(w.exercises.map((e) => e.sets.length)).toEqual([4, 4, 3, 3, 3, 3, 3])
    expect(w.exercises[0].sets[0]).toEqual({ value: 10, rir: 'ok' })
    expect(w.durationSec).toBe(100)
  })
  it('секундомер накапливает время и не идёт на паузе', () => {
    let s = S.toggleStopwatch(start(), 1000)
    s = S.resume(S.pause(s, 5000), 50_000)
    expect(S.stopwatchMs(s, 51_000)).toBe(5000)
    s = S.toggleStopwatch(s, 51_000)
    expect(S.stopwatchMs(s, 99_000)).toBe(5000)
  })
  it('EMOM отсчитывает минуты и сохраняет отметки', () => {
    let s = S.startSession(program, 'B', 0, 's')
    s = { ...s, pos: { block: 2, round: 0, ex: 0 } }
    expect(S.emomClock(s, 'b3', 10, 0).status).toBe('ready')
    s = S.startEmom(s, 1000)
    expect(S.emomClock(s, 'b3', 10, 1000)).toEqual({ status: 'running', minute: 0, secondsLeft: 60 })
    expect(S.emomClock(s, 'b3', 10, 61_000)).toEqual({ status: 'running', minute: 1, secondsLeft: 60 })
    expect(S.emomClock(s, 'b3', 10, 60_500).secondsLeft).toBe(1)
    expect(S.emomClock(s, 'b3', 10, 800)).toEqual({ status: 'running', minute: 0, secondsLeft: 60 })
    expect(S.emomClock(s, 'b3', 10, 601_000).status).toBe('over')
    s = S.markMinute(s, 'b3', 1, 'done')
    expect(S.skipStep(s, 700_000).phase).toBe('done')
    expect(S.finishSession(s, 700_000).emoms[0].results[1]).toBe('done')
  })
  it('пропускает пустые блоки', () => {
    const p = defaultProgram()
    if (p.A[0].kind === 'circuit') p.A[0].exercises = []
    expect(S.startSession(p, 'A', 0, 's').blocks).toHaveLength(2)
    expect(S.hasContent([p.A[0]])).toBe(false)
  })
  it('история не меняется от правок программы', () => {
    const p = defaultProgram()
    const w = S.finishSession(S.logSet(S.startSession(p, 'A', 0, 's'), 12, 0), 0)
    if (p.A[0].kind === 'circuit') Object.assign(p.A[0].exercises[0].ladder[0], { name: 'X', weight: 99 })
    expect(w.exercises[0]).toMatchObject({ name: 'Гоблет-присед', weight: 19 })
  })
})

describe('порядок упражнений', () => {
  const ids = (bs: ReturnType<typeof moveExercise>) => bs.map((b) => (b.kind === 'circuit' ? b.exercises.map((e) => e.id) : []))
  it('двигает внутри блока и между блоками', () => {
    expect(ids(moveExercise(program.A, 'a-squat', 1))[0]).toEqual(['a-pushup', 'a-squat'])
    expect(ids(moveExercise(program.A, 'a-rdl', -1)).slice(0, 2)).toEqual([['a-squat', 'a-pushup', 'a-rdl'], ['a-row']])
    expect(moveExercise(program.A, 'a-squat', -1)).toBe(program.A)
  })
})

describe('хранение', () => {
  it('экспорт и импорт возвращают те же данные, включая незавершённую тренировку', () => {
    const d = { ...defaultData(), weights: { '2026-12-01': 119.5 }, steps: { '2026-12-01': 8000 }, workouts: [workout('2026-12-01', [log([12], {}, 'ok')])] }
    d.active = S.startEmom({ ...S.startSession(program, 'B', 5, 's'), pos: { block: 2, round: 0, ex: 0 } }, 10)
    expect(parseData(serialize(d))).toEqual({ ok: true, data: d })
  })
  it('отклоняет чужие и повреждённые файлы', () => {
    expect(parseData('{').ok).toBe(false)
    expect(parseData('[]').ok).toBe(false)
    expect(parseData('{"version":99}')).toMatchObject({ ok: false, error: expect.stringContaining('новой') })
    expect(parseData(JSON.stringify({ ...defaultData(), weights: { '2026-13-01': 1 } })).ok).toBe(false)
    expect(parseData(JSON.stringify({ ...defaultData(), workouts: [{ id: 'x' }] })).ok).toBe(false)
  })
  it('сохраняет копию нечитаемых данных', () => {
    const m = new Map([[STORAGE_KEY, 'мусор']])
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage
    expect(loadData(store)).toEqual(defaultData())
    expect(m.get(`${STORAGE_KEY}-backup`)).toBe('мусор')
  })
})
