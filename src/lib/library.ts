import type { CustomExercise, Equipment, Exercise, ExerciseType, LibraryExercise, Mechanic, Muscle } from '../types'

/*
 * База упражнений. Набор собран из самых популярных движений в рейтингах силовых приложений,
 * группа мышц и тип движения сверены с открытой базой free-exercise-db (Unlicense, общественное достояние).
 */

export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: 'Грудь', back: 'Спина', legs: 'Ноги', glutes: 'Ягодицы', shoulders: 'Плечи', arms: 'Руки', core: 'Пресс и кор',
}
export const MUSCLE_IDS = Object.keys(MUSCLE_LABEL) as Muscle[]

/** Целевые мышцы внутри группы: второй уровень таксономии. */
export const TARGETS: Record<Muscle, string[]> = {
  chest: ['Середина груди', 'Верх груди', 'Низ груди'],
  back: ['Широчайшие', 'Середина спины', 'Поясница', 'Трапеции'],
  legs: ['Квадрицепс', 'Бицепс бедра', 'Приводящие', 'Икры'],
  glutes: ['Ягодицы'],
  shoulders: ['Передняя дельта', 'Средняя дельта', 'Задняя дельта'],
  arms: ['Бицепс', 'Трицепс', 'Предплечья'],
  core: ['Пресс', 'Косые мышцы', 'Стабилизация'],
}

export const MECHANIC_LABEL: Record<Mechanic, string> = { compound: 'Многосуставное', isolation: 'Изолирующее' }

export const EQUIPMENT: Record<Equipment, { label: string; weighted: boolean; start: number }> = {
  none: { label: 'Без снаряда', weighted: false, start: 0 },
  bar: { label: 'Турник и брусья', weighted: false, start: 0 },
  band: { label: 'Резинка', weighted: false, start: 0 },
  dumbbell: { label: 'Гантели', weighted: true, start: 10 },
  barbell: { label: 'Штанга', weighted: true, start: 20 },
  kettlebell: { label: 'Гиря', weighted: true, start: 16 },
  machine: { label: 'Тренажёр', weighted: true, start: 20 },
  cable: { label: 'Блок', weighted: true, start: 10 },
}
export const EQUIPMENT_IDS = Object.keys(EQUIPMENT) as Equipment[]
export const isWeighted = (e: Pick<LibraryExercise, 'equipment'>) => EQUIPMENT[e.equipment].weighted

