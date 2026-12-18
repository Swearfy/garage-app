import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { Vehicle } from '../db'
import { addMonths, markDone, setOff, snooze, startToday, todayDay, type Due, type Reminder } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { Icon } from './Icon'
import { ReminderIcon } from './ReminderIcon'

type Item = { r: Reminder; v?: Vehicle; due: Due; showVehicle?: boolean }

/** "Due" marker: brass dot plus the word. Colour is never the only signal. */
export function DueMark({ due }: { due: Due }) {
  if (due.state !== 'overdue' && due.state !== 'soon') return null
  return <span className="inline-flex items-center gap-2 font-bold"><span className="w-2.5 h-2.5 rounded-[3px] bg-primary" aria-hidden="true" />{due.state === 'overdue' ? 'Overdue' : 'Due soon'}</span>
}

const unconfirmed = (r: Reminder) => r.confidence && r.confidence !== 'high'
const Title = ({ r, v, showVehicle }: Item) => (
  <span className="block">
    {r.title}{unconfirmed(r) && <span className="text-muted"> ❓<span className="sr-only"> suggested interval, not confirmed</span></span>}
    {showVehicle && v && <span className="ml-2 rounded-md bg-base-300 px-2 py-0.5 text-sm align-middle">{v.nickname}</span>}
  </span>
)

/** Plain list row: title (and vehicle chip), the full sentence muted, time left on the right. */
export function ReminderRow(x: Item) {
  const { r, v, due } = x
  const canStart = due.state === 'unknown' && (r.kind === 'service' || r.kind === 'other') && (r.every || r.everyMonths)
  return (
    <li className="border-b border-neutral last:border-b-0">
      <Link to={`/reminders/${r.id}`} className="flex items-center gap-3 min-h-[68px] py-2">
        <ReminderIcon r={r} due={due} />
        <span className="flex-1">
          <Title {...x} />
          <span className="block text-sm text-muted">{due.text}{r.payment ? ` · paid ${r.payment === 'monthly' ? 'monthly' : 'in one go'}` : ''}</span>
        </span>
        <span className={`tabular text-right ${due.state === 'overdue' || due.state === 'soon' ? 'font-bold' : 'text-muted'}`}>{due.short}</span>
        <Icon name="chevron" />
      </Link>
      {canStart && (
        <button className="btn btn-tonal min-h-12 mb-3 ml-[52px]" onClick={async () => { await startToday(r, v); void syncNotifications() }}>
          Count from today{v?.mileage != null ? ` (${v.mileage.toLocaleString('en-GB')} ${v.unit === 'km' ? 'km' : 'miles'})` : ''}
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
    <li className="rounded-[20px] bg-base-200 p-4 mb-3">
      <Link to={`/reminders/${r.id}`} className="flex items-start gap-3 mb-3">
        <ReminderIcon r={r} due={due} size={48} />
        <span className="flex-1">
          <DueMark due={due} />
          <span className="block text-lg font-bold mt-1">{v && x.showVehicle ? `${v.nickname}: ` : ''}{r.title}{unconfirmed(r) && ' ❓'}</span>
          <span className="block text-muted">{due.text}</span>
        </span>
      </Link>
      <div className="flex gap-2 flex-wrap">
        {r.kind === 'mileage' && v ? <Link to={`/garage/${v.id}`} className="btn btn-tonal min-h-12"><Icon name="speed" />Update mileage</Link> : <button className="btn btn-tonal min-h-12" onClick={() => setOpen(true)}>
          <Icon name="check" />{r.kind === 'mot' ? 'Passed MOT' : needsNewDate ? 'Renewed' : 'Mark as done'}
        </button>}
        <button className="btn btn-text min-h-12" onClick={() => act(() => snooze(r, 7))}><Icon name="snooze" />Snooze a week</button>
        <button className="btn btn-text min-h-12" onClick={() => act(() => setOff(r, true))}>Not needed</button>
      </div>
      <DoneDialog open={open} r={r} onClose={() => setOpen(false)} onSave={(o) => act(() => markDone(r, v, o)).then(() => setOpen(false))} />
    </li>
  )
}

/** Mark as done: optional cost; tax and insurance also ask for the new end date. */
function DoneDialog({ open, r, onClose, onSave }: { open: boolean; r: Reminder; onClose: () => void; onSave: (o: { newEnd?: string; cost?: number }) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [end, setEnd] = useState('')
  const [cost, setCost] = useState('')
  const needsNewDate = r.kind === 'tax' || r.kind === 'insurance'
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) { setEnd(needsNewDate ? addMonths(r.dueDate ?? todayDay(), 12) : ''); setCost(''); d.showModal() }
    if (!open && d.open) d.close()
  }, [open, r.dueDate, needsNewDate])
  const title = r.kind === 'mot' ? 'MOT passed' : needsNewDate ? `${r.title} renewed` : `${r.title} done`
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby={`done-${r.id}`}>
      <form className="modal-box rounded-[28px] bg-base-200" onSubmit={(e) => { e.preventDefault(); onSave({ newEnd: end || undefined, cost: cost.trim() === '' ? undefined : Number(cost) }) }}>
        <h2 id={`done-${r.id}`} className="text-xl font-bold mb-4">{title}</h2>
        {needsNewDate && (
          <label className="block mb-4">
            <span className="block text-sm font-bold mb-1">New end date</span>
            <input type="date" className="input w-full" required value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        )}
        {!(needsNewDate && r.payment === 'monthly') && (
          <label className="block mb-2">
            <span className="block text-sm font-bold mb-1">What it cost in £</span>
            <input className="input w-full tabular" type="number" inputMode="decimal" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />
            <span className="block text-sm text-muted mt-1">Optional. Counts in Spending.</span>
          </label>
        )}
        <div className="modal-action">
          <button type="button" className="btn btn-text" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">Save</button>
        </div>
      </form>
    </dialog>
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
