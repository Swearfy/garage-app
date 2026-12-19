import type { IconName } from './Icon'
import { IconTile } from './IconTile'
import type { Due, Reminder } from '../lib/reminders'

type ReminderTint = 'amber' | 'violet' | 'teal' | 'orange' | 'grey'

/** One icon per meaning, always the same. */
export function reminderIcon(r: Reminder): { icon: IconName; tint: ReminderTint } {
  if (r.kind === 'mot') return { icon: 'motTick', tint: 'teal' }
  if (r.kind === 'mileage') return { icon: 'speed', tint: 'teal' }
  if (r.kind === 'insurance') return { icon: 'shield', tint: 'violet' }
  if (r.kind === 'tax') return { icon: 'receipt', tint: 'violet' }
  const t = r.title.toLowerCase()
  if (/oil|fluid|coolant/.test(t)) return { icon: 'drop', tint: 'orange' }
  if (/chain|sprocket/.test(t)) return { icon: 'chainLink', tint: 'grey' }
  if (/tyre|tire/.test(t)) return { icon: 'tyre', tint: 'grey' }
  return { icon: 'build', tint: 'grey' }
}

/** Tinted icon tile: 40 px in rows, 48 px on cards. Due items turn amber. */
export function ReminderIcon({ r, due, size = 40 }: { r: Reminder; due?: Due; size?: 36 | 40 | 48 }) {
  const m = reminderIcon(r)
  const tint = due && (due.state === 'overdue' || due.state === 'soon') ? 'amber' : due?.state === 'off' ? 'grey' : m.tint
  // QA CH19: the shared IconTile, so Warm paper gets light tiles like everywhere else.
  return <IconTile name={due?.state === 'off' ? 'pause' : m.icon} tint={tint} size={size} />
}