/** Формат строки: id | название | английское название | целевая мышца | c(ompound) или i(solation) | снаряд | s(ide) или t(ime), если не повторы | семейство рекордов */
const RAW: Record<Muscle, string> = {
  chest: `
bench-press|Жим штанги лёжа|Bench Press|0|c|barbell
db-bench-press|Жим гантелей лёжа|Dumbbell Bench Press|0|c|dumbbell
pushup-floor|Отжимания от пола|Push-Up|0|c|none||pushup
incline-db-press|Жим гантелей на наклонной скамье|Incline Dumbbell Press|1|c|dumbbell
incline-bench-press|Жим штанги на наклонной скамье|Incline Bench Press|1|c|barbell
chest-press|Жим в тренажёре от груди|Machine Chest Press|0|c|machine
smith-bench|Жим лёжа в тренажёре Смита|Smith Machine Bench Press|0|c|machine
db-fly|Разведение гантелей лёжа|Dumbbell Fly|0|i|dumbbell
pec-deck|Сведение рук в тренажёре «бабочка»|Pec Deck, Machine Chest Fly|0|i|machine
cable-crossover|Сведение рук в кроссовере|Cable Crossover|0|i|cable
low-cable-crossover|Сведение рук с нижних блоков|Low Cable Crossover|1|i|cable
decline-bench-press|Жим штанги вниз головой|Decline Bench Press|2|c|barbell
chest-dips|Отжимания на брусьях с наклоном|Chest Dips|2|c|bar
press-basic|Жим гантелей лёжа на полу|Dumbbell Floor Press|0|c|dumbbell||floor-press
pushup-sofa|Отжимания от дивана|Incline Push-Up|2|c|none||pushup
pushup-feet|Отжимания, ноги на возвышении|Decline Push-Up|1|c|none||pushup
pushup-db|Отжимания на гантелях|Push-Up on Dumbbells|0|c|none||pushup
pushup-one-arm|Отжимания на одной руке|One Arm Push-Up|0|c|none|s
pushup-knees|Отжимания с колен|Knee Push-Up|0|c|none
band-chest-press|Жим резинки от груди|Band Chest Press|0|c|band`,
  back: `
deadlift|Становая тяга|Deadlift|2|c|barbell
pull-up|Подтягивания|Pull-Up|0|c|bar
lat-pulldown|Тяга верхнего блока|Lat Pulldown|0|c|cable
barbell-row|Тяга штанги в наклоне|Bent Over Row|1|c|barbell
row-support|Тяга гантели одной рукой|Dumbbell Row|1|c|dumbbell|s|row-one-arm
cable-row|Тяга нижнего блока сидя|Seated Cable Row|1|c|cable
chin-up|Подтягивания обратным хватом|Chin-Up|0|c|bar
neutral-pull-up|Подтягивания параллельным хватом|Neutral Grip Pull-Up|0|c|bar
t-bar-row|Тяга Т-грифа|T-Bar Row|1|c|barbell
row2-basic|Тяга двух гантелей в наклоне|Bent Over Two-Dumbbell Row|1|c|dumbbell||row-two
hex-deadlift|Становая тяга с трэп-грифом|Trap Bar Deadlift|2|c|barbell
barbell-shrug|Шраги со штангой|Barbell Shrug|3|i|barbell
db-shrug|Шраги с гантелями|Dumbbell Shrug|3|i|dumbbell
machine-row|Тяга в рычажном тренажёре|Machine Row|1|c|machine
pullover-cable|Пуловер на верхнем блоке|Straight-Arm Pulldown|0|i|cable
db-pullover|Пуловер с гантелью|Dumbbell Pullover|0|i|dumbbell
hyperextension|Гиперэкстензия|Back Extension|2|i|machine
superman|Супермен|Superman|2|i|none
inverted-row|Австралийские подтягивания|Inverted Row|1|c|bar
muscle-up|Выход силой|Muscle-Up|0|c|bar
band-row|Тяга резинки к поясу|Band Row|1|c|band
good-morning|Наклоны со штангой|Good Morning|2|c|barbell`,
  legs: `
squat|Приседания со штангой|Squat|0|c|barbell||barbell-squat
leg-press|Жим ногами|Leg Press|0|c|machine
front-squat|Фронтальные приседания|Front Squat|0|c|barbell
rdl-barbell|Румынская тяга со штангой|Romanian Deadlift|1|c|barbell
rdl-double|Румынская тяга с гантелями|Dumbbell Romanian Deadlift|1|c|dumbbell||rdl
leg-extension|Разгибание ног в тренажёре|Leg Extension|0|i|machine
seated-leg-curl|Сгибание ног сидя|Seated Leg Curl|1|i|machine
lying-leg-curl|Сгибание ног лёжа|Lying Leg Curl|1|i|machine
squat-goblet|Гоблет-присед|Goblet Squat|0|c|dumbbell||squat
squat-bulgarian|Болгарский сплит-присед|Bulgarian Split Squat|0|c|dumbbell|s|squat
hack-squat|Гакк-приседания|Hack Squat|0|c|machine
db-lunge|Выпады с гантелями|Dumbbell Lunge|0|c|dumbbell|s
lunge-double|Обратные выпады с гантелями|Reverse Lunge|0|c|dumbbell|s|lunge
walking-lunge|Выпады в ходьбе|Walking Lunge|0|c|none|s
bodyweight-squat|Приседания без веса|Bodyweight Squat|0|c|none
smith-squat|Приседания в тренажёре Смита|Smith Machine Squat|0|c|machine
step-up|Зашагивания на возвышение|Step-Up|0|c|none|s
pistol-squat|Приседания на одной ноге|Pistol Squat|0|c|none|s
wall-sit|Стульчик у стены|Wall Sit|0|i|none|t
standing-calf|Подъём на носки стоя в тренажёре|Standing Calf Raise|3|i|machine
seated-calf|Подъём на носки сидя|Seated Calf Raise|3|i|machine
calf-bodyweight|Подъём на носки без веса|Bodyweight Calf Raise|3|i|none
db-calf|Подъём на носки с гантелями|Dumbbell Calf Raise|3|i|dumbbell
hip-adduction|Сведение ног в тренажёре|Hip Adduction|2|i|machine
nordic-curl|Скандинавские сгибания|Nordic Curl|1|i|none
thruster-one|Трастер с гантелью|Dumbbell Thruster|0|c|dumbbell||thruster
jump-squat|Приседания с прыжком|Jump Squat|0|c|none`,
  glutes: `
hip-thrust|Ягодичный мост со штангой|Hip Thrust|0|c|barbell
sumo-deadlift|Становая тяга сумо|Sumo Deadlift|0|c|barbell
glute-bridge|Ягодичный мост без веса|Glute Bridge|0|i|none
single-glute-bridge|Ягодичный мост на одной ноге|Single Leg Glute Bridge|0|i|none|s
db-hip-thrust|Ягодичный мост с гантелью|Dumbbell Hip Thrust|0|c|dumbbell
swing-two|Махи гирей или гантелью|Kettlebell Swing|0|c|kettlebell||swing
sumo-squat-db|Приседания плие с гантелью|Plie Squat, Sumo Squat|0|c|dumbbell
cable-kickback|Отведение ноги назад на блоке|Cable Kickback|0|i|cable|s
hip-abduction|Разведение ног в тренажёре|Hip Abduction|0|i|machine
pull-through|Протяжка на блоке между ног|Cable Pull Through|0|c|cable
donkey-kick|Отведение ноги назад на четвереньках|Donkey Kick, Glute Kickback|0|i|none|s
monster-walk|Шаги в сторону с резинкой|Monster Walk|0|c|band|s`,
  shoulders: `
overhead-press|Жим штанги стоя|Overhead Press, Military Press|0|c|barbell
db-shoulder-press|Жим гантелей сидя|Dumbbell Shoulder Press|0|c|dumbbell
db-shoulder-press-standing|Жим гантелей стоя|Standing Dumbbell Press|0|c|dumbbell
lateral-raise|Подъём гантелей в стороны|Dumbbell Lateral Raise|1|i|dumbbell
machine-shoulder-press|Жим вверх в тренажёре|Machine Shoulder Press|0|c|machine
push-press|Жимовой швунг|Push Press|0|c|barbell
arnold-press|Жим Арнольда|Arnold Press|0|c|dumbbell
face-pull|Тяга каната к лицу|Face Pull|2|c|cable
front-raise|Подъём гантелей перед собой|Front Raise|0|i|dumbbell
rear-delt-fly|Разведение гантелей в наклоне|Rear Delt Fly, Reverse Fly|2|i|dumbbell
reverse-pec-deck|Обратная «бабочка»|Reverse Machine Fly|2|i|machine
cable-lateral|Подъём руки в сторону на блоке|Cable Lateral Raise|1|i|cable|s
upright-row|Тяга штанги к подбородку|Upright Row|1|c|barbell
pike-pushup|Отжимания уголком|Pike Push-Up|0|c|none
handstand-pushup|Отжимания в стойке на руках|Handstand Push-Up|0|c|none
band-pull-apart|Разведение резинки перед собой|Band Pull Apart|2|i|band
band-lateral|Подъём рук в стороны с резинкой|Band Lateral Raise|1|i|band`,
  arms: `
db-curl|Сгибание рук с гантелями|Dumbbell Curl|0|i|dumbbell
barbell-curl|Сгибание рук со штангой|Barbell Curl|0|i|barbell
hammer-curl|Молотки с гантелями|Hammer Curl|0|i|dumbbell
tricep-pushdown|Разгибание рук на блоке|Triceps Pushdown|1|i|cable
dips|Отжимания на брусьях|Dips|1|c|bar
ez-curl|Сгибание рук с EZ-грифом|EZ Bar Curl|0|i|barbell
preacher-curl|Сгибание рук на скамье Скотта|Preacher Curl|0|i|barbell
skull-crusher|Французский жим лёжа|Skull Crusher, Lying Triceps Extension|1|i|barbell
close-grip-bench|Жим лёжа узким хватом|Close Grip Bench Press|1|c|barbell
incline-curl|Сгибание рук на наклонной скамье|Incline Dumbbell Curl|0|i|dumbbell
concentration-curl|Концентрированное сгибание|Concentration Curl|0|i|dumbbell|s
cable-curl|Сгибание рук на нижнем блоке|Cable Curl|0|i|cable
overhead-extension|Разгибание рук с гантелью из-за головы|Overhead Triceps Extension|1|i|dumbbell
tricep-kickback|Разгибание руки назад в наклоне|Triceps Kickback|1|i|dumbbell|s
diamond-pushup|Отжимания узкой постановкой|Diamond Push-Up|1|c|none
bench-dips|Обратные отжимания от скамьи|Bench Dips|1|c|none
wrist-curl|Сгибание запястий со штангой|Wrist Curl|2|i|barbell
reverse-curl|Сгибание рук обратным хватом|Reverse Curl|2|i|barbell
dead-hang|Вис на турнике|Dead Hang|2|i|bar|t
band-curl|Сгибание рук с резинкой|Band Curl|0|i|band
band-pushdown|Разгибание рук с резинкой|Band Triceps Pushdown|1|i|band`,
  core: `
plank|Планка|Plank|2|i|none|t
crunch|Скручивания|Crunch|0|i|none
sit-up|Подъём корпуса|Sit-Up|0|i|none
hanging-leg-raise|Подъём ног в висе|Hanging Leg Raise|0|i|bar
leg-raise|Подъём ног лёжа|Lying Leg Raise|0|i|none
russian-twist|Русские скручивания|Russian Twist|1|c|none|s
bicycle-crunch|Велосипед|Bicycle Crunch|1|c|none|s
side-plank|Боковая планка|Side Plank|1|i|none|t
cable-crunch|Скручивания на верхнем блоке|Cable Crunch|0|i|cable
ab-wheel|Ролик для пресса|Ab Wheel Rollout|2|c|none
mountain-climber|Скалолаз|Mountain Climber|2|c|none|t
dead-bug|Мёртвый жук|Dead Bug|2|c|none|s
hollow-hold|Лодочка|Hollow Hold|2|i|none|t
side-bend|Наклоны в сторону с гантелью|Dumbbell Side Bend|1|i|dumbbell|s
wood-chop|Дровосек на блоке|Cable Wood Chop|1|c|cable|s
pallof-press|Жим Паллофа|Pallof Press|2|i|cable|s
carry-walk|Фермерская прогулка|Farmer's Walk|2|c|dumbbell|t|carry
burpee|Бёрпи|Burpee|2|c|none`,
}

