import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, now } from '../db'
import { blankReminder, loadDue, longDate } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { Icon } from './Icon'
import { LinkRow } from './ui'
import { ReminderCard, ReminderRow, splitDue } from './ReminderRow'

const MAX_ROWS = 6

/** A vehicle's reminders, flat (no fold) so it can sit inside the vehicle page's Reminders tab. */
export function ReminderList({ vehicleId }: { vehicleId: string }) {
  const data = useLiveQuery(async () => { const v = await db.vehicles.get(vehicleId); await db.mileage.count(); return { v, list: await loadDue(vehicleId) } }, [vehicleId])
  if (!data) return null
  const { v, list } = data
  async function backOnRoad() {
    await db.vehicles.update(vehicleId, { laidUp: undefined, updatedAt: now() })
    void syncNotifications()
  }
  const { due, coming, later, noDate, off } = splitDue(list)
  const rest = [...noDate, ...coming, ...later, ...off]
  return (
    <section aria-labelledby={`rem-${vehicleId}`} className="mx-4 mb-4">
      <h2 id={`rem-${vehicleId}`} className="section-label mb-2 flex items-center gap-2"><Icon name="bell" size={18} />Reminders{due.length ? ` · ${due.length} due soon` : ''}</h2>
      {v?.laidUp && (
        <div className="card bg-base-200 p-4 mb-3">
          <p className="flex items-center gap-2 font-bold"><Icon name="pause" />Laid up since {longDate(v.laidUp.since)}{v.laidUp.sorn ? ' (SORN)' : ''}</p>
          <p className="text-muted mb-3">{v.laidUp.sorn ? 'All reminders are paused.' : 'Service reminders are paused. MOT, tax and insurance still remind you.'}</p>
          <button className="btn btn-tonal min-h-12 self-start" onClick={backOnRoad}>Back on the road</button>
        </div>
      )}
      {list.length === 0 && <p className="mb-3 text-muted">Add the MOT, tax and insurance dates, then pick service reminders.</p>}
      {due.length > 0 && <ul>{due.map((x) => <ReminderCard key={x.r.id} {...x} />)}</ul>}
      {rest.length > 0 && (
        <div className="card bg-base-200 px-4 mb-3">
          <ul>{rest.slice(0, MAX_ROWS).map((x) => <ReminderRow key={x.r.id} {...x} />)}</ul>
        </div>
      )}
      {list.length > due.length + MAX_ROWS && <div className="card bg-base-200 mb-3"><LinkRow to={`/reminders?vehicle=${vehicleId}`}>All reminders for this vehicle</LinkRow></div>}
      {!list.some((x) => x.r.kind === 'mileage') && (
        <button className="btn btn-text px-0 min-h-12 mb-1" onClick={async () => { await db.reminders.add(blankReminder('mileage', vehicleId)); void syncNotifications() }}>
          <Icon name="speed" />Remind me to update the mileage every 2 weeks
        </button>
      )}
      <div className="flex gap-2 flex-wrap">
        <Link to={`/reminders/new?vehicle=${vehicleId}&kind=mot`} className="btn btn-tonal min-h-12"><Icon name="event" />MOT, tax or insurance</Link>
        <Link to={`/garage/${vehicleId}/reminders/suggest`} className="btn btn-tonal min-h-12"><Icon name="add" />Service reminders</Link>
      </div>
    </section>
  )
}
