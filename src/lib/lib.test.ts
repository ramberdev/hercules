import { describe, expect, it } from 'vitest'
import type { AppData, CompletedWorkout, Exercise, LoggedExercise, Plan, Rir } from '../types'
import { addDays, dayNumber, formatClock, isDateKey, toKey, weekNumber, weekStart } from './date'
import { plural, signed } from './format'
import { fixture } from './fixture'
import { EQUIPMENT_IDS, filterExercises, groupExercises, isWeighted, LIBRARY, NO_FILTER, TARGETS, toPlanExercise } from './library'
import { CloudSync, decode, encode, merge, type CloudKV } from './cloud'
import { addScore, ranking } from './friends'
import { platesFor, PLATES } from './plates'
import { addShared, BOT_LINK, LINK_MAX, planLink, readLink, scoreLink, weekScore, type SharedPlan, type SharedScore } from './share'
import * as P from './plans'
import * as H from './health'
import * as S from './session'
import { activeStreak, heatmap, stepsStreak, weekSummary, weightPace, weightProgress, weightSeries } from './stats'
import { defaultData, defaultSettings, loadData, parseData, serialize, STORAGE_KEY } from './storage'
import {
  adviceFor, exerciseHistory, oneRepMax, goalFor, isNewRecord, personalRecords, recordDetail, recordsBroken, recordText, setsByMuscle, workoutVolume,
} from './training'

