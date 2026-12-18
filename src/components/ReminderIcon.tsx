import { Icon, type IconName } from './Icon'
import type { Due, Reminder } from '../lib/reminders'

/** Tints from DESIGN-SYSTEM.md "Icons" (dark values; light falls back to the same, readable on both). */
const tints = {
  amber: ['#3A3223', '#E6B85C'], violet: ['#2E2A40', '#B7A6F5'], teal: ['#1D3234', '#7FCFCF'],
  orange: ['#3A2C22', '#E8A06A'], grey: ['#2A2F35', '#C9CED4'],
} as const

/** One icon per meaning, always the same. */
export function reminderIcon(r: Reminder): { icon: IconName; tint: keyof typeof tints } {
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
export function ReminderIcon({ r, due, size = 40 }: { r: Reminder; due?: Due; size?: 40 | 48 }) {
  const m = reminderIcon(r)
  const [bg, fg] = tints[due && (due.state === 'overdue' || due.state === 'soon') ? 'amber' : due?.state === 'off' ? 'grey' : m.tint]
  return (
    <span className="shrink-0 inline-flex items-center justify-center rounded-xl" style={{ width: size, height: size, background: bg, color: fg }} aria-hidden="true">
      <Icon name={due?.state === 'off' ? 'pause' : m.icon} size={size === 48 ? 26 : 22} />
    </span>
  )
}
