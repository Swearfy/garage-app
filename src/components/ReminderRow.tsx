import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { Vehicle } from '../db'
import { addMonths, markDone, setOff, snooze, startToday, todayDay, type Due, type Reminder } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { Icon } from './Icon'
import { ReminderIcon } from './ReminderIcon'
import { NotConfirmed } from './ui'
import { Dialog, DialogContent } from './shadcn/dialog'
import { openReminder } from './ReminderSheet'
import { locale } from '../i18n'
import { tr } from '../i18n'

type Item = { r: Reminder; v?: Vehicle; due: Due; showVehicle?: boolean }

/** "Due" marker: brass dot plus the word. Colour is never the only signal. */
export function DueMark({ due }: { due: Due }) {
  if (due.state !== 'overdue' && due.state !== 'soon') return null
  return <span className="inline-flex items-center gap-2 font-bold"><span className="w-2.5 h-2.5 rounded-[3px] bg-primary" aria-hidden="true" />{due.state === 'overdue' ? tr('Overdue') : tr('Due soon')}</span>
}

const unconfirmed = (r: Reminder) => r.confidence && r.confidence !== 'high'
const Title = ({ r, v, showVehicle }: Item) => (
  <span className="block">
    {r.title}{unconfirmed(r) && <> <NotConfirmed /></>}
    {showVehicle && v && <span className="ml-2 rounded-md bg-base-300 px-2 py-0.5 text-sm align-middle">{v.nickname}</span>}
  </span>
)

/** Plain list row: title (and vehicle chip), the full sentence muted, time left on the right. */
export function ReminderRow(x: Item) {
  const { r, v, due } = x
  const canStart = due.state === 'unknown' && (r.kind === 'service' || r.kind === 'other') && (r.every || r.everyMonths)
  return (
    <li className="border-b border-neutral last:border-b-0">
      {/* Mark (Anya 22:45): a reminder opens as a sheet; its details edit in place. */}
      <button type="button" onClick={() => openReminder(r.id)} className="w-full text-left flex items-center gap-3 min-h-[68px] py-2">
        <ReminderIcon r={r} due={due} />
        <span className="flex-1">
          <Title {...x} />
          <span className="block text-sm text-muted">{due.text}{r.payment ? tr(r.payment === 'monthly' ? ' · paid monthly' : ' · paid in one go') : ''}</span>
        </span>
        <span className={`tabular text-right ${due.state === 'overdue' || due.state === 'soon' ? 'font-bold' : 'text-muted'}`}>{due.short}</span>
        <Icon name="chevron" />
      </button>
      {canStart && (
        <button className="btn btn-tonal min-h-12 mb-3 ml-[52px]" onClick={async () => { await startToday(r, v); void syncNotifications() }}>
          {tr('Count from today')}{v?.mileage != null ? ` (${v.mileage.toLocaleString(locale())} ${v.unit === 'km' ? 'km' : 'miles'})` : ''}
        </button>
      )}
    </li>
  )
}

/** Card for something due soon or overdue: Mark as done, Snooze a week. */
export function ReminderCard(x: Item) {
  const { r, v, due } = x
  const [open, setOpen] = useState(false)
  const needsNewDate = r.kind === 'tax' || r.kind === 'insurance'
  const act = async (f: () => Promise<unknown>) => { await f(); void syncNotifications() }
  return (
    <li className="rounded-lg bg-base-200 p-4 mb-3">
      <button type="button" onClick={() => openReminder(r.id)} className="w-full text-left flex items-start gap-3 mb-3">
        <ReminderIcon r={r} due={due} size={48} />
        <span className="flex-1">
          <DueMark due={due} />
          <span className="block text-lg font-bold mt-1">{v && x.showVehicle ? `${v.nickname}: ` : ''}{r.title}{unconfirmed(r) && <> <NotConfirmed /></>}</span>
          <span className="block text-muted">{due.text}</span>
        </span>
      </button>
      <div className="flex gap-2 flex-wrap">
        {r.kind === 'mileage' && v ? <Link to={`/garage/${v.id}`} className="btn btn-tonal min-h-12"><Icon name="speed" />{tr('Update mileage')}</Link> : <button className="btn btn-tonal min-h-12" onClick={() => setOpen(true)}>
          <Icon name="check" />{r.kind === 'mot' ? tr("Passed MOT") : needsNewDate ? tr("Renewed") : tr("Mark as done")}
        </button>}
        <button className="btn btn-text min-h-12" onClick={() => act(() => snooze(r, 7))}><Icon name="snooze" />{tr('Snooze a week')}</button>
        <button className="btn btn-text min-h-12" onClick={() => act(() => setOff(r, true))}>{tr('Not needed')}</button>
      </div>
      <DoneDialog open={open} r={r} onClose={() => setOpen(false)} onSave={(o) => act(() => markDone(r, v, o)).then(() => setOpen(false))} />
    </li>
  )
}