const program = fixture()
const plan = (id: 'A' | 'B', p = program): Plan => ({ id, name: `Тренировка ${id}`, blocks: p[id], archived: false, createdAt: 0 })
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
  exerciseId: 'a-squat', family: 'squat', muscle: 'legs', variantId: 'squat-goblet', name: 'Гоблет-присед', type: 'reps', weight: 19,
  min: 12, max: 20, rounds: values.length, restSec: 60, sets: values.map((value) => ({ kind: 'work' as const, weight: over.weight ?? 19, value, rir })), ...over,
})
let clock = 0
const workout = (date: string, exercises: LoggedExercise[] = [], workoutId = 'A'): CompletedWorkout => ({
  id: `${date}-${clock}`, workoutId, name: `Тренировка ${workoutId}`, date, startedAt: dayNumber(date) * 86_400_000 + clock++, finishedAt: 0,
  durationSec: 2400, exercises, emoms: [], note: '',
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

describe('номер недели', () => {
  it.each([['2026-12-17', 51], ['2026-01-01', 1], ['2027-01-03', 53], ['2027-01-04', 1], ['2024-12-30', 1]])('%s: %i', (d, n) => expect(weekNumber(d)).toBe(n))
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
    const l = log([45], { exerciseId: 'a-carry', family: 'carry', variantId: 'carry-walk', weight: 38, type: 'time' })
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
    expect(isNewRecord(h, e, 19, 19, 0)).toBe(false)
    expect(isNewRecord(h, e, 19, 20, 0)).toBe(true)
    expect(isNewRecord(h, e, 19, 20, 20)).toBe(false)
    expect(isNewRecord([], e, 19, 20, 0)).toBe(false)
    // другой вес — новая точка отсчёта
    expect(isNewRecord(h, e, 24, 20, 0)).toBe(false)
  })
  it('пишет по-русски', () => {
    expect(recordText('pushup', 'Отжимания от пола', 'reps', 25)).toBe('25 отжиманий')
    expect(recordText('lunge', '', 'reps_per_side', 9)).toBe('9 выпадов на сторону')
    expect(recordText('x', 'Планка', 'time', 70)).toBe('70 с — Планка')
    expect(recordDetail('pushup', 'Отжимания от пола', 'reps')).toBe('Отжимания от пола')
    expect(recordDetail('rdl', 'Румынская тяга', 'reps')).toBeNull()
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
  const start = (ws: CompletedWorkout[] = []) => S.startSession(plan('A'), ws, 0, 's')
  const doNext = (s: ReturnType<typeof start>, now = 0) => {
    const n = S.nextRow(s)!
    return S.completeRow(s, n.exerciseId, n.rowId, now)
  }
  it('заполняет строки весом и целью для каждого подхода', () => {
    expect(start().rows['a-squat'].map((r) => r.value)).toEqual([12, 12, 12, 12])
    const last = log([15, 14, 13, 12])
    last.sets[1].weight = 24
    const rows = start([workout('2026-12-01', [last])]).rows['a-squat']
    expect(rows.map((r) => [r.weight, r.value])).toEqual([[19, 16], [24, 15], [19, 14], [19, 13]])
  })
  it('суперсет идёт без отдыха, после пары 60 секунд', () => {
    let s = doNext(start(), 10_000)
    expect(s.rest).toBeNull()
    expect(S.nextRow(s)).toEqual({ exerciseId: 'a-pushup', rowId: 0 })
    s = doNext(s, 20_000)
    expect(S.restLeftMs(s, 50_000)).toBe(30_000)
    expect(S.restLeftMs(s, 19_900)).toBe(60_000)
    expect(S.restLeftMs(S.extendRest(s, 15), 50_000)).toBe(45_000)
    expect(S.nextRow(s)).toEqual({ exerciseId: 'a-squat', rowId: 1 })
    expect(S.endRest(s).rest).toBeNull()
  })
  it('перед дроп-сетом и после разминки отдыха нет', () => {
    let s = S.addRow(S.addRow(start(), 'a-carry', 'warmup'), 'a-carry', 'drop')
    expect(s.rows['a-carry'].map((r) => [r.kind, r.weight])).toEqual([['warmup', 19], ['work', 38], ['work', 38], ['work', 38], ['drop', 19]])
    s = S.completeRow(s, 'a-carry', s.rows['a-carry'][0].id, 0)
    expect(s.rest).toBeNull()
    for (const id of ['a-swing', 'a-thruster']) for (const r of s.rows[id]) s = S.completeRow(s, id, r.id, 0)
    s = S.completeRow(s, 'a-carry', 2, 0)
    expect(s.rest).toBeNull()
    s = S.completeRow(s, 'a-carry', s.rows['a-carry'].at(-1)!.id, 0)
    expect(s.rest?.total).toBe(90_000)
  })
  it('пауза замораживает все таймеры', () => {
    let s = S.pause(doNext(doNext(start())), 20_000)
    expect(S.restLeftMs(s, 500_000)).toBe(40_000)
    s = S.resume(s, 500_000)
    expect(S.restLeftMs(s, 510_000)).toBe(30_000)
    expect(S.activeMs(s, 510_000)).toBe(30_000)
  })
  it('долгий перерыв после закрытия превращается в паузу', () => {
    expect(S.restoreAfterReload(start(), 60_000).pausedAt).toBeNull()
    expect(S.restoreAfterReload({ ...start(), lastSeen: 5000 }, 3_600_000).pausedAt).toBe(5000)
  })
  it('снимает отметку вместе с отдыхом и оценкой', () => {
    let s = doNext(doNext(start()))
    s = S.reopenRow(S.rateRow(s, 'a-pushup', 0, 'easy'), 'a-pushup', 0)
    expect(s.rest).toBeNull()
    expect(s.rows['a-pushup'][0]).toMatchObject({ done: false, rir: null })
  })
  it('проходит тренировку A до конца: 4×2 + 3×2 + 3×3 подходов', () => {
    let s = start()
    let n = 0
    while (S.nextRow(s)) {
      const at = S.nextRow(s)!
      s = S.rateRow(S.completeRow(s, at.exerciseId, at.rowId, n * 1000), at.exerciseId, at.rowId, 'ok')
      if (++n > 100) throw new Error('зациклилось')
    }
    expect(n).toBe(23)
    expect(S.isComplete(s)).toBe(true)
    expect(s.rest).toBeNull()
    const w = S.finishSession(s, 100_000)
    expect(w.exercises.map((e) => e.sets.length)).toEqual([4, 4, 3, 3, 3, 3, 3])
    expect(w.exercises[0].sets[0]).toEqual({ kind: 'work', weight: 19, value: 12, rir: 'ok' })
    expect(w.durationSec).toBe(100)
  })
  it('сохраняет только отмеченные подходы', () => {
    const w = S.finishSession(doNext(start()), 0)
    expect(w.exercises).toHaveLength(1)
    expect(w.exercises[0].sets).toHaveLength(1)
  })
  it('секундомер не идёт на паузе, отметка подхода его останавливает', () => {
    let s = S.startStopwatch(start(), 'a-carry', 0, 1000)
    s = S.resume(S.pause(s, 5000), 50_000)
    expect(S.stopwatchSec(s, 51_000)).toBe(5)
    s = S.completeRow(s, 'a-carry', 0, 60_000)
    expect(s.rows['a-carry'][0]).toMatchObject({ value: 14, done: true })
    expect(s.stopwatch).toBeNull()
  })
  it('EMOM отсчитывает минуты и сохраняет отметки', () => {
    let s = S.startSession(plan('B'), [], 0, 's')
    expect(S.emomClock(s, 'b3', 10, 0).status).toBe('ready')
    s = S.startEmom(s, 'b3', 1000)
    expect(S.emomClock(s, 'b3', 10, 800)).toEqual({ status: 'running', minute: 0, secondsLeft: 60 })
    expect(S.emomClock(s, 'b3', 10, 61_000)).toEqual({ status: 'running', minute: 1, secondsLeft: 60 })
    expect(S.emomClock(s, 'b3', 10, 60_500).secondsLeft).toBe(1)
    expect(S.emomClock(s, 'b3', 10, 601_000).status).toBe('over')
    s = S.closeEmom(S.markMinute(s, 'b3', 1, 'done'), 'b3')
    expect(S.sessionProgress(s)).toEqual({ done: 1, total: 15 })
    expect(S.finishSession(s, 700_000).emoms[0].results[1]).toBe('done')
  })
  it('смена варианта перезаполняет строки, но не трогает начатое', () => {
    const s = S.changeSessionExercise(start(), 'a-squat', (e) => ({ ...e, variantId: 'squat-double' }), [])
    expect(s.rows['a-squat'][0]).toMatchObject({ weight: 38, value: 10 })
    const begun = doNext(start())
    expect(S.changeSessionExercise(begun, 'a-squat', (e) => ({ ...e, variantId: 'squat-double' }), [])).toBe(begun)
  })
  it('новый вес переходит на следующие подходы, но не на сделанные', () => {
    const s = S.setRow(doNext(start()), 'a-squat', 1, 22.5, 15)
    expect(s.rows['a-squat'].map((r) => [r.weight, r.value])).toEqual([[19, 12], [22.5, 15], [22.5, 12], [22.5, 12]])
  })
  it('пропускает пустые блоки', () => {
    const p = fixture()
    if (p.A[0].kind === 'circuit') p.A[0].exercises = []
    expect(S.startSession(plan('A', p), [], 0, 's').blocks).toHaveLength(2)
    expect(S.hasContent([p.A[0]])).toBe(false)
  })
  it('история не меняется от правок программы', () => {
    const p = fixture()
    const w = S.finishSession(doNext(S.startSession(plan('A', p), [], 0, 's')), 0)
    if (p.A[0].kind === 'circuit') Object.assign(p.A[0].exercises[0].ladder[0], { name: 'X', weight: 99 })
    expect(w.exercises[0]).toMatchObject({ name: 'Гоблет-присед', weight: 19 })
  })
})

describe('разминка и мышцы', () => {
  it('разминка не попадает в тоннаж, рекорды и подходы по мышцам', () => {
    const l = log([30, 15])
    l.sets[0].kind = 'warmup'
    const w = workout('2026-12-01', [l])
    expect(workoutVolume(w).kg).toBe(19 * 15)
    expect(personalRecords([w])).toMatchObject([{ value: 15 }])
    expect(setsByMuscle([w])).toMatchObject({ legs: 1, back: 0 })
  })
})

describe('сон', () => {
  const night = (bed: string, wake: string, wakeups = 0) => ({ bed, wake, wakeups })
  it('считает через полночь', () => {
    expect(H.sleepMinutes(night('23:30', '07:00'))).toBe(450)
    expect(H.sleepMinutes(night('00:30', '08:00'))).toBe(450)
    expect(H.formatMinutes(450)).toBe('7 ч 30 мин')
  })
  it('режим не ломается на полуночи', () => {
    const s = H.sleepScore({ '2026-12-16': night('23:50', '08:00'), '2026-12-17': night('00:10', '08:10') }, '2026-12-17', 480)
    expect(s?.total).toBe(100)
    expect(s?.parts).toHaveLength(3)
  })
  it('снижает балл за недосып и пробуждения', () => {
    const s = H.sleepScore({ '2026-12-17': night('02:00', '08:00', 2) }, '2026-12-17', 480)
    expect(s?.parts).toHaveLength(2)
    expect(s?.total).toBe(Math.round(((0.5 * 50 + 0.6 * 20) / 70) * 100))
    expect(H.sleepScore({}, '2026-12-17', 480)).toBeNull()
  })
  it('банк сна складывает записанные ночи недели', () => {
    const d = { '2026-12-17': night('00:00', '07:00'), '2026-12-16': night('23:00', '08:00'), '2026-12-01': night('00:00', '01:00') }
    expect(H.sleepBank(d, '2026-12-17', 480)).toBe(0)
  })
})

describe('активность и период', () => {
  it('не считает прогулку дважды вместе с её шагами', () => {
    const d = { ...defaultData(), weights: { '2026-12-01': 100 }, steps: { '2026-12-17': 10_000 } }
    d.activities = [{ id: '1', date: '2026-12-17', kind: 'walk' as const, minutes: 60 }, { id: '2', date: '2026-12-17', kind: 'bike' as const, minutes: 30 }]
    expect(H.dayActivity(d, '2026-12-17')).toMatchObject({ minutes: 90, kcal: 500 + 350 })
  })
  it('сравнивает период с предыдущим', () => {
    const d = { ...defaultData(), settings: { ...defaultSettings(), trainingDays: [1, 3, 5] }, workouts: [workout('2026-12-08', [log([10])]), workout('2026-12-16', [log([20])])], steps: { '2026-12-08': 5000, '2026-12-16': 10_000 } }
    expect(H.periodStats(d, '2026-12-17', 7)).toMatchObject({ planned: 3, avgSteps: 10_000, tonnage: 380, from: '2026-12-11' })
    const titles = H.insights(d, '2026-12-17', 7).map((i) => i.title)
    expect(titles).toEqual(['Шагов достаточно', 'Тоннаж растёт', 'Тренировок меньше плана'])
    expect(H.insights(defaultData(), '2026-12-17', 7)).toEqual([])
  })
})

describe('база упражнений', () => {
  it('id уникальны, таксономия заполнена', () => {
    expect(new Set(LIBRARY.map((e) => e.id)).size).toBe(LIBRARY.length)
    expect(new Set(LIBRARY.map((e) => e.name)).size).toBe(LIBRARY.length)
    for (const e of LIBRARY) {
      expect(TARGETS[e.muscle], e.id).toContain(e.target)
      expect(EQUIPMENT_IDS, e.id).toContain(e.equipment)
      expect(['reps', 'reps_per_side', 'time'], e.id).toContain(e.type)
      expect(e.en, e.id).toBeTruthy()
    }
  })
  it('ищет по-русски, по-английски и без ё', () => {
    const ids = (query: string) => filterExercises(LIBRARY, { ...NO_FILTER, query }).map((e) => e.id)
    expect(ids('жим лежа штанг')).toContain('bench-press')
    expect(ids('bench press')).toContain('bench-press')
    expect(ids('абракадабра')).toEqual([])
  })
  it('фильтры складываются', () => {
    const list = filterExercises(LIBRARY, { ...NO_FILTER, muscle: 'legs', mechanic: 'isolation', weighted: false })
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((e) => e.muscle === 'legs' && e.mechanic === 'isolation' && !isWeighted(e))).toBe(true)
    expect(groupExercises(LIBRARY, 'legs').map(([t]) => t)).toEqual(TARGETS.legs)
    expect(groupExercises(LIBRARY, null)).toHaveLength(7)
  })
  it('упражнение базы получает диапазон и вес', () => {
    const bench = LIBRARY.find((e) => e.id === 'bench-press')!
    expect(toPlanExercise(bench, 'x').ladder[0]).toMatchObject({ weight: 20, min: 8, max: 12 })
    expect(toPlanExercise(bench, 'x', 62.5).ladder[0].weight).toBe(62.5)
  })
})

describe('свои тренировки', () => {
  it('считает подходы по мышцам', () => {
    const sets = P.plannedSets(program.A)
    expect(Object.values(sets).reduce((a, b) => a + b, 0)).toBe(P.setsOf(program.A))
    expect(sets.legs).toBeGreaterThan(0)
  })
  const ex = (id: string) => toPlanExercise(LIBRARY.find((e) => e.id === id)!, `${id}-x`)
  const blocks = () => [P.singleBlock('1', ex('squat')), P.singleBlock('2', ex('plank')), P.singleBlock('3', ex('dips'))]
  const ids = (bs: ReturnType<typeof P.moveBlock>) => bs.map((b) => (b.kind === 'circuit' ? b.exercises.map((e) => e.variantId) : []))
  it('двигает, объединяет в суперсет и разъединяет', () => {
    expect(ids(P.moveBlock(blocks(), '1', 1))).toEqual([['plank'], ['squat'], ['dips']])
    expect(ids(P.moveBlock(blocks(), '1', -1))).toEqual([['squat'], ['plank'], ['dips']])
    const linked = P.linkNext(blocks(), '1')
    expect(ids(linked)).toEqual([['squat', 'plank'], ['dips']])
    expect(P.linkNext(blocks(), '3')).toHaveLength(3)
    let n = 0
    const apart = P.unlink(linked, '1', () => `u${n++}`)
    expect(ids(apart)).toEqual([['squat'], ['plank'], ['dips']])
    expect(new Set(apart.map((b) => b.id)).size).toBe(3)
  })
  it('удаляет блок вместе с последним упражнением', () => {
    expect(P.removeExercise(blocks(), 'plank-x')).toHaveLength(2)
    expect(ids(P.removeExercise(P.linkNext(blocks(), '1'), 'plank-x'))).toEqual([['squat'], ['dips']])
  })
  it('копия не делит id с оригиналом', () => {
    let n = 0
    const p = { ...P.newPlan('p', 'Ноги', 1), blocks: blocks() }
    const copy = P.duplicatePlan(p, () => `n${n++}`, 2)
    expect(copy.name).toBe('Ноги, копия')
    expect(P.exercisesOf(copy.blocks).some((e) => P.exercisesOf(p.blocks).some((x) => x.id === e.id))).toBe(false)
  })
  it('первой предлагает ту, что давно не делали, и прячет архив', () => {
    const plans = ['a', 'b', 'c'].map((id, i) => ({ ...P.newPlan(id, id, i), archived: id === 'c' }))
    expect(P.plansInOrder(plans, [workout('2026-12-01', [], 'a')]).map((p) => p.id)).toEqual(['b', 'a'])
  })
  it('правка своего упражнения доходит до тренировок', () => {
    const mine = { id: 'my', name: 'Тяга шины', muscle: 'back', target: 'Широчайшие', mechanic: 'compound', equipment: 'none', type: 'reps' } as const
    const p = { ...P.newPlan('p', 'P', 0), blocks: [P.singleBlock('1', toPlanExercise({ ...mine, en: '', family: 'my' }, 'e'))] }
    const [next] = P.syncCustom([p], { ...mine, name: 'Тяга колеса', muscle: 'legs' })
    expect(P.exercisesOf(next.blocks)[0]).toMatchObject({ muscle: 'legs', ladder: [{ name: 'Тяга колеса' }] })
  })
  it('результат общий для одного движения в разных тренировках, совет — прибавить вес', () => {
    const e = { ...ex('squat'), id: 'other' }
    const l = log([12, 12, 12], { family: 'barbell-squat', variantId: 'squat', weight: 20, min: 8, max: 12 })
    const ws = ['2026-12-01', '2026-12-03', '2026-12-05'].map((d) => workout(d, [l]))
    expect(goalFor(ws, e, 0)).toMatchObject({ kind: 'heavier', weight: 22.5 })
    expect(adviceFor(ws, e, 90)).toEqual({ kind: 'heavier', weight: 22.5 })
  })
})

describe('хранение', () => {
  it('экспорт и импорт возвращают те же данные, включая незавершённую тренировку', () => {
    const d = { ...defaultData(), weights: { '2026-12-01': 119.5 }, steps: { '2026-12-01': 8000 }, workouts: [workout('2026-12-01', [log([12], {}, 'ok')])] }
    d.active = S.startEmom(S.startSession(plan('B'), [], 5, 's'), 'b3', 10)
    expect(parseData(serialize(d))).toEqual({ ok: true, data: d, photos: [] })
  })
  it('переносит данные первой версии вместе с незаконченной тренировкой', () => {
    const v1 = JSON.parse(serialize(defaultData()))
    v1.version = 1
    v1.program = fixture()
    for (const k of ['plans', 'custom']) delete v1[k]
    delete v1.settings.theme
    for (const k of ['measures', 'sleep', 'activities', 'water']) delete v1[k]
    for (const k of ['sleepGoalMin', 'activityGoalMin', 'waterGoalMl']) delete v1.settings[k]
    for (const b of [...v1.program.A, ...v1.program.B]) for (const e of b.exercises ?? []) delete e.muscle
    const { muscle: _m, ...old } = log([15, 14], {}, 'easy')
    v1.workouts = [{ ...workout('2026-12-01'), name: undefined, exercises: [{ ...old, sets: [{ value: 15, rir: 'easy' }] }] }]
    v1.active = {
      id: 'x', workoutId: 'A', startedAt: 1, pausedAt: 5, pausedTotal: 0, lastSeen: 5, blocks: v1.program.A,
      pos: { block: 0, round: 0, ex: 1 }, phase: 'work', rest: null, stopwatch: { startAt: null, acc: 0 },
      sets: [{ pos: { block: 0, round: 0, ex: 0 }, value: 17, rir: 'ok' }], emoms: {},
    }
    const res = parseData(JSON.stringify(v1))
    if (!res.ok) throw new Error(res.error)
    expect(res.data.version).toBe(4)
    expect(res.data.plans.map((p) => [p.name, p.archived])).toEqual([['Тренировка A', true], ['Тренировка B', true]])
    const last = res.data.plans[1].blocks.at(-1)!
    expect(last.kind === 'emom' && last.odd[0].name).toBe('Махи гантелью')
    expect(res.data.workouts[0].name).toBe('Тренировка A')
    expect(res.data.active?.name).toBe('Тренировка A')
    expect(res.data.settings.theme).toBe('auto')
    expect(res.data.workouts[0].exercises[0]).toMatchObject({ muscle: 'legs', sets: [{ kind: 'work', weight: 19, value: 15, rir: 'easy' }] })
    expect(res.data.active?.rows['a-squat'][0]).toMatchObject({ value: 17, done: true, rir: 'ok' })
    expect(S.nextRow(res.data.active!)).toEqual({ exerciseId: 'a-pushup', rowId: 0 })
  })
  it('отделяет фото от остальных данных', () => {
    const photos = [{ date: '2026-12-01', src: 'data:image/jpeg;base64,AAAA' }]
    const res = parseData(JSON.stringify({ ...defaultData(), photos }))
    expect(res).toEqual({ ok: true, data: defaultData(), photos })
    expect(parseData(JSON.stringify({ ...defaultData(), photos: [{ date: '2026-12-01', src: 'https://x.y/z.jpg' }] })).ok).toBe(false)
  })
  it('отклоняет чужие и повреждённые файлы', () => {
    expect(parseData('{').ok).toBe(false)
    expect(parseData('[]').ok).toBe(false)
    expect(parseData('{"version":99}')).toMatchObject({ ok: false, error: expect.stringContaining('новой') })
    expect(parseData(JSON.stringify({ ...defaultData(), weights: { '2026-13-01': 1 } })).ok).toBe(false)
    expect(parseData(JSON.stringify({ ...defaultData(), workouts: [{ id: 'x' }] })).ok).toBe(false)
  })
  it('в чистом аккаунте нет чужих целей, а в старых данных цель остаётся', () => {
    expect(defaultData().settings).toMatchObject({ trainingDays: [], unset: ['startWeight', 'loseKg'] })
    const old = defaultData()
    delete old.settings.unset
    const res = parseData(serialize(old))
    expect(res.ok && res.data.settings.unset).toBeUndefined()
  })
  it('сохраняет копию нечитаемых данных', () => {
    const m = new Map([[STORAGE_KEY, 'мусор']])
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage
    expect(loadData(store)).toEqual(defaultData())
    expect(m.get(`${STORAGE_KEY}-backup`)).toBe('мусор')
  })
})

describe('облако Telegram', () => {
  /** Облако с настоящими ограничениями: 1024 записи, 4096 символов, свои правила для имён. */
  const cloudKV = () => {
    const m = new Map<string, string>()
    const kv: CloudKV & { m: Map<string, string>; writes: string[]; broken: boolean } = {
      m, writes: [], broken: false,
      get: async (keys) => { if (kv.broken) throw new Error('нет связи'); return Object.fromEntries(keys.map((k) => [k, m.get(k) ?? ''])) },
      set: async (k, v) => {
        if (kv.broken) throw new Error('нет связи')
        if (!/^[\w-]{1,128}$/.test(k) || v.length > 4096 || (m.size >= 1024 && !m.has(k))) throw new Error('VALUE_INVALID')
        kv.writes.push(k); m.set(k, v)
      },
      keys: async () => [...m.keys()],
      remove: async (keys) => keys.forEach((k) => m.delete(k)),
    }
    return kv
  }
  const device = (kv: CloudKV, data = defaultData(), memory = new Map<string, string>()) => {
    const d = { data, memory, sync: null as unknown as CloudSync, edit: (fn: (x: AppData) => AppData) => { d.data = fn(d.data); d.sync.changed(d.data) } }
    d.sync = new CloudSync(kv, { read: () => d.data, replace: (fn) => { d.data = fn(d.data) } }, { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) }, 'c')
    return d
  }
  const steps = (date: string, n: number) => (x: AppData): AppData => ({ ...x, steps: { ...x.steps, [date]: n } })

  it('упаковка обратима, в том числе для кириллицы', async () => {
    const text = 'Жим штанги лёжа 💪 '.repeat(900)
    const packed = await encode(text)
    expect(packed.length).toBeLessThan(text.length / 10)
    expect(await decode(packed)).toBe(text)
  })
  it('пустое устройство получает записи, большая история режется на куски', async () => {
    const kv = cloudKV()
    const a = device(kv)
    const noise = () => Math.random().toString(36)
    a.edit((x) => ({ ...x, custom: Array.from({ length: 2000 }, () => ({ id: noise(), name: noise(), muscle: 'legs', target: 'Квадрицепс', mechanic: 'compound', equipment: 'none', type: 'reps' })) }))
    await a.sync.sync()
    expect(kv.m.size).toBeGreaterThan(5)
    const b = device(kv)
    await b.sync.sync()
    expect(b.data).toEqual(a.data)
    expect(b.sync.getStatus().state).toBe('saved')
  })
  it('подход в идущей тренировке не переписывает историю, отметка времени не пишет ничего', async () => {
    const kv = cloudKV()
    const a = device(kv)
    a.edit(steps('2026-12-01', 1))
    await a.sync.sync()
    a.edit((x) => ({ ...x, active: S.startSession(plan('A'), [], 1, 's') }))
    await a.sync.sync()
    kv.writes = []
    a.edit((x) => ({ ...x, active: { ...x.active!, lastSeen: 99 } }))
    await a.sync.sync()
    expect(kv.writes).toEqual([])
    a.edit((x) => ({ ...x, active: { ...x.active!, rest: { endAt: 5000, total: 60 } } }))
    await a.sync.sync()
    expect(kv.writes.some((k) => k.startsWith('live'))).toBe(true)
    expect(kv.writes.some((k) => k.startsWith('main'))).toBe(false)
    const b = device(kv)
    await b.sync.sync()
    expect(b.data.active?.rest).toEqual({ endAt: 5000, total: 60 })
  })
  it('правки с двух устройств складываются', async () => {
    const kv = cloudKV()
    const a = device(kv), b = device(kv)
    a.edit(steps('2026-12-01', 1000)); await a.sync.sync(); await b.sync.sync()
    kv.broken = true
    b.edit(steps('2026-12-02', 2000)); await b.sync.sync()
    expect(b.sync.getStatus().state).toBe('error')
    kv.broken = false
    a.edit(steps('2026-12-03', 3000)); await a.sync.sync()
    await b.sync.sync(); await a.sync.sync()
    expect(a.data.steps).toEqual({ '2026-12-01': 1000, '2026-12-02': 2000, '2026-12-03': 3000 })
    expect(b.data.steps).toEqual(a.data.steps)
  })
  it('неотправленное уходит после перезапуска', async () => {
    const kv = cloudKV()
    const a = device(kv)
    a.edit(steps('2026-12-01', 1000)); await a.sync.sync()
    a.edit(steps('2026-12-02', 2000))
    const again = device(kv, a.data, a.memory)
    await again.sync.sync()
    const b = device(kv); await b.sync.sync()
    expect(b.data.steps['2026-12-02']).toBe(2000)
  })
  it('обрыв записи и мусор не портят данные, старые куски убираются', async () => {
    const kv = cloudKV()
    const a = device(kv)
    a.edit(steps('2026-12-01', 1)); await a.sync.sync()
    kv.m.set(`main_${(Date.now() - 1e6).toString(36)}-x_0`, 'мусор')
    for (let i = 2; i < 30; i++) { a.edit(steps('2026-12-01', i)); await a.sync.sync() }
    expect(kv.m.size).toBe(3)
  })
  it('нечитаемое облако не затирается само, только по кнопке', async () => {
    const kv = cloudKV()
    const a = device(kv)
    a.edit(steps('2026-12-01', 1)); await a.sync.sync()
    const chunk = [...kv.m.keys()].find((k) => k.startsWith('main'))!
    kv.m.set(chunk, 'gAAAA')
    const b = device(kv)
    b.edit(steps('2026-12-05', 5)); await b.sync.sync()
    expect(b.sync.getStatus()).toMatchObject({ state: 'error', broken: true })
    expect(kv.m.get(chunk)).toBe('gAAAA')
    await b.sync.sync(true)
    const c = device(kv); await c.sync.sync()
    expect(c.data.steps).toEqual({ '2026-12-05': 5 })
  })
  describe('полная очистка', () => {
    const erase = (d: ReturnType<typeof device>) => { d.data = defaultData(); return d.sync.wipe() }
    const two = async () => {
      const kv = cloudKV(), a = device(kv), b = device(kv)
      a.edit(steps('2026-12-01', 1000)); await a.sync.sync(); await b.sync.sync()
      return { kv, a, b }
    }
    it('правка с другого устройства не возвращает удалённое', async () => {
      const { kv, a, b } = await two()
      b.edit(steps('2026-12-02', 2000)); await b.sync.sync()
      kv.m.set('main_старьё'.replace(/[^\w]/g, 'x'), 'x')
      await erase(a); await b.sync.sync()
      expect(a.data).toEqual(defaultData())
      expect(b.data).toEqual(defaultData())
      expect(kv.m.size).toBe(3)
      const c = device(kv); await c.sync.sync()
      expect(c.data).toEqual(defaultData())
    })
    it('неотправленные старые записи другого устройства выбрасываются, новая тренировка остаётся', async () => {
      const { kv, a, b } = await two()
      kv.broken = true
      b.edit(steps('2026-12-02', 2000)); await b.sync.sync()
      kv.broken = false
      await erase(a)
      const active = S.startSession(plan('A'), [], Date.now() + 1000, 's')
      b.edit((x) => ({ ...x, active }))
      await b.sync.sync(); await b.sync.sync(); await a.sync.sync()
      expect(b.data).toEqual({ ...defaultData(), active })
      expect(a.data.steps).toEqual({})
      expect(a.data.active?.id).toBe('s')
    })
    it('без связи очистка дожидается её и переживает перезапуск', async () => {
      const { kv, a, b } = await two()
      kv.broken = true
      await erase(a)
      expect(a.sync.getStatus().state).toBe('error')
      kv.broken = false
      b.edit(steps('2026-12-03', 3000)); await b.sync.sync()
      const again = device(kv, a.data, a.memory)
      again.edit(steps('2026-12-09', 9)); await again.sync.sync(); await b.sync.sync()
      expect(again.data.steps).toEqual({ '2026-12-09': 9 })
      expect(b.data.steps).toEqual({ '2026-12-09': 9 })
    })
    it('очистка посреди сверки не проигрывает ей', async () => {
      const { a, b } = await two()
      b.edit(steps('2026-12-02', 2000)); await b.sync.sync()
      a.edit(steps('2026-12-03', 3000))
      const running = a.sync.sync()
      await Promise.resolve()
      void erase(a); await running
      await new Promise((r) => setTimeout(r, 200)); await a.sync.sync(); await b.sync.sync()
      expect(a.data).toEqual(defaultData())
      expect(b.data).toEqual(defaultData())
    })
    it('повреждённое облако тоже очищается', async () => {
      const { kv, a } = await two()
      kv.m.set('meta', '{'); await erase(a)
      expect(a.sync.getStatus().state).toBe('saved')
      expect(kv.m.size).toBe(3)
    })
  })
  it('законченная тренировка не воскресает при слиянии', () => {
    const active = S.startSession(plan('A'), [], 1, 's')
    const done = { id: 's', startedAt: 1 } as CompletedWorkout
    expect(merge({ ...defaultData(), workouts: [done] }, { ...defaultData(), active }).active).toBeNull()
  })
})

