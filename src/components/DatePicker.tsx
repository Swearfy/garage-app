import { useState } from 'react'
import { Sheet } from './inplace'
import { Icon } from './Icon'
import { FormButton } from './note'
import { addMonths, isoDay, parseDay, todayDay } from '../lib/reminders'
import { fmtDate, locale, tr } from '../i18n'

/**
 * Mark (Anya's redesign 18 Dec 22:35, canvas "Date picker"): the app's own calendar, in place of the browser's
 * date box. Month grid starting on Monday, today outlined, the picked day filled with the
 * accent. Tapping a day picks it and closes. The month's name opens the twelve months, for a date long ago.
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

export function DatePickerSheet({ open, title, value, quick = [], clearable = true, min, max, onPick, onClose }: {
  open: boolean; title: string; value?: string; quick?: QuickDay[]; clearable?: boolean; min?: string; max?: string
  onPick: (day: string | undefined) => void; onClose: () => void
}) {
  const [month, setMonth] = useState(() => monthStart(value ?? todayDay()))
  const [months, setMonths] = useState(false) // the twelve months of a year instead of the days
  const [lastOpen, setLastOpen] = useState(open)
  // Back to the field's value each time the sheet opens.
  if (open !== lastOpen) { setLastOpen(open); if (open) { setMonths(false); setMonth(monthStart(value ?? todayDay())) } }

  const today = todayDay()
  const first = parseDay(month), year = first.getFullYear()
  const lead = (first.getDay() + 6) % 7 // Monday first
  const daysIn = new Date(year, first.getMonth() + 1, 0).getDate()
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => isoDay(new Date(year, first.getMonth(), i + 1)))]
  while (cells.length % 7) cells.push(null)
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' }).slice(0, 2))
  const monthName = first.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
  const go = (n: number) => setMonth(addMonths(month, months ? n * 12 : n))
  const pick = (d: string | undefined) => { onPick(d); onClose() }
  const chips = [...(quick.some((q) => q.day === today) ? [] : [{ label: tr('Today'), day: today }]), ...quick].filter((q) => (!max || q.day <= max) && (!min || q.day >= min))

  return (
    <Sheet open={open} title={title} onClose={onClose}>
      <div className="flex items-center gap-2 mb-2">
        <button type="button" className="btn btn-ghost btn-icon" aria-label={months ? tr('Previous year') : tr('Previous month')} onClick={() => go(-1)}><Icon name="chevron" className="rotate-180" /></button>
        <h3 className="flex-1 text-center"><button type="button" className="link-btn text-lg capitalize" aria-expanded={months} aria-live="polite" onClick={() => setMonths(!months)}>
          {months ? year : monthName}<Icon name="chevron" size={18} className={months ? '-rotate-90' : 'rotate-90'} /></button></h3>
        <button type="button" className="btn btn-ghost btn-icon" aria-label={months ? tr('Next year') : tr('Next month')} onClick={() => go(1)}><Icon name="chevron" /></button>
      </div>
      {months ? <div className="grid grid-cols-3 gap-2 mb-4">
        {Array.from({ length: 12 }, (_, i) => {
          const m = isoDay(new Date(year, i, 1)), on = (value ?? today).slice(0, 7) === m.slice(0, 7)
          return <button key={i} type="button" aria-pressed={on} disabled={(!!max && m > max) || (!!min && addMonths(m, 1) <= min)} className={`min-h-12 rounded-md capitalize disabled:opacity-40 ${on ? 'border border-primary text-strong' : ''}`}
            onClick={() => { setMonth(m); setMonths(false) }}>{fmtDate(new Date(year, i, 1), { month: 'short' })}</button>
        })}
      </div> : <div role="grid" aria-label={monthName} className="grid grid-cols-7 gap-1 mb-4">
        {weekdays.map((w) => <span key={w} role="columnheader" className="text-center text-sm text-muted py-1 capitalize">{w}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />
          const sel = d === value, isToday = d === today, off = (!!max && d > max) || (!!min && d < min)
          return (
            <button key={d} type="button" role="gridcell" aria-selected={sel} disabled={off}
              aria-label={fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              className={`h-11 rounded-md tabular ${sel ? 'bg-primary text-primary-content font-bold' : isToday ? 'border border-primary text-strong' : ''} ${off ? 'opacity-40' : ''}`}
              onClick={() => pick(d)}>{parseDay(d).getDate()}</button>
          )
        })}
      </div>}
      <div className="flex flex-wrap gap-2">
        {chips.map((q) => <button key={q.label} type="button" className="choice !flex-none !px-4" onClick={() => pick(q.day)}>{q.label}</button>)}
        {clearable && value && <button type="button" className="link-btn text-muted ms-auto" onClick={() => pick(undefined)}>{tr('Clear date')}</button>}
      </div>
    </Sheet>
  )
}

/** A form field that looks like an input and opens the calendar. Drop-in for <input type="date">. */
export function DateField({ label, value, onChange, quick, clearable = false, min, max, placeholder, hint }: {
  label: string; value?: string; onChange: (day: string | undefined) => void; quick?: QuickDay[]; clearable?: boolean; min?: string; max?: string; placeholder?: string; hint?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="min-w-0">
      <FormButton label={label} muted={!value} onClick={() => setOpen(true)}>{value === todayDay() ? tr('Today') : value ? fmtDate(value, { day: 'numeric', month: 'short', year: 'numeric' }) : placeholder ?? tr('Pick a date')}</FormButton>
      {hint && <span className="block text-sm text-muted mt-1">{hint}</span>}
      <DatePickerSheet open={open} title={label} value={value} quick={quick} clearable={clearable} min={min} max={max} onPick={onChange} onClose={() => setOpen(false)} />
    </div>
  )
}
