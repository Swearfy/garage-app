import { useState } from 'react'
import { Sheet } from './inplace'
import { Icon } from './Icon'
import { addMonths, isoDay, parseDay, todayDay } from '../lib/reminders'
import { fmtDate, locale, tr } from '../i18n'

/**
 * Mark (Anya's redesign 18 Dec 22:35, canvas "Date picker"): the app's own calendar, in place of the browser's
 * date box. Month grid starting on Monday, today outlined, the picked day filled with the accent, 44 px month
 * arrows, quick chips, then Clear date and a confirm button that shows the date. Nothing saves until confirm.
 */
export interface QuickDay { label: string; day: string }

/** Chips that look ahead (reminders, MOT): in 1 month, 6 months, 1 year. */
export const aheadChips = (): QuickDay[] => {
  const t = todayDay()
  return [
    { label: tr('In 1 month'), day: addMonths(t, 1) },
    { label: tr('In 6 months'), day: addMonths(t, 6) },
    { label: tr('In 1 year'), day: addMonths(t, 12) },
  ]
}
/** Chips that look back (costs, history, last done): today, yesterday. */
export const backChips = (): QuickDay[] => {
  const t = todayDay(); const y = parseDay(t); y.setDate(y.getDate() - 1)
  return [{ label: tr('Today'), day: t }, { label: tr('Yesterday'), day: isoDay(y) }]
}

const monthStart = (day: string) => { const d = parseDay(day); d.setDate(1); return isoDay(d) }

export function DatePickerSheet({ open, title, value, quick = [], clearable = true, max, onPick, onClose }: {
  open: boolean; title: string; value?: string; quick?: QuickDay[]; clearable?: boolean; max?: string
  onPick: (day: string | undefined) => void; onClose: () => void
}) {
  const [picked, setPicked] = useState<string | undefined>(value)
  const [month, setMonth] = useState(() => monthStart(value ?? todayDay()))
  const [lastOpen, setLastOpen] = useState(open)
  // Reset to the field's value each time the sheet opens.
  if (open !== lastOpen) { setLastOpen(open); if (open) { setPicked(value); setMonth(monthStart(value ?? todayDay())) } }

  const today = todayDay()
  const first = parseDay(month)
  const lead = (first.getDay() + 6) % 7 // Monday first
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => isoDay(new Date(first.getFullYear(), first.getMonth(), i + 1)))]
  while (cells.length % 7) cells.push(null)
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' }).slice(0, 2))
  const monthName = first.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
  const go = (n: number) => setMonth(addMonths(month, n))

  return (
    <Sheet open={open} title={title} onClose={onClose}>
      {quick.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {quick.map((q) => (
            <button key={q.label} type="button" aria-pressed={picked === q.day}
              className={`min-h-11 px-3 rounded-md ${picked === q.day ? 'bg-[var(--nav-pill)] text-strong' : 'bg-base-300'}`}
              onClick={() => { setPicked(q.day); setMonth(monthStart(q.day)) }}>{q.label}</button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2 mb-2">
        <button type="button" className="btn btn-ghost btn-icon" aria-label={tr('Previous month')} onClick={() => go(-1)}><Icon name="chevron" className="rotate-180" /></button>
        <h3 className="flex-1 text-center text-lg capitalize" aria-live="polite">{monthName}</h3>
        <button type="button" className="btn btn-ghost btn-icon" aria-label={tr('Next month')} onClick={() => go(1)}><Icon name="chevron" /></button>
      </div>
      <div role="grid" aria-label={monthName} className="grid grid-cols-7 gap-1 mb-4">
        {weekdays.map((w) => <span key={w} role="columnheader" className="text-center text-sm text-muted py-1 capitalize">{w}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />
          const sel = d === picked, isToday = d === today, off = !!max && d > max
          return (
            <button key={d} type="button" role="gridcell" aria-selected={sel} disabled={off}
              aria-label={fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              className={`h-11 rounded-md tabular ${sel ? 'bg-primary text-primary-content font-bold' : isToday ? 'border border-primary text-strong' : ''} ${off ? 'opacity-40' : ''}`}
              onClick={() => setPicked(d)}>{parseDay(d).getDate()}</button>
          )
        })}
      </div>
      <div className="flex gap-3">
        {clearable && <button type="button" className="btn btn-tonal flex-1" onClick={() => { onPick(undefined); onClose() }}>{tr('Clear date')}</button>}
        <button type="button" className="btn btn-primary flex-1" disabled={!picked} onClick={() => { onPick(picked); onClose() }}>
          {picked ? fmtDate(picked, { weekday: 'short', day: 'numeric', month: 'short' }) : tr('Pick a day')}
        </button>
      </div>
    </Sheet>
  )
}

/** A form field that looks like an input and opens the calendar. Drop-in for <input type="date">. */
export function DateField({ label, value, onChange, quick, clearable = false, max, placeholder, hint }: {
  label: string; value?: string; onChange: (day: string | undefined) => void; quick?: QuickDay[]; clearable?: boolean; max?: string; placeholder?: string; hint?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mb-5">
      <span className="block text-sm font-bold mb-1">{label}</span>
      <button type="button" className="input w-full flex items-center gap-3 text-left" aria-label={`${label}: ${value ? fmtDate(value, { day: 'numeric', month: 'long', year: 'numeric' }) : placeholder ?? tr('Not set')}`} onClick={() => setOpen(true)}>
        <span className={`flex-1 ${value ? '' : 'text-muted'}`}>{value ? fmtDate(value, { day: 'numeric', month: 'long', year: 'numeric' }) : placeholder ?? tr('Pick a day')}</span>
        <Icon name="event" className="text-muted" />
      </button>
      {hint && <span className="block text-sm text-muted mt-1">{hint}</span>}
      <DatePickerSheet open={open} title={label} value={value} quick={quick} clearable={clearable} max={max} onPick={onChange} onClose={() => setOpen(false)} />
    </div>
  )
}