describe('экран упражнения и блины', () => {
  it('максимум на раз', () => {
    expect(oneRepMax(100, 1)).toBe(100)
    expect(oneRepMax(100, 6)).toBeCloseTo(120)
    expect(oneRepMax(100, 13)).toBeNull()
    expect(oneRepMax(0, 5)).toBeNull()
  })
  it('история не считает разминку лучшим подходом', () => {
    const l = log([8, 6], { weight: 50 })
    l.sets = [{ kind: 'warmup', weight: 90, value: 3, rir: null }, { kind: 'work', weight: 50, value: 8, rir: null }, { kind: 'work', weight: 60, value: 3, rir: null }]
    const w = { id: 'w', workoutId: 'A', name: 'A', date: '2026-12-01', startedAt: 1, finishedAt: 2, durationSec: 1, exercises: [l], emoms: [], note: 'плечо' }
    const [h] = exerciseHistory([w], 'squat-goblet')
    expect(h).toMatchObject({ weight: 60, value: 8, note: 'плечо' })
    expect(h.max).toBeCloseTo(66)
    expect(exerciseHistory([w], 'другое')).toEqual([])
  })
  it('блины', () => {
    expect(platesFor(100, 20, PLATES)).toEqual({ side: [25, 15], rest: 0 })
    expect(platesFor(72.5, 20, PLATES)).toEqual({ side: [25, 1.25], rest: 0 })
    expect(platesFor(80, 20, [25, 15])).toEqual({ side: [15, 15], rest: 0 })
    expect(platesFor(20, 20, PLATES)).toEqual({ side: [], rest: 0 })
    expect(platesFor(15, 20, PLATES)).toBeNull()
    expect(platesFor(63, 20, [20, 1.25])).toEqual({ side: [20, 1.25], rest: 0.5 })
    expect(platesFor(60, 20, [])).toEqual({ side: [], rest: 40 })
  })
})

