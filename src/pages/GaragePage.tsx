import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp } from '../db'
import { TopBar, EmptyState } from '../components/ui'
import { Icon } from '../components/Icon'
import { VehicleRow } from '../components/VehicleRow'
import { NowCard } from '../components/NowCard'
import { IconTile } from '../components/IconTile'
import { boardSummary, GENERAL } from '../lib/board'
import { loadDemo } from '../lib/demo'
import { loadDue } from '../lib/reminders'
import { loadSpending, monthlyBills, sum, thisMonth } from '../lib/spending'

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
  const sub = vehicles ? `${n} ${n === 1 ? 'vehicle' : 'vehicles'}${dueCount ? ` · ${dueCount} ${dueCount === 1 ? 'thing' : 'things'} due` : ''}` : undefined

  return (
    <>
      <TopBar title="Garage" sub={sub}
        action={<Link to="/settings" className="btn btn-ghost btn-circle" aria-label="Settings"><Icon name="settings" /></Link>} />
      <NowCard />


      <h2 className="section-label px-4 mt-4 mb-2">Vehicles</h2>
      {vehicles?.length === 0 && <>
        <EmptyState title="No vehicles yet" text="Add a car, van or motorbike. Add a photo and the key figures you check most." />
        <div className="px-4 mb-3"><button className="btn btn-outline w-full" onClick={() => void loadDemo()}>Try with demo data</button>
          <p className="text-sm text-muted mt-2 text-center">Made-up vehicles, jobs and kit. Clear them any time in Settings.</p></div>
      </>}
      <ul className="px-4 grid grid-cols-[minmax(0,1fr)] gap-3 mb-3">
        {vehicles?.map((v) => <li key={v.id}><VehicleRow v={v} /></li>)}
        <li>
          <Link to="/garage/general" className="flex items-center gap-3 p-4 rounded-[20px] bg-base-200">
            <IconTile name="toolbox" tint="grey" />
            <span className="flex-1 min-w-0">
              <span className="block text-[19px] font-bold">General</span>
              <span className="block text-muted">{general || 'Ideas and jobs not tied to a vehicle'}</span>
            </span>
            <Icon name="chevron" />
          </Link>
        </li>
        {month && month.total > 0.004 && (
          <li>
            <Link to="/spending" className="flex items-center gap-3 p-4 rounded-[20px] bg-base-200">
              <span className="flex-1">Spent in {new Date().toLocaleDateString('en-GB', { month: 'long' })}</span>
              <b className="tabular">{gbp(month.total)}</b>
              <Icon name="chevron" />
            </Link>
          </li>
        )}
        <li>
          <Link to="/garage/new" className="flex items-center justify-center gap-2 min-h-16 rounded-[20px] border-2 border-dashed border-neutral text-muted font-bold">
            <Icon name="add" />Add a vehicle
          </Link>
        </li>
      </ul>
    </>
  )
}
