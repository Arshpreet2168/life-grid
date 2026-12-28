export type Kind = 'profile' | 'goal' | 'check' | 'day' | 'review' | 'workout_plan' | 'workout' | 'food' | 'saved_meal' | 'body' | 'metric' | 'habit' | 'habit_log' | 'subject' | 'schedule' | 'attendance' | 'assignment' | 'exam' | 'project' | 'task' | 'coding' | 'expense' | 'budget' | 'assistant_job'
export type Data = Record<string, unknown>
export interface RemoteRecord {
  user_id: string; id: string; kind: Kind; data: Data; deleted: boolean; revision: number; updated_at: string
}
export interface Operation {
  id: string; data: Data; deleted: boolean; base: number
}
export interface LocalRecord extends RemoteRecord {
  key: string; dirty: boolean; pending?: Operation; conflict?: RemoteRecord | null
}
export interface Goal {
  title: string; frequency: 'daily' | 'weekly' | 'long-term'; weight: number; active: boolean; date?: string
}
export const localDate = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)
  const get = (type: string) => parts.find(p => p.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}
export function weekStart(date: string) {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7)
  return d.toISOString().slice(0, 10)
}
export function scoreGoals(goals: { weight: number; done: boolean }[]) {
  const total = goals.reduce((sum, g) => sum + Math.max(0, g.weight), 0)
  return total ? Math.round(100 * goals.reduce((sum, g) => sum + (g.done ? Math.max(0, g.weight) : 0), 0) / total) : 0
}
export async function stableId(value: string) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
  hash[6] = (hash[6] & 15) | 80
  hash[8] = (hash[8] & 63) | 128
  const h = Array.from(hash.slice(0, 16), b => b.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
