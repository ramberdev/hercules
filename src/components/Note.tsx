import type { AppData } from '../types'

export const NOTE_MAX = 500

export const NoteField = ({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (text: string) => void }) => (
  <label className="block">
    <span className="mb-1 block pl-1 text-sm text-dim">{label}</span>
    <textarea className="field block resize-none" rows={2} maxLength={NOTE_MAX} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} style={{ fieldSizing: 'content' } as React.CSSProperties} />
  </label>
)

/** Пустая заметка удаляется целиком. */
export const setExerciseNote = (d: AppData, id: string, text: string): AppData => {
  const { [id]: _old, ...rest } = d.exerciseNotes
  return { ...d, exerciseNotes: text.trim() ? { ...rest, [id]: text } : rest }
}
export const setWorkoutNote = (d: AppData, id: string, note: string): AppData => ({ ...d, workouts: d.workouts.map((w) => (w.id === id ? { ...w, note } : w)) })
