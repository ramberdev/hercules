import { telegram } from './telegram'

/** Звук (Web Audio) и вибрация. Всё молча отключается там, где API нет. */
let ctx: AudioContext | null = null

/** Браузеры разрешают звук только после касания. */
export const unlockAudio = () => {
  try {
    ctx ??= new AudioContext()
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  } catch {
    /* Web Audio недоступен */
  }
}

const tone = (freq: number, delay: number, length: number, volume = 0.25) => {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime + delay
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'square'
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(volume, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.001, t + length)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + length)
}

export const canVibrate = () => telegram() !== null || 'vibrate' in navigator

export type Signal = 'tick' | 'go' | 'record'
export const signal = (kind: Signal, on: { sound: boolean; vibration: boolean }) => {
  if (on.sound) {
    if (kind === 'tick') tone(660, 0, 0.1, 0.15)
    if (kind === 'go') [880, 880, 1320].forEach((f, i) => tone(f, i * 0.16, i === 2 ? 0.4 : 0.12))
    if (kind === 'record') [660, 880, 1100, 1320].forEach((f, i) => tone(f, i * 0.09, 0.25))
  }
  if (!on.vibration) return
  const haptic = telegram()?.HapticFeedback
  if (haptic) {
    if (kind === 'tick') haptic.impactOccurred('medium')
    else haptic.notificationOccurred('success')
  } else if ('vibrate' in navigator)
    navigator.vibrate(kind === 'tick' ? 40 : kind === 'go' ? [200, 100, 300] : [80, 40, 80, 40, 200])
}