/** Mark as done: optional cost; tax and insurance also ask for the new end date. */
export function DoneDialog({ open, r, onClose, onSave }: { open: boolean; r: Reminder; onClose: () => void; onSave: (o: { newEnd?: string; cost?: number }) => void }) {
  const [end, setEnd] = useState('')
  const [cost, setCost] = useState('')
  const needsNewDate = r.kind === 'tax' || r.kind === 'insurance'
  useEffect(() => {
    if (open) { setEnd(needsNewDate ? addMonths(r.dueDate ?? todayDay(), 12) : ''); setCost('') }
  }, [open, r.dueDate, needsNewDate])
  const title = r.kind === 'mot' ? 'MOT passed' : needsNewDate ? `${r.title} renewed` : `${r.title} done`
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent title={title}>
      <form className="mt-2" onSubmit={(e) => { e.preventDefault(); onSave({ newEnd: end || undefined, cost: cost.trim() === '' ? undefined : Number(cost) }) }}>
        {needsNewDate && (
          <label className="block mb-4">
            <span className="block text-sm font-bold mb-1">{tr('New end date')}</span>
            <input type="date" className="input w-full" required value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        )}
        {!(needsNewDate && r.payment === 'monthly') && (
          <label className="block mb-2">
            <span className="block text-sm font-bold mb-1">{tr('What it cost in £')}</span>
            <input className="input w-full tabular" type="number" inputMode="decimal" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />
            <span className="block text-sm text-muted mt-1">{tr('Optional. Counts in Spending.')}</span>
          </label>
        )}
        <div className="flex justify-end gap-2 mt-6">
          <button type="button" className="btn btn-text" onClick={onClose}>{tr('Cancel')}</button>
          <button type="submit" className="btn btn-primary">{tr('Save')}</button>
        </div>
      </form>
      </DialogContent>
    </Dialog>
  )
}

/** Split a due list into the groups the Reminders screen uses. */
export function splitDue<T extends { due: Due }>(list: T[]) {
  const soonWindow = (d: Due) => (d.daysLeft != null && d.daysLeft <= 90) || (d.estDays != null && d.estDays <= 90) || (d.distanceLeft != null && d.distanceLeft <= 3000)
  return {
    due: list.filter((x) => x.due.state === 'overdue' || x.due.state === 'soon'),
    coming: list.filter((x) => x.due.state === 'ok' && soonWindow(x.due)),
    later: list.filter((x) => (x.due.state === 'ok' && !soonWindow(x.due)) || x.due.state === 'snoozed'),
    off: list.filter((x) => x.due.state === 'off'),
    noDate: list.filter((x) => x.due.state === 'unknown'),
  }
}

/** Done in the last 90 days, newest first. */
export function recentlyDone<T extends { r: Reminder }>(list: T[]) {
  const from = addMonths(todayDay(), -3)
  return list.flatMap((x) => (x.r.history ?? []).filter((h) => h.at >= from).map((h) => ({ ...x, at: h.at })))
    .sort((a, b) => b.at.localeCompare(a.at))
}
