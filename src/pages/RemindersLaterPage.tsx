import { Link } from 'react-router'
import { longDate } from '../lib/reminders'
import { useReminderView } from '../lib/remindersView'
import { TopBar, FilterChips, EmptyState } from '../components/ui'
import { ReminderRow, recentlyDone, splitDue } from '../components/ReminderRow'
import { tr } from '../i18n'

/** Later and done: the rest of Coming up, Later, Turned off, Recently done. Flat sections, no folds. */
export function RemindersLaterPage() {
  const { list, current, setFilter, chips, showChips, showVehicle } = useReminderView()
  const { coming, later, off } = splitDue(list)
  const done = recentlyDone(list)
  const sections = [
    { id: 'more', title: tr('Also coming up'), items: coming.slice(6) },
    { id: 'later', title: tr('Later'), items: later },
    { id: 'off', title: tr('Turned off (open one to turn it back on)'), items: off },
  ].filter((s) => s.items.length)

  return (
    <>
      <TopBar title={tr('Later and done')} back={`/reminders${current !== 'all' ? `?vehicle=${current}` : ''}`} search={false} />
      {showChips && <FilterChips label={tr('Vehicle')} value={current} onChange={setFilter} options={chips} />}
      {!sections.length && !done.length && <EmptyState title={tr('Nothing here')} text={tr('Reminders further away, turned off or done in the last 3 months show here.')} />}
      {sections.map((s) => (
        <section key={s.id} aria-labelledby={`${s.id}-h`} className="card bg-base-200 mx-4 mb-3 px-4 pt-3">
          <h2 id={`${s.id}-h`} className="section-label">{s.title} ({s.items.length})</h2>
          <ul>{s.items.map((x) => <ReminderRow key={x.r.id} {...x} showVehicle={showVehicle} />)}</ul>
        </section>
      ))}
      {done.length > 0 && (
        <section aria-labelledby="done-h" className="card bg-base-200 mx-4 mb-3 px-4 pt-3">
          <h2 id="done-h" className="section-label">{tr('Done in the last 3 months (')}{done.length})</h2>
          <ul>
            {done.map((x) => (
              <li key={`${x.r.id}-${x.at}`} className="border-b border-neutral last:border-b-0">
                <Link to={`/reminders/${x.r.id}`} className="flex items-center gap-3 min-h-14 py-2 text-muted">
                  <span className="flex-1">{showVehicle && x.v ? `${x.v.nickname}: ` : ''}{x.r.title}</span>
                  <span className="tabular">{longDate(x.at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
