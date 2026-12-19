import { useState } from 'react'
import { Link } from 'react-router'
import { NewVehicleSheet } from '../components/VehicleSheets'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp } from '../db'
import { TopBar } from '../components/ui'
import { Icon } from '../components/Icon'
import { VehicleRow } from '../components/VehicleRow'
import { NowCard } from '../components/NowCard'
import { IconTile } from '../components/IconTile'
import { GENERAL, jobsFor, laneOf } from '../lib/board'
import { buyLines, shoppingTotal } from '../lib/stuff'
import type { IconName } from '../components/Icon'
import type { Tint } from '../components/IconTile'
import { enterDemo } from '../lib/demoMode'
import { hasPersonal } from '../lib/personal'
import { loadDue } from '../lib/reminders'
import { loadSpending, monthlyBills, sum, thisMonth } from '../lib/spending'
import { locale } from '../i18n'
import { tr } from '../i18n'
import { loadOwnerFilter, ownersOf, saveOwnerFilter } from '../lib/owners'

const kinds = [
  { name: 'Tools', color: '#8DBDF2', of: ['Tools'] },
  { name: 'Parts', color: '#E8A06A', of: ['Parts'] },
  { name: 'Running costs', color: '#B7A6F5', of: ['Bills', 'Garage work'] },
]

export function GaragePage() {
  const [adding, setAdding] = useState(false)
  const [ownerFilter, setOwnerFilter] = useState<string | null>(loadOwnerFilter)
  const allVehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).sortBy('nickname'), [])
  const owners = ownersOf(allVehicles ?? [])
  // Fran: the filter row only exists once someone else owns a vehicle. A stale choice (owner gone) shows everything.
  const filter = owners.length && ownerFilter !== null && (ownerFilter === '' || owners.includes(ownerFilter)) ? ownerFilter : null
  const vehicles = allVehicles && (filter === null ? allVehicles : allVehicles.filter((v) => (v.owner ?? '') === filter))
  const pick = (f: string | null) => { setOwnerFilter(f); saveOwnerFilter(f) }
  const dueCount = useLiveQuery(async () => (await loadDue()).filter((x) => x.due.state === 'overdue' || x.due.state === 'soon').length, [])
  const month = useLiveQuery(async () => {
    const d = await loadSpending(); const ym = thisMonth()
    const inMonth = d.spends.filter((s) => s.day.startsWith(ym))
    const parts = kinds.map((k) => ({ name: k.name, color: k.color, value: sum(inMonth.filter((s) => k.of.includes(s.kind))) + (k.name === 'Running costs' ? monthlyBills(d.bills, ym) : 0) }))
    return { total: parts.reduce((s, p) => s + p.value, 0), parts, budget: d.budget }
  }, [])

  const general = useLiveQuery(async () => (await jobsFor(GENERAL)).filter((j) => laneOf(j.status) !== 'done').length, [])
  const shop = useLiveQuery(async () => {
    const lines = buyLines(await db.tools.toArray(), await db.jobs.toArray(), await db.vehicles.toArray()).filter((l) => !l.maybe)
    return { n: lines.length, total: shoppingTotal(lines) }
  }, [])
  const n = allVehicles?.length ?? 0
  const sub = allVehicles?.length ? tr('{n} vehicle', { n }) + (dueCount ? ` · ${tr('{n} thing due', { n: dueCount })}` : '') : undefined

  return (
    <>
      <TopBar title={tr('Garage')} sub={sub} search
        action={<Link to="/settings" className="btn btn-ghost btn-icon" aria-label={tr('Settings')}><Icon name="settings" /></Link>} />
      {/* Mark (Anya S7): first run leads with one clear action; no empty status cards. */}
      {vehicles?.length === 0 ? (
        <section aria-labelledby="welcome-h" className="mx-4 mb-3 p-4 rounded-lg bg-base-200">
          <h2 id="welcome-h" className="text-xl font-bold mb-1">{tr('Welcome to your garage')}</h2>
          <p className="mb-4">{tr('Add a car, van or motorbike. Add a photo and the key figures you check most.')}</p>
          <button type="button" className="btn btn-primary w-full min-h-12" onClick={() => setAdding(true)}>{tr('Add your first vehicle')}</button>
          <button type="button" className="btn btn-text px-0 min-h-11 mt-3" onClick={enterDemo}>{tr('Try the demo')}</button>
          <p className="text-sm text-muted">{tr('Made-up vehicles, jobs and kit in a separate space. Exit any time; your own data is never touched.')}</p>
          {hasPersonal && <Link to="/import" className="btn btn-text px-0 min-h-11 mt-2">{tr('Bring in my notes')}</Link>}
        </section>
      ) : <NowCard />}

      {/* Final look (D): small stat tiles, 2 across. */}
      <ul className="px-4 grid grid-cols-2 gap-3 mb-3" aria-label={tr('Summary')}>
        <StatTile to="/reminders" icon="bell" tint="amber" label={tr('Reminders')} value={dueCount ? tr('{n} due', { n: dueCount }) : tr('All clear')} />
        <StatTile to="/stuff" icon="cart" tint="blue" label={tr('Shopping')} value={shop?.n ? tr('{n} things', { n: shop.n }) : tr('Nothing')} sub={shop && shop.total > 0.004 ? gbp(shop.total) : undefined} />
        <StatTile to="/garage/general" icon="toolbox" tint="grey" label={tr('General')} value={general ? tr('{n} open', { n: general }) : tr('Nothing')} />
        <StatTile to="/spending" icon="receipt" tint="green" label={new Date().toLocaleDateString(locale(), { month: 'long' })} value={gbp(month?.total ?? 0)} />
      </ul>

      {!!allVehicles?.length && <h2 className="section-label px-4 mt-4 mb-2">{tr('Vehicles')}</h2>}
      {owners.length > 0 && (
        <div role="group" aria-label={tr('Show vehicles of')} className="px-4 mb-3 flex flex-wrap gap-2">
          {([[null, tr('All')], ['', tr('Mine')], ...owners.map((o) => [o, tr('{name}\'s', { name: o })] as const)] as const).map(([val, label]) => (
            <button key={String(val)} type="button" aria-pressed={filter === val} onClick={() => pick(val)}
              className={`min-h-11 px-4 rounded-xl font-bold ${filter === val ? 'bg-base-300 text-base-content' : 'bg-base-200 text-muted'}`}>{label}</button>
          ))}
        </div>
      )}
      {!!vehicles?.length && (
        <ul className="px-4 grid grid-cols-2 gap-3 mb-3">
          {vehicles.map((v) => <li key={v.id}><VehicleRow v={v} /></li>)}
          <li>
            <button type="button" onClick={() => setAdding(true)} className="w-full h-full min-h-[180px] flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-neutral text-muted font-bold">
              <Icon name="add" />{tr('Add a vehicle')}
            </button>
          </li>
        </ul>
      )}
      <NewVehicleSheet open={adding} onClose={() => setAdding(false)} />
    </>
  )
}

function StatTile({ to, icon, tint, label, value, sub }: { to: string; icon: IconName; tint: Tint; label: string; value: string; sub?: string }) {
  return (
    <li className="min-w-0">
      <Link to={to} className="flex items-center gap-3 h-full min-h-16 p-3 rounded-lg bg-base-200">
        <IconTile name={icon} tint={tint} size={36} />
        <span className="min-w-0">
          <span className="block text-sm text-muted truncate">{label}</span>
          <span className="block font-display text-lg leading-tight text-strong truncate tabular">{value}</span>
          {sub && <span className="block text-sm text-muted tabular">{sub}</span>}
        </span>
      </Link>
    </li>
  )
}
