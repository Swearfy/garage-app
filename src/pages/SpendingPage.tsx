import { openForm, OpenLink } from '../components/FormSheet'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, today } from '../db'
import { IconTile } from '../components/IconTile'
import { TopBar, Segmented, Field, FilterChips, SplitBar, FoldSection } from '../components/ui'
import { Icon } from '../components/Icon'
import { billCountsIn, loadSpending, monthlyBills, sane, setBudget, spendKinds, sum, type Spend } from '../lib/spending'
import { locale } from '../i18n'
import { moneyIn } from '../lib/currency'
import { ownersOf } from '../lib/owners'
import { tr } from '../i18n'

type Period = 'month' | 'year' | 'all'
type SplitBy = 'type' | 'vehicle' | 'project'
/** Colours from Anya's spec; the 4th and beyond are for vehicles and projects. Every colour sits next to a label. */
const palette = ['#8DBDF2', '#E8A06A', '#B7A6F5', '#E6B85C', '#94D790', '#F2A7C3', '#9FD8D1']
const kindColor: Record<string, string> = { Tools: palette[0], Parts: palette[1], Bills: palette[2], 'Garage work': palette[3] }
const remember = <T extends string>(k: string, d: T): T => (localStorage.getItem(`garage.spending.${k}`) as T) || d
const monthName = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
const shortMonth = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString(locale(), { month: 'short' })
function shiftMonth(ym: string, n: number) {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function SpendingPage() {
  const data = useLiveQuery(() => loadSpending(), [])
  const vehicles = useLiveQuery(() => db.vehicles.toArray(), [])
  const projects = useLiveQuery(() => db.projects.toArray(), [])
  const allJobs = useLiveQuery(() => db.jobs.toArray(), [])
  const [period, setPeriodRaw] = useState<Period>(() => remember('period', 'month'))
  const setPeriod = (p: Period) => { localStorage.setItem('garage.spending.period', p); setPeriodRaw(p) }
  const [splitBy, setSplitRaw] = useState<SplitBy>(() => remember('split', 'type'))
  const setSplit = (s: SplitBy) => { localStorage.setItem('garage.spending.split', s); setSplitRaw(s) }
  const [ym, setYm] = useState(today().slice(0, 7))
  const [editBudget, setEditBudget] = useState<string | null>(null)
  // Whose spending: null = everyone, '' = mine, else an owner's name. Remembered on this phone.
  const [ownerSel, setOwnerSel] = useState<string | null>(() => { const s = localStorage.getItem('garage.spending.owner'); return s === null || s === '\u0000' ? null : s })
  const pickOwner = (o: string | null) => { localStorage.setItem('garage.spending.owner', o === null ? '\u0000' : o); setOwnerSel(o) }

  if (!data) return <TopBar title={tr('Spending')} back="/" />
  const { toBuy, noPrice, budget, unconverted } = data
  const owners = ownersOf(vehicles ?? [])
  // A stale choice (that owner has no vehicles any more) shows everyone.
  const who = owners.length && ownerSel !== null && (ownerSel === '' || owners.includes(ownerSel)) ? ownerSel : null
  // Spending with no vehicle (tools, shop stock) counts as mine.
  const ownerOf = (vid?: string) => (vid ? vehicles?.find((v) => v.id === vid)?.owner ?? '' : '')
  const spends = who === null ? data.spends : data.spends.filter((s) => ownerOf(s.vehicleId) === who)
  const bills = who === null ? data.bills : data.bills.filter((b) => ownerOf(b.vehicleId) === who)
  const key = period === 'month' ? ym : period === 'year' ? ym.slice(0, 4) : ''
  const inPeriod = spends.filter((s) => s.day.startsWith(key)).sort((a, b) => b.day.localeCompare(a.day))
  // A mistyped date (year 0020, or a blank) must not stretch All time over centuries of months, each with its monthly bills.
  const firstMonth = [...spends.map((s) => s.day.slice(0, 7)), ...bills.map((b) => b.from)].filter(sane).sort()[0] ?? today().slice(0, 7)
  const allMonths: string[] = []
  for (let m = firstMonth; m <= today().slice(0, 7); m = shiftMonth(m, 1)) allMonths.push(m)
  const periodMonths = period === 'month' ? [ym] : period === 'year' ? Array.from({ length: 12 }, (_, i) => `${key}-${String(i + 1).padStart(2, '0')}`) : allMonths
  const billsInPeriod = periodMonths.reduce((s, m) => s + monthlyBills(bills, m), 0)
  const total = sum(inPeriod) + billsInPeriod
  const periodBudget = budget != null && period !== 'all' && who === null ? budget * (period === 'month' ? 1 : 12) : undefined
  const vName = (id?: string) => vehicles?.find((v) => v.id === id)?.nickname ?? 'Not for a vehicle'

  // Breakdown by type, and by vehicle (tools count as "Not for a vehicle").
  const byKind = spendKinds.map((k) => ({ k, v: sum(inPeriod.filter((s) => s.kind === k)) + (k === 'Bills' ? billsInPeriod : 0) })).filter((x) => x.v > 0)
  const byVehicle = new Map<string, number>()
  const add = (id: string | undefined, n: number) => byVehicle.set(id ?? '', (byVehicle.get(id ?? '') ?? 0) + n)
  inPeriod.forEach((s) => add(s.vehicleId, s.amount))
  bills.forEach((b) => add(b.vehicleId, b.amount * periodMonths.filter((m) => billCountsIn(b, m)).length))
  const vehicleRows = [...byVehicle].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  // By project: only spending on jobs that belong to a project.
  const byProject = new Map<string, number>()
  inPeriod.filter((s) => s.projectId).forEach((s) => byProject.set(s.projectId!, (byProject.get(s.projectId!) ?? 0) + s.amount))
  const projectRows = [...byProject].sort((a, b) => b[1] - a[1])
  const pName = (id: string) => allJobs?.find((j) => j.id === id)?.title ?? projects?.find((p) => p.id === id)?.title ?? 'Job'

  // Trend: last 6 months (month view) or the 12 months of the year (year view).
  const months = period === 'month' ? [5, 4, 3, 2, 1, 0].map((n) => shiftMonth(ym, -n)) : period === 'year' ? periodMonths : allMonths.slice(-12)
  const trend = months.map((m) => ({ m, v: sum(spends.filter((s) => s.day.startsWith(m))) + monthlyBills(bills, m) }))
  const maxTrend = Math.max(1, ...trend.map((t) => t.v), budget ?? 0)

  const priced = toBuy.filter((t) => t.price != null)
  const left = periodBudget != null ? periodBudget - total : undefined

  return (
    <>
      <TopBar title={tr('Spending')} back="/" add={{ onClick: () => openForm({ kind: 'cost' }), label: tr('Add a cost') }} />
      <Segmented label={tr('Show')} value={period} onChange={setPeriod} options={[{ value: 'month', label: tr('Month') }, { value: 'year', label: tr('Year') }, { value: 'all', label: tr('All time') }]} />
      {owners.length > 0 && (
        <div role="group" aria-label={tr('Show spending of')} className="px-4 mb-3 flex flex-wrap gap-2">
          {([[null, tr('All')], ['', tr('Mine')], ...owners.map((o) => [o, tr("{name}'s", { name: o })] as const)] as const).map(([val, label]) => (
            <button key={String(val)} type="button" aria-pressed={who === val} onClick={() => pickOwner(val)}
              className={`min-h-11 px-4 rounded-xl font-bold ${who === val ? 'bg-base-300 text-base-content' : 'bg-base-200 text-muted'}`}>{label}</button>
          ))}
        </div>
      )}
      {period !== 'all' && (
        <div className="flex items-center justify-between px-2 mb-2">
          <button type="button" className="btn btn-ghost min-h-12" onClick={() => setYm(shiftMonth(ym, period === 'month' ? -1 : -12))} aria-label={period === 'month' ? tr("Previous month") : tr("Previous year")}><Icon name="arrowBack" /></button>
          <h2 className="text-lg font-bold">{period === 'month' ? monthName(ym) : key}</h2>
          <button type="button" className="btn btn-ghost min-h-12" onClick={() => setYm(shiftMonth(ym, period === 'month' ? 1 : 12))} aria-label={period === 'month' ? tr("Next month") : tr("Next year")}><Icon name="chevron" /></button>
        </div>
      )}
      <section className="card bg-base-200 mx-4 mb-4" aria-label={tr('Total')}>
        <div className="card-body p-4 gap-2">
          <p className="text-muted">{tr('Spent')}{' '}{period === 'month' ? (ym === today().slice(0, 7) ? 'this month' : `in ${monthName(ym)}`) : period === 'year' ? (key === today().slice(0, 4) ? 'this year' : `in ${key}`) : 'since you started'}</p>
          <p className="text-5xl font-bold tabular">{gbp(total)}</p>
          {periodBudget != null ? (
            <>
              <div className="h-3 rounded-[3px] bg-base-300" aria-hidden="true"><div className="h-3 rounded-[3px] bg-primary" style={{ width: `${Math.min(100, Math.round((total / Math.max(periodBudget, 1)) * 100))}%` }} /></div>
              <p>{tr('Budget')}{' '}{gbp(periodBudget)} · {left! >= 0 ? <>{gbp(left!)} left</> : <>{gbp(-left!)} over</>}</p>
            </>
          ) : <p className="text-sm text-muted">{budget != null ? who !== null ? tr('The budget is for everyone, so it is hidden here. Pick All to compare.') : `Monthly budget ${gbp(budget)}. Pick Month or Year to compare.` : tr("No budget set yet.")}</p>}
          {editBudget == null ? (
            <button type="button" className="btn btn-tonal self-start" onClick={() => setEditBudget(budget?.toString() ?? '')}>{budget != null ? tr("Change monthly budget") : tr("Set a monthly budget")}</button>
          ) : (
            <form className="flex items-end gap-2" onSubmit={async (e) => { e.preventDefault(); await setBudget(editBudget ? Number(editBudget) : undefined); setEditBudget(null) }}>
              <div className="flex-1"><Field label={tr('Monthly budget in £')} hint={tr('Leave empty to remove it.')}><input className="input w-full" type="number" min="0" step="1" inputMode="decimal" value={editBudget} onChange={(e) => setEditBudget(e.target.value)} autoFocus /></Field></div>
              <button className="btn btn-primary mb-5">{tr('Save budget')}</button>
            </form>
          )}
          {unconverted > 0 && <p className="text-sm">{tr('{n} costs are in another currency with no rate, so they are counted as they are. Add a rate in Settings.', { n: unconverted })}</p>}
          {noPrice > 0 && <p className="text-sm">{noPrice} bought {noPrice === 1 ? 'item has' : 'items have'}{' '}{tr('no price, so')}{' '}{noPrice === 1 ? tr("it isn't") : tr("they aren't")} counted.</p>}
        </div>
      </section>

      {(() => {
        const rows = splitBy === 'type' ? byKind.map((x) => ({ name: x.k === 'Bills' ? 'Running costs' : x.k, value: x.v, color: kindColor[x.k] }))
          : splitBy === 'vehicle' ? vehicleRows.map(([id, n], i) => ({ name: id ? vName(id) : 'Not for a vehicle', value: n, color: palette[i % palette.length] }))
          : [...projectRows.map(([id, n], i) => ({ name: pName(id), value: n, color: palette[i % palette.length] })),
             ...(total - sum(projectRows.map(([, n]) => ({ amount: n }))) > 0.004 ? [{ name: 'Other spending', value: total - sum(projectRows.map(([, n]) => ({ amount: n }))), color: '#5A6068' }] : [])]
        const tot = rows.reduce((s, r) => s + r.value, 0)
        return (
          <section className="mx-4 mb-4" aria-label={tr('Breakdown')}>
            <h2 className="section-label mb-2">{tr('Split by')}</h2>
            <div className="-mx-4"><FilterChips label={tr('Split by')} value={splitBy} onChange={setSplit} options={[{ value: 'type', label: tr('Type') }, { value: 'vehicle', label: tr('Vehicle') }, { value: 'project', label: tr('Job') }]} /></div>
            {tot > 0 ? (
              <>
                <SplitBar label={`Spending by ${splitBy}`} parts={rows} />
                <ul>
                  {rows.map((r) => (
                    <li key={r.name} className="flex items-center gap-3 min-h-12">
                      <span className="w-3 h-3 rounded-[3px] shrink-0" style={{ background: r.color }} aria-hidden="true" />
                      <span className="flex-1">{r.name}</span>
                      <span className="text-muted tabular">{Math.round((r.value / tot) * 100)}%</span>
                      <b className="tabular w-24 text-right">{gbp(r.value)}</b>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="text-muted py-2">{tr('Nothing to split yet.')}</p>}
          </section>
        )
      })()}

      <section className="mx-4 mb-4" aria-label={period === 'month' ? tr("Last 6 months") : tr("Months")}>
        <h2 className="section-label mb-2">{period === 'month' ? tr("Last 6 months") : period === 'year' ? tr("Each month") : tr("Last 12 months")}</h2>
        <div className="flex items-end gap-1 h-32" role="list">
          {trend.map((t) => (
            <div key={t.m} role="listitem" className="flex-1 flex flex-col items-center justify-end h-full" aria-label={`${monthName(t.m)}: ${gbp(t.v)}`}>
              <div className={`w-full rounded-t ${t.m === ym && period === 'month' ? 'bg-primary' : 'bg-primary/50'}`} style={{ height: `${Math.round((t.v / maxTrend) * 100)}%`, minHeight: t.v > 0 ? 2 : 0 }} />
              <span className="text-xs mt-1" aria-hidden="true">{shortMonth(t.m)}</span>
            </div>
          ))}
        </div>
        {budget != null && <p className="text-sm mt-1">{tr('Monthly budget:')}{' '}{gbp(budget)}</p>}
      </section>

      {bills.length > 0 && (
        <FoldSection title={tr('Running costs')} summary={`${bills.length}`}>
          <ul className="divide-y divide-neutral">
            {bills.map((b) => (
              <li key={b.id} className="flex justify-between gap-3 py-2"><span>{b.vehicleId ? `${vName(b.vehicleId)}: ` : ''}{b.label}</span><span className="tabular">{gbp(b.amount)} {b.payment === 'monthly' ? 'a month' : 'one-off'}</span></li>
            ))}
          </ul>
          <p className="text-sm text-muted mt-2">{tr('Monthly costs count from the month you added them, up to this month. One-off costs aren\'t added to the totals.')}</p>
        </FoldSection>
      )}

      <FoldSection title={tr('Shopping list')} summary={<span className="tabular">{gbp(sum(priced.map((t) => ({ amount: t.price! }))))}{toBuy.length > priced.length ? ` · ${toBuy.length - priced.length} no price` : ''}</span>}>
        <p className="text-sm text-muted mb-2">{tr('The same list as Kit › Shopping (not Maybe someday). Prices are your usual or job prices.')}</p>
        <ul className="divide-y divide-neutral">
          {toBuy.map((t) => (
            <li key={t.id}><OpenLink to={t.link} className="flex justify-between gap-3 py-2 min-h-12 items-center"><span>{t.label}</span><span className="tabular">{t.price != null ? gbp(t.price) : tr("No price")}</span></OpenLink></li>
          ))}
        </ul>
      </FoldSection>

      <section className="mx-4 mb-4" aria-label={tr('What you spent')}>
        <h2 className="section-label mb-1">{tr('What you spent')}</h2>
        {inPeriod.length === 0 ? (
          <p className="py-2">{tr('Nothing yet for this')}{' '}{period === 'all' ? 'app' : period}{tr('. Spending comes from tools you mark as bought, parts you tick as bought on a job, garage work on a job, and costs you add with "Add a cost".')}</p>
        ) : [...new Set(inPeriod.map((s) => s.day))].map((day) => (
          <div key={day} className="mb-2">
            <h3 className="text-sm text-muted pt-2">{new Date(day).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            <ul className="divide-y divide-neutral">
              {inPeriod.filter((s) => s.day === day).map((s: Spend) => (
                <li key={`${s.kind}-${s.id}`}><OpenLink to={s.link} className="flex items-center gap-3 py-2 min-h-14">
                  <IconTile name={s.kind === 'Tools' ? 'handyman' : s.kind === 'Parts' ? 'drop' : s.kind === 'Bills' ? 'receipt' : 'storefront'} tint={s.kind === 'Tools' ? 'blue' : s.kind === 'Parts' ? 'orange' : s.kind === 'Bills' ? 'violet' : 'amber'} />
                  <span className="flex-1"><span className="block">{s.label}</span><span className="block text-sm text-muted">{s.kind}{s.vehicleId ? ` · ${vName(s.vehicleId)}` : ''}</span></span>
                  <span className="text-right"><b className="tabular block">{gbp(s.amount)}</b>{s.orig && <span className="block text-sm text-muted tabular">{moneyIn(s.orig.amount, s.orig.cur)}</span>}</span>
                </OpenLink></li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </>
  )
}