const TYPE_BY_CODE: Record<string, ExerciseType> = { '': 'reps', s: 'reps_per_side', t: 'time' }

export const LIBRARY: LibraryExercise[] = MUSCLE_IDS.flatMap((muscle) =>
  RAW[muscle].trim().split('\n').map((line) => {
    const [id, name, en, target, mech, equipment, type = '', family = id] = line.split('|')
    return {
      id, name, en, muscle, target: TARGETS[muscle][Number(target)], mechanic: mech === 'c' ? 'compound' : 'isolation',
      equipment: equipment as Equipment, type: TYPE_BY_CODE[type], family,
    }
  }),
)

/** Своё упражнение в том же виде, что и строка базы. */
export const asLibrary = (e: CustomExercise): LibraryExercise => ({ ...e, en: '', family: e.id })

/** Что выполнялось: строка базы, своё упражнение или, если его уже удалили, то немногое, что осталось в журнале. */
export type ExerciseRef = Pick<LibraryExercise, 'id' | 'name' | 'muscle' | 'type'> & Partial<LibraryExercise>
export const findExercise = (custom: CustomExercise[], id: string): LibraryExercise | undefined => {
  const own = custom.find((c) => c.id === id)
  return own ? asLibrary(own) : LIBRARY.find((e) => e.id === id)
}

