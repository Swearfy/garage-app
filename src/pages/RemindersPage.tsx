import { openForm } from '../components/FormSheet'
import { useNavigate } from 'react-router'
import { notificationsAvailable } from '../lib/remindersNotify'
import { useReminderView } from '../lib/remindersView'
import { TopBar, EmptyState, FilterChips, LinkRow } from '../components/ui'
import { ReminderCard, ReminderRow, recentlyDone, splitDue } from '../components/ReminderRow'
import { Icon } from '../components/Icon'
import { tr } from '../i18n'

const MAX_ROWS = 6

/** Reminders tab (screen 4): vehicle chips, Due soon cards, Needs a starting point, Coming up, link to Later and done. */
export function RemindersPage() {
  const navigate = useNavigate()
  const { all, list, current, setFilter, chips, showChips, showVehicle } = useReminderView()
  const split = splitDue(list)
  const { due, noDate, off } = split
  // Tax, MOT and insurance always show their next date, however far away (renewed ones included).
  const renewal = (x: { r: { kind: string } }) => x.r.kind === 'tax' || x.r.kind === 'mot' || x.r.kind === 'insurance'
  const farRenewals = split.later.filter((x) => renewal(x) && x.due.state === 'ok')
  const coming = [...split.coming, ...farRenewals].sort((a, b) => (a.r.dueDate ?? '9').localeCompare(b.r.dueDate ?? '9'))
  const later = split.later.filter((x) => !farRenewals.includes(x))
  const laterCount = later.length + off.length + recentlyDone(list).length
  const q = current !== 'all' ? `?vehicle=${current}` : ''
  // A chip tap clears any ?vehicle= from a link, so the remembered choice wins from then on.
  const pick = (v: string) => { setFilter(v); navigate('/reminders', { replace: true }) }

  return (
    <>
      <TopBar title={tr('Reminders')} sub={all ? (due.length ? `${due.length} due soon` : tr("Nothing due soon")) : undefined} add={{ onClick: () => openForm({ kind: 'reminder', q: Object.fromEntries(new URLSearchParams(q)) }), label: tr('Add') }} />
      {all?.length === 0 && <EmptyState title={tr('No reminders yet')} text={tr('Open a vehicle to add its MOT, tax and insurance dates and pick service reminders.')} />}
      {showChips && <FilterChips label={tr('Vehicle')} value={current} onChange={pick} options={chips} />}

      {due.length > 0 && (
        <section aria-labelledby="due-h" className="mx-4 mb-2">
          <h2 id="due-h" className="section-label mb-2 flex items-center gap-2"><Icon name="bell" size={18} /><span className="flex-1">{tr('Due soon')}</span><span>{due.length}</span></h2>
          <ul>{due.map((x) => <ReminderCard key={x.r.id} {...x} showVehicle={showVehicle} />)}</ul>
        </section>
      )}

      {noDate.length > 0 && (
        <section aria-labelledby="start-h" className="card bg-base-200 mx-4 mb-3 px-4 pt-3">
          <h2 id="start-h" className="section-label flex items-center gap-2"><span className="flex-1">{tr('Needs a starting point')}</span><span>{noDate.length}</span></h2>
          <ul>{noDate.map((x) => <ReminderRow key={x.r.id} {...x} showVehicle={showVehicle} />)}</ul>
        </section>
      )}

      {coming.length > 0 && (
        <section aria-labelledby="coming-h" className="card bg-base-200 mx-4 mb-3 px-4 pt-3">
          <h2 id="coming-h" className="section-label flex items-center gap-2"><Icon name="event" size={18} /><span className="flex-1">{tr('Coming up')}</span><span>{coming.length}</span></h2>
          <ul>{coming.slice(0, MAX_ROWS).map((x) => <ReminderRow key={x.r.id} {...x} showVehicle={showVehicle} />)}</ul>
          {coming.length > MAX_ROWS && <p className="text-muted text-sm pb-2">{tr('Plus')}{' '}{coming.length - MAX_ROWS}{' '}{tr('more in Later and done.')}</p>}
        </section>
      )}

      {(laterCount > 0 || coming.length > MAX_ROWS) && (
        <div className="card bg-base-200 mx-4 mb-3"><LinkRow to={`/reminders/later${q}`}>{tr('Later and done (')}{laterCount + Math.max(0, coming.length - MAX_ROWS)})</LinkRow></div>
      )}

      {all && all.length > 0 && (
        <p className="mx-4 mb-4 text-sm text-muted">
          {notificationsAvailable() ? tr("Date reminders buzz your phone at 9 am, a set number of days before and on the day.") : tr("Phone alerts come with the Android app: 9 am, a set number of days before and on the day.")}{' '}{tr('Mileage reminders estimate a date from your usual driving. "Not confirmed" means a suggested interval.')}
        </p>
      )}
    </>
  )
}