describe('обмен ссылками', () => {
  let n = 0
  const uid = () => `u${n++}`
  const code = (url: string) => url.slice(BOT_LINK.length)
  it('тренировка доезжает целиком и остаётся в пределах ссылки', async () => {
    const own = { id: 'мой', name: 'Жим одной рукой у стены', muscle: 'chest', target: TARGETS.chest[1], mechanic: 'isolation', equipment: 'cable', type: 'reps_per_side' } as const
    const lib = LIBRARY.filter((_, i) => i % 12 === 0).slice(0, 10)
    const p: Plan = { id: 'x', name: 'Грудь и трицепс, тяжёлая', archived: false, createdAt: 0, blocks: [
      ...lib.map((e, i) => P.singleBlock(`b${i}`, toPlanExercise(e, `e${i}`, 10 + i * 2.5))),
      P.singleBlock('bo', toPlanExercise({ ...own, en: '', family: own.id }, 'eo', 12)), program.B.find((b) => b.kind === 'emom')!,
    ] }
    const url = (await planLink(p, [own]))!
    expect(code(url)).toMatch(/^[\w-]+$/)
    expect(code(url).length).toBeLessThanOrEqual(LINK_MAX)
    const got = (await readLink(code(url))) as SharedPlan
    const d = addShared(defaultData(), got, 'new', uid, 5)
    expect(d.custom).toHaveLength(1)
    expect(d.custom[0]).toMatchObject({ name: own.name, target: own.target, equipment: 'cable', type: 'reps_per_side' })
    const [mine] = d.plans
    expect(P.exercisesOf(mine.blocks).map((e) => e.ladder[0].weight)).toEqual(P.exercisesOf(p.blocks).map((e) => e.ladder[0].weight))
    expect(mine.blocks.at(-1)).toMatchObject({ kind: 'emom' })
    expect(parseData(serialize(d)).ok).toBe(true)
    // Второй раз то же упражнение не плодится.
    expect(addShared(d, got, 'new2', uid, 6).custom).toHaveLength(1)
  })
  it('прежние тренировки с лестницей вариантов тоже передаются', async () => {
    for (const id of ['A', 'B'] as const) {
      const got = (await readLink(code((await planLink(plan(id), []))!))) as SharedPlan
      expect(parseData(serialize(addShared(defaultData(), got, 'n', uid, 1))).ok).toBe(true)
    }
  })
  it('огромная тренировка честно не помещается', async () => {
    const big = { ...plan('A'), blocks: Array.from({ length: 60 }, (_, i) => P.singleBlock(uid(), toPlanExercise({ ...LIBRARY[0], id: uid(), name: `Своё ${Math.random()} ${i}` }, uid()))) }
    expect(await planLink(big, [])).toBeNull()
  })
  it('испорченные и чужие ссылки отвергаются', async () => {
    const forge = async (kind: string, x: unknown) => kind + (await encode(JSON.stringify(x))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
    for (const c of ['', 'p', 'pмусор', 'hello', await forge('p', ['A', [3, 90, [['bench-press', 8, 1e9, 1]]]]), await forge('p', ['A', [3, 90, [[['X', 99, 0, 0, 0, 0], 8, 12, 1]]]]),
      await forge('s', ['id', 'Имя', '2026-12-22', 1, 1, 1]), await forge('s', ['<b>', 'Имя', '2026-12-21', 1, 1, 1]), await forge('s', ['id', 'Имя', '2026-12-21', -1, 1, 1])])
      expect(await readLink(c)).toBeNull()
  })
  it('счёт недели', async () => {
    const s = weekScore([], '2026-12-22')
    expect(s).toEqual({ week: '2026-12-21', workouts: 0, kg: 0, records: 0 })
    const f = { id: 'abc', name: 'Рома', week: s.week, workouts: 3, kg: 12400, records: 2 }
    expect(((await readLink(code(await scoreLink(f)))) as SharedScore).friend).toEqual(f)
    const list = addScore([], f)
    expect(addScore(list, { ...f, workouts: 2 })).toBe(list)
    expect(addScore(list, { ...f, week: '2026-12-14', workouts: 9 })).toBe(list)
    expect(addScore(list, { ...f, workouts: 4 })).toHaveLength(1)
    expect(ranking([f, { ...f, id: 'x', workouts: 5 }, { ...f, id: 'y', week: '2026-12-14' }], s.week).map((x) => x.id)).toEqual(['x', 'abc'])
  })
})
