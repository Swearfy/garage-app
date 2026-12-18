import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp } from '../db'
import { TopBar, EmptyState } from '../components/ui'
import { Icon } from '../components/Icon'
import { VehicleRow } from '../components/VehicleRow'
import { NowCard } from '../components/NowCard'
import { IconTile } from '../components/IconTile'
import { boardSummary, GENERAL } from '../lib/board'
import { enterDemo } from '../lib/demoMode'
import { loadDue } from '../lib/reminders'
import { loadSpending, monthlyBills, sum, thisMonth } from '../lib/spending'
import { locale } from '../i18n'
import { tr } from '../i18n'

const kinds = [
  { name: 'Tools', color: '#8DBDF2', of: ['Tools'] },
  { name: 'Parts', color: '#E8A06A', of: ['Parts'] },
  { name: 'Running costs', color: '#B7A6F5', of: ['Bills', 'Garage work'] },
]

export function GaragePage() {
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).sortBy('nickname'), [])
  const dueCount = useLiveQuery(async () => (await loadDue()).filter((x) => x.due.state === 'overdue' || x.due.state === 'soon').length, [])
  const month = useLiveQuery(async () => {
    const d = await loadSpending(); const ym = thisMonth()
    const inMonth = d.spends.filter((s) => s.day.startsWith(ym))
    const parts = kinds.map((k) => ({ name: k.name, color: k.color, value: sum(inMonth.filter((s) => k.of.includes(s.kind))) + (k.name === 'Running costs' ? monthlyBills(d.bills, ym) : 0) }))
    return { total: parts.reduce((s, p) => s + p.value, 0), parts, budget: d.budget }
  }, [])

  const general = useLiveQuery(() => boardSummary(GENERAL), [])
  const n = vehicles?.length ?? 0
  const sub = vehicles ? tr('{n} vehicle', { n }) + (dueCount ? ` · ${tr('{n} thing due', { n: dueCount })}` : '') : undefined

  return (
    <>
      <TopBar title={tr('Garage')} sub={sub}
        action={<Link to="/settings" className="btn btn-ghost btn-circle" aria-label={tr('Settings')}><Icon name="settings" /></Link>} />
      <NowCard />


      <h2 className="section-label px-4 mt-4 mb-2">{tr('Vehicles')}</h2>
      {vehicles?.length === 0 && <>
        <EmptyState title={tr('No vehicles yet')} text={tr('Add a car, van or motorbike. Add a photo and the key figures you check most.')} />
        <div className="px-4 mb-3"><button className="btn btn-outline w-full" onClick={enterDemo}>{tr('Try the demo')}</button>
          <p className="text-sm text-muted mt-2 text-center">{tr('Made-up vehicles, jobs and kit in a separate space. Exit any time; your own data is never touched.')}</p></div>
      </>}
      <ul className="px-4 grid grid-cols-[minmax(0,1fr)] gap-3 mb-3">
        {vehicles?.map((v) => <li key={v.id}><VehicleRow v={v} /></li>)}
        <li>
          <Link to="/garage/general" className="flex items-center gap-3 p-4 rounded-[20px] bg-base-200">
            <IconTile name="toolbox" tint="grey" />
            <span className="flex-1 min-w-0">
              <span className="block text-[19px] font-bold">{tr('General')}</span>
              <span className="block text-muted">{general || tr("Ideas and jobs not tied to a vehicle")}</span>
            </span>
            <Icon name="chevron" />
          </Link>
        </li>
        {month && month.total > 0.004 && (
          <li>
            <Link to="/spending" className="flex items-center gap-3 p-4 rounded-[20px] bg-base-200">
              <span className="flex-1">{tr('Spent in')}{' '}{new Date().toLocaleDateString(locale(), { month: 'long' })}</span>
              <b className="tabular">{gbp(month.total)}</b>
              <Icon name="chevron" />
            </Link>
          </li>
        )}
        <li>
          <Link to="/garage/new" className="flex items-center justify-center gap-2 min-h-16 rounded-[20px] border-2 border-dashed border-neutral text-muted font-bold">
            <Icon name="add" />{tr('Add a vehicle')}
          </Link>
        </li>
      </ul>
    </>
  )
}
