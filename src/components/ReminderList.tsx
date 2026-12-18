import { openForm } from './FormSheet'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, now } from '../db'
import { blankReminder, loadDue, longDate } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { Icon } from './Icon'
import { LinkRow } from './ui'
import { tr } from '../i18n'

const rowCls = 'flex items-center gap-3 min-h-14 px-4 font-bold'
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
      <h2 id={`rem-${vehicleId}`} className="section-label mb-2 flex items-center gap-2"><Icon name="bell" size={18} />{tr('Reminders')}{due.length ? tr(' · {n} due soon', { n: due.length }) : ''}</h2>
      {v?.laidUp && (
        <div className="card bg-base-200 p-4 mb-3">
          <p className="flex items-center gap-2 font-bold"><Icon name="pause" />{tr('Laid up since')}{' '}{longDate(v.laidUp.since)}{v.laidUp.sorn ? tr(" (SORN)") : ''}</p>
          <p className="text-muted mb-3">{v.laidUp.sorn ? tr("All reminders are paused.") : tr("Service reminders are paused. MOT, tax and insurance still remind you.")}</p>
          <button className="btn btn-tonal min-h-12 self-start" onClick={backOnRoad}>{tr('Back on the road')}</button>
        </div>
      )}
      {list.length === 0 && <p className="mb-3 text-muted">{tr('Add the MOT, tax and insurance dates, then pick service reminders.')}</p>}
      {due.length > 0 && <ul>{due.map((x) => <ReminderCard key={x.r.id} {...x} />)}</ul>}
      {rest.length > 0 && (
        <div className="card bg-base-200 px-4 mb-3">
          <ul>{rest.slice(0, MAX_ROWS).map((x) => <ReminderRow key={x.r.id} {...x} />)}</ul>
        </div>
      )}
      {list.length > due.length + MAX_ROWS && <div className="card bg-base-200 mb-3"><LinkRow to={`/reminders?vehicle=${vehicleId}`}>{tr('All reminders for this vehicle')}</LinkRow></div>}
      {/* AN16: add actions are rows in one card (icon, label, chevron), never mixed-width buttons. */}
      <ul className="card bg-base-200 divide-y divide-neutral">
        <li><button type="button" onClick={() => openForm({ kind: 'reminder', q: { vehicle: vehicleId, kind: 'mot' } })} className={`${rowCls} w-full text-left`}><Icon name="event" /><span className="flex-1">{tr('Add MOT, tax or insurance')}</span><Icon name="chevron" /></button></li>
        <li><Link to={`/garage/${vehicleId}/reminders/suggest`} className={rowCls}><Icon name="add" /><span className="flex-1">{tr('Add service reminders')}</span><Icon name="chevron" /></Link></li>
        {!list.some((x) => x.r.kind === 'mileage') && (
          <li><button className={`${rowCls} w-full text-left`} onClick={async () => { await db.reminders.add(blankReminder('mileage', vehicleId)); void syncNotifications() }}>
            <Icon name="speed" /><span className="flex-1">{tr('Mileage check every 2 weeks')}</span><Icon name="add" />
          </button></li>
        )}
      </ul>
    </section>
  )
}