export interface Filter {
  query: string
  muscle: Muscle | null
  mechanic: Mechanic | null
  weighted: boolean | null
  equipment: Equipment | null
}
export const NO_FILTER: Filter = { query: '', muscle: null, mechanic: null, weighted: null, equipment: null }

const plain = (s: string) => s.toLowerCase().replaceAll('ё', 'е')

/** Каждое слово запроса должно встретиться в русском или английском названии, мышце или снаряде. */
export const filterExercises = (list: LibraryExercise[], f: Filter): LibraryExercise[] => {
  const words = plain(f.query).split(/\s+/).filter(Boolean)
  return list.filter((e) => {
    if (f.muscle && e.muscle !== f.muscle) return false
    if (f.mechanic && e.mechanic !== f.mechanic) return false
    if (f.equipment && e.equipment !== f.equipment) return false
    if (f.weighted !== null && isWeighted(e) !== f.weighted) return false
    const text = plain([e.name, e.en, e.target, MUSCLE_LABEL[e.muscle], EQUIPMENT[e.equipment].label].join(' '))
    return words.every((w) => text.includes(w))
  })
}

/** Без фильтра по мышцам группы верхнего уровня, внутри выбранной группы — целевые мышцы. */
export const groupExercises = (list: LibraryExercise[], muscle: Muscle | null): [string, LibraryExercise[]][] => {
  const groups = muscle
    ? TARGETS[muscle].map((t) => [t, list.filter((e) => e.target === t)] as [string, LibraryExercise[]])
    : MUSCLE_IDS.map((m) => [MUSCLE_LABEL[m], list.filter((e) => e.muscle === m)] as [string, LibraryExercise[]])
  return groups.filter(([, items]) => items.length > 0)
}

const rangeFor = (e: LibraryExercise): [number, number] =>
  e.type === 'time' ? [30, 60] : !isWeighted(e) ? [8, 20] : e.mechanic === 'compound' ? [8, 12] : [10, 15]

/** Упражнение базы → упражнение тренировки. Вес берётся из прошлого раза, если он есть. */
export const toPlanExercise = (e: LibraryExercise, id: string, lastWeight?: number): Exercise => {
  const [min, max] = rangeFor(e)
  return {
    id, family: e.family, muscle: e.muscle, restSec: 0, toReserve: false, variantId: e.id,
    ladder: [{ id: e.id, name: e.name, type: e.type, weight: lastWeight ?? EQUIPMENT[e.equipment].start, min, max }],
  }
}
