import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { loadDue } from '../lib/reminders'
import { Icon } from './Icon'
import { tr } from '../i18n'

/**
 * Small "due" badge for a vehicle card or page. Shows nothing when nothing is due.
 * onPhoto: white text for use over the card photo (inside the card's link, so it's plain text, not a link).
 */
export function RemindersDue({ vehicleId, onPhoto }: { vehicleId: string; onPhoto?: boolean }) {
  // Re-run when reminders or the vehicle's mileage change.
  const list = useLiveQuery(async () => { await db.vehicles.get(vehicleId); return loadDue(vehicleId) }, [vehicleId])
  const urgent = list?.filter((x) => x.due.state === 'overdue' || x.due.state === 'soon') ?? []
  if (!urgent.length) return null
  const overdue = urgent.some((x) => x.due.state === 'overdue')
  const first = urgent[0].r.title
  const text = urgent.length === 1 ? tr(overdue ? 'Overdue: {x}' : 'Due soon: {x}', { x: first }) : tr(overdue ? '{n} reminders need doing' : '{n} reminders due soon', { n: urgent.length })
  const label = <><span className="w-2.5 h-2.5 rounded-[3px] bg-primary shrink-0" aria-hidden="true" />{text}</>
  if (onPhoto) return <span className="inline-flex items-center gap-2 font-bold mb-2">{label}</span>
  return <Link to={`/reminders?vehicle=${vehicleId}`} className="inline-flex items-center gap-2 font-bold min-h-12">{label}</Link>
}

/** Garage banner: everything due soon across all vehicles. Shows nothing when nothing is due. */
export function RemindersBanner() {
  const list = useLiveQuery(async () => { await db.vehicles.count(); return loadDue() }, [])
  const urgent = list?.filter((x) => x.due.state === 'overdue' || x.due.state === 'soon') ?? []
  if (!urgent.length) return null
  const overdue = urgent.filter((x) => x.due.state === 'overdue').length
  return (
    <Link to="/reminders" className="flex items-center gap-3 rounded-[20px] bg-base-200 min-h-14 px-4 mx-4 mb-3">
      <span className="w-2.5 h-2.5 rounded-[3px] bg-primary shrink-0" aria-hidden="true" />
      <span>{overdue ? tr('{n} overdue', { n: overdue }) : ''}{overdue && urgent.length > overdue ? ', ' : ''}{urgent.length > overdue ? tr('{n} due soon', { n: urgent.length - overdue }) : ''}. <b>{tr('See reminders')}</b></span>
    </Link>
  )
}

/**
 * Top card for the Garage: the single most urgent reminder across all vehicles.
 * Shows overdue or due-soon first; otherwise the next one coming up. Nothing if there are no reminders.
 */
export function TopReminder() {
  const list = useLiveQuery(async () => { await db.vehicles.count(); return loadDue() }, [])
  // Mark (QA 22): only things due within about 2 months, so the card stays meaningful.
  const top = list?.find((x) => x.due.state === 'overdue' || x.due.state === 'soon' || (x.due.state === 'ok' && x.due.daysLeft != null && x.due.daysLeft <= 60))
  if (!top) return null
  const { r, v, due } = top
  const urgent = due.state === 'overdue' || due.state === 'soon'
  return (
    <Link to="/reminders" className="block rounded-[20px] bg-base-200 mx-4 mb-3 p-4">
      <span className="flex items-center gap-3">
        <span className="flex-1">
          <span className="section-label inline-flex items-center gap-2">
            {urgent && <span className="w-2.5 h-2.5 rounded-[3px] bg-primary" aria-hidden="true" />}
            {due.state === 'overdue' ? tr("Overdue") : urgent ? tr("Most urgent") : tr("Next up")}
          </span>
          <span className="block text-lg font-bold">{v ? `${v.nickname}: ` : ''}{r.title}</span>
          <span className="block text-muted">{due.text}</span>
        </span>
        <Icon name="chevron" />
      </span>
    </Link>
  )
}
