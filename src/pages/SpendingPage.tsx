import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, today, type Budget, type Budgets, type Vehicle } from '../db'
import { Bar, budgetTone } from '../components/Bar'
import { Tile, Tiles } from '../components/Facts'
import { openByLink, openForm } from '../components/FormSheet'
import { Icon, type IconName } from '../components/Icon'
import { PickerList, Sheet, showToast } from '../components/inplace'
import { Segments } from '../components/ListBar'
import { ToggleButton } from '../components/MenuButton'
import { AddButton, NoteBody, NoteHeading, NoteRow, PageHead, SaveButton } from '../components/note'
import { Tap } from '../components/Tap'
import { useRemembered } from '../components/ui'
import { convert, moneyIn, vehicleCurrency, type Rates } from '../lib/currency'
import { ownersOf } from '../lib/owners'
import { billCountsIn, getBudgets, loadSpending, onePurchase, sane, saveBudgets, spendFroms, spendKindName, type Bill, type Spend, type SpendFrom, type SpendKind } from '../lib/spending'
import { finished, lineCost, needsOf, purchasesText, stockPlan } from '../lib/stuff'
import { typedMoney } from '../lib/typedMoney'
import { CURRENCIES, currency, dayMonth, fmtDate, moneyOf, tr, type Currency } from '../i18n'

/**
 * Spending (PAGE-RULES 8): what was spent in a year or a month (S1, S2), for one vehicle (?vehicle=, S5) or one project (?project=, S6).
 * A line opens its purchases in place, one line at a time. Budgets are set in a sheet (S4).
 */
const SHOW = 10
type Split = 'vehicle' | 'project' | 'type'
type Period = 'year' | 'month'
type Data = Awaited<ReturnType<typeof load>>
const load = async () => ({ ...(await loadSpending()), vehicles: await db.vehicles.toArray(), jobs: await db.jobs.toArray(), tools: await db.tools.toArray(), costs: await db.spends.toArray() })
/** The month you were looking at and the line that was open, for as long as the app is open: opening a purchase and coming back keeps them. */
const kept = new Map<string, { ym: string; open: string | null }>()

export function SpendingPage() {
  const [params] = useSearchParams(), data = useLiveQuery(load, [])
  const vehicle = params.get('vehicle'), project = params.get('project')
  if (!data) return null
  if (project) return <OneProject id={project} data={data} />
  return <Overview key={vehicle ?? ''} data={data} vehicle={vehicle ? data.vehicles.find((v) => v.id === vehicle) : undefined} gone={!!vehicle && !data.vehicles.some((v) => v.id === vehicle)} />
}

function shiftMonth(ym: string, n: number) {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const monthsOf = (year: string) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
const monthName = (ym: string) => fmtDate(`${ym}-01`, { month: 'long', ...(ym.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) })
/** "37%", never "0%" for something that did cost money. */
const share = (n: number, of: number) => { const p = Math.round((n / of) * 100); return p < 1 ? tr('under 1%') : `${p}%` }

/** Everything, or one vehicle. One vehicle is in its own money. */
function Overview({ data, vehicle, gone }: { data: Data; vehicle?: Vehicle; gone: boolean }) {
  const nav = useNavigate(), scope = vehicle?.id ?? '', now = today().slice(0, 7)
  const [period, setPeriod] = useRemembered<Period>('garage.spending.period2', 'year')
  const [split, setSplitRaw] = useRemembered<Split>('garage.spending.split2', 'vehicle')
  const [whose, setWhose] = useRemembered<string>('garage.spending.whose', '*') // '*' everyone, '' mine, else an owner
  const [{ ym, open }, setAt] = useState(() => kept.get(scope) ?? { ym: now, open: null })
  const go = (x: Partial<{ ym: string; open: string | null }>) => { const next = { ym, open, ...x }; kept.set(scope, next); setAt(next) }
  const [sheet, setSheet] = useState<'budget' | 'whose' | null>(null), [all, setAll] = useState(false)
  if (gone) return <PageHead back="/spending" title={tr('Vehicle not found')} />
  const { vehicles, jobs, budgets, noPrice, unconverted, rates } = data
  const cur = vehicle ? vehicleCurrency(vehicle) : undefined, money = (n: number) => (cur ? moneyOf(n, cur) : gbp(n))

  const owners = ownersOf(vehicles)
  const who = !vehicle && owners.length && (whose === '' || owners.includes(whose)) ? whose : '*'
  // Spending with no vehicle (tools, stock) counts as mine.
  const mine = (x: { vehicleId?: string }) => (vehicle ? x.vehicleId === vehicle.id : who === '*' || (vehicles.find((v) => v.id === x.vehicleId)?.owner ?? '') === who)
  const spends = data.spends.filter(mine), bills = data.bills.filter(mine)
  const cost = (x: Spend | Bill) => (vehicle ? x.own : x.amount)
  const add = (list: Spend[]) => list.reduce((s, x) => s + cost(x), 0)

  const year = ym.slice(0, 4), key = period === 'year' ? year : ym
  const months = period === 'month' ? [ym] : monthsOf(year)
  const times = (b: Bill, list: string[]) => list.filter((m) => billCountsIn(b, m)).length
  const billsIn = (list: string[], which = bills) => which.reduce((s, b) => s + cost(b) * times(b, list), 0)
  const inPeriod = spends.filter((s) => s.day.startsWith(key)).sort((a, b) => b.day.localeCompare(a.day))
  const total = add(inPeriod) + billsIn(months)
  const first = [...spends.map((s) => s.day.slice(0, 7)), ...bills.map((b) => b.from)].filter(sane).sort()[0] ?? now
  const step = (n: number) => { setAll(false); const to = shiftMonth(ym, period === 'year' ? n * 12 : n); go({ open: null, ym: to > now ? now : to }) }
  const canBack = key > first.slice(0, key.length), canNext = key < now.slice(0, key.length)
  const arrow = (n: 1 | -1, label: string, on: boolean) => <button type="button" aria-label={label} disabled={!on} onClick={() => step(n)} className="w-11 h-11 shrink-0 flex items-center justify-center disabled:opacity-35"><Icon name="chevron" className={n < 0 ? 'rotate-180' : ''} /></button>

  // ---------- The lines: one per vehicle, project or type, biggest first; "none" goes last ----------
  const by: Split | 'from' = vehicle ? 'from' : split
  const keyOf = (s: Spend) => (by === 'from' ? s.from : by === 'vehicle' ? s.vehicleId ?? '' : by === 'project' ? s.projectId ?? '' : s.kind)
  const billKey = () => (by === 'from' ? 'reminder' : by === 'type' ? 'Bills' : '')
  const billOn = (b: Bill) => (by === 'vehicle' ? b.vehicleId ?? '' : billKey())
  const sums = new Map<string, number>()
  for (const s of inPeriod) sums.set(keyOf(s), (sums.get(keyOf(s)) ?? 0) + cost(s))
  const paid = bills.filter((b) => times(b, months) > 0)
  for (const b of paid) sums.set(billOn(b), (sums.get(billOn(b)) ?? 0) + cost(b) * times(b, months))
  // Still needed on open projects. It has no date, so it only shows with the current year or month.
  const planned = new Map<string, Planned[]>()
  if (by === 'project' && !canNext) for (const j of jobs) {
    const list = finished(j) || !mine(j) ? [] : plannedFor(j.id, data, rates)
    if (list.length) planned.set(j.id, list)
  }
  for (const k of planned.keys()) if (!sums.has(k)) sums.set(k, 0)
  // A vehicle with a budget is worth a line, also while nothing was spent on it.
  const budgetFor = (id: string): Budget | undefined => { const b = by === 'vehicle' && id ? budgets.vehicles[id] : undefined; return b && (b.per === 'year' || period === 'month') ? b : undefined }
  const plannedSum = (k: string) => (planned.get(k) ?? []).reduce((t, x) => t + (x.price ?? 0), 0)
  const rows = [...sums].filter(([k, n]) => n > 0 || planned.has(k)).sort((a, b) => Number(!a[0]) - Number(!b[0]) || b[1] - a[1] || plannedSum(b[0]) - plannedSum(a[0]))
  const vehicleName = (id?: string) => vehicles.find((v) => v.id === id)?.nickname
  const nameOf = (k: string) => by === 'from' ? spendFroms[k as SpendFrom] : by === 'type' ? spendKindName[k as SpendKind]
    : by === 'vehicle' ? (k ? vehicleName(k) ?? tr('A deleted vehicle') : tr('No vehicle')) : (k ? jobs.find((j) => j.id === k)?.title ?? tr('A deleted project') : tr('No project'))
  /** What a vehicle cost against its own budget, in its own money. */
  const against = (id: string, b: Budget) => {
    const span = b.per === 'year' ? year : ym, mineOnly = data.bills.filter((x) => x.vehicleId === id)
    return data.spends.filter((s) => s.vehicleId === id && s.day.startsWith(span)).reduce((s, x) => s + x.own, 0) + mineOnly.reduce((s, x) => s + x.own * times(x, b.per === 'year' ? monthsOf(year) : [ym]), 0)
  }
  const leftText = (spent: number, b: Budget, m: (n: number) => string) => {
    const yearly = b.per === 'year' && period === 'month', left = spent <= b.amount
    return tr(yearly ? (left ? '{x} left of {y} for the year' : '{x} over your {y} for the year') : left ? '{x} left of {y}' : '{x} over your {y}', { x: m(Math.abs(b.amount - spent)), y: m(b.amount) })
  }
  const line = (k: string, n: number, i: number) => {
    const b = budgetFor(k), m = (x: number) => moneyOf(x, vehicleCurrency(vehicles.find((v) => v.id === k)))
    if (b) { const spent = against(k, b), text = leftText(spent, b, m); return { part: spent / b.amount, tone: budgetTone(spent, b.amount), text } }
    const j = by === 'project' ? jobs.find((x) => x.id === k) : undefined, p = plannedSum(k)
    const kinds = by === 'vehicle' && !k ? Object.entries(inPeriod.filter((s) => !s.vehicleId).reduce<Record<string, number>>((o, s) => ({ ...o, [s.kind]: (o[s.kind] ?? 0) + s.amount }), {})).sort((a, c) => c[1] - a[1])[0] : undefined
    const pct = !n || !total ? '' : i ? share(n, total) : period === 'year' ? tr('{x} of the year', { x: share(n, total) }) : tr('{x} of the month', { x: share(n, total) })
    return { part: total ? n / total : 0, tone: 'main' as const, text: [j && vehicleName(j.vehicleId), pct, kinds && kinds[1] > n / 2 && tr('mostly {x}', { x: spendKindName[kinds[0] as SpendKind].toLocaleLowerCase() }), p > 0 && tr('{x} planned', { x: gbp(p) })].filter(Boolean).join(', ') }
  }

  // ---------- The year in bars ----------
  const bars = monthsOf(year).map((m) => ({ m, n: m > now ? undefined : add(spends.filter((s) => s.day.startsWith(m))) + billsIn([m]) }))
  const top = bars.reduce((a, b) => ((b.n ?? 0) > (a.n ?? 0) ? b : a), bars[0])
  // What that month's money mostly went on: a whole project counts as one thing.
  const things = new Map<string, { what: string; sum: number }>()
  for (const s of spends) if (s.day.startsWith(top.m)) {
    const j = s.projectId ? jobs.find((x) => x.id === s.projectId) : undefined, k = j?.id ?? `${s.kind}-${s.id}`
    things.set(k, { what: j?.title ?? lower(s.label), sum: (things.get(k)?.sum ?? 0) + cost(s) })
  }
  const big = [...things.values()].sort((a, b) => b.sum - a.sum)[0]

  // ---------- Budgets ----------
  const own = vehicle ? budgets.vehicles[vehicle.id] : budgets.all, forAll = who === '*' ? own : undefined
  const span = forAll?.per === 'year' ? year : ym
  const spentOn = forAll ? add(spends.filter((s) => s.day.startsWith(span))) + billsIn(forAll.per === 'year' ? monthsOf(year) : [ym]) : 0
  const showBudget = forAll && (forAll.per === 'year' || period === 'month')
  const over = !!forAll && spentOn > forAll.amount
  const budgetsButton = <button type="button" className="link-btn shrink-0" onClick={() => setSheet('budget')}>{vehicle && !own ? tr('Set a budget') : tr('Budgets')}</button>

  const openTo = (to: string) => { if (!openByLink(to)) nav(to) }
  const list = (k: string) => <Purchases key={k} spends={onePurchase(inPeriod.filter((s) => keyOf(s) === k))} bills={paid.filter((b) => billOn(b) === k).map((b) => ({ b, times: times(b, months) }))} planned={planned.get(k)} cost={cost} money={money} project={by === 'project' ? k : undefined} onOpen={openTo} />
  const periodName = period === 'year' ? key : monthName(ym)

  return (
    <>
      <PageHead back={vehicle ? `/garage/${vehicle.id}` : '/'} title={tr('Spending')} sub={vehicle?.nickname} action={<AddButton onClick={() => openForm({ kind: 'cost', q: vehicle ? { vehicle: vehicle.id } : undefined })}>{tr('Expense')}</AddButton>} />
      <NoteBody>
        <div className="flex flex-wrap items-center gap-1">
          <span className="-ms-3">{arrow(-1, period === 'year' ? tr('Previous year') : tr('Previous month'), canBack)}</span>
          <p className="shrink-0"><span className={`block font-display font-bold leading-tight tabular ${money(total).length > 9 ? 'text-[22px] max-[359px]:text-[18px]' : money(total).length > 6 ? 'text-[28px] max-[359px]:text-[21px]' : 'text-[28px]'}`}>{money(total)}</span><span className="block text-sm text-muted">{tr('in {x}', { x: periodName })}</span></p>
          {arrow(1, period === 'year' ? tr('Next year') : tr('Next month'), canNext)}
          <ToggleButton<Period> className="ms-auto shrink-0 !min-h-12 max-[359px]:!px-2.5 max-[359px]:[&>:first-child]:!hidden" icon="calendar" label={tr('Show')} value={period} options={[{ value: 'year', label: tr('Year') }, { value: 'month', label: tr('Month') }]} onChange={(p) => { setAll(false); go({ open: null }); setPeriod(p) }} />
        </div>

        {vehicle ? showBudget ? <div className="mt-3 pb-3 border-b border-neutral">
          <div className="flex items-center gap-3 min-h-11"><h2 className="flex-1 min-w-0 font-body !font-semibold text-base leading-snug">{forAll.per === 'year' ? tr('Budget for the year') : tr('Budget for the month')}</h2><span className="tabular">{money(forAll.amount)}</span>{budgetsButton}</div>
          <Bar part={spentOn / forAll.amount} tone={budgetTone(spentOn, forAll.amount)} label={leftText(spentOn, forAll, money)} />
          <p className={`text-sm mt-1.5 ${over ? 'text-error font-semibold' : budgetTone(spentOn, forAll.amount) === 'warn' ? 'text-warning font-semibold' : 'text-muted'}`}>{tr(over ? '{x} over' : '{x} left', { x: money(Math.abs(forAll.amount - spentOn)) })}</p>
        </div> : period === 'month' && <div className="mt-2">{budgetsButton}</div>
        : showBudget ? <div className="mt-3">
          <div className="flex items-center gap-3 min-h-11"><p className={`flex-1 min-w-0 text-[15px] leading-snug font-semibold ${over ? 'text-error' : budgetTone(spentOn, forAll.amount) === 'warn' ? 'text-warning' : ''}`}>{tr(over ? '{x} over your {y} for everything' : '{x} left of {y} for everything', { x: money(Math.abs(forAll.amount - spentOn)), y: money(forAll.amount) })}{forAll.per === 'year' && period === 'month' && <span className="font-normal text-muted">, {tr('for the year')}</span>}</p>{budgetsButton}</div>
          <Bar part={spentOn / forAll.amount} tone={budgetTone(spentOn, forAll.amount)} label={leftText(spentOn, forAll, money)} />
        </div> : period === 'month' && <div className="mt-2 flex items-center gap-3 min-h-11"><p className="flex-1 text-[15px] text-muted">{who === '*' ? tr('No budget for everything') : ''}</p>{budgetsButton}</div>}

        {total === 0 && <p className="text-muted py-4">{tr('Nothing spent in {x}.', { x: periodName })}</p>}
        {period === 'year' && total > 0 && <>
          <MonthBars bars={bars} top={top.m} money={money} onPick={(m) => { go({ ym: m, open: null }); setPeriod('month'); scrollTo(0, 0) }} />
          <div className="flex flex-wrap items-start justify-end gap-x-3 mt-1">
            <p className="flex-1 basis-48 min-w-0 text-sm leading-snug text-muted py-3">{big ? tr('Most was in {month}: {what}, {x}.', { month: monthName(top.m), what: big.what, x: money(big.sum) }) : tr('Tap a month to open it.')}</p>
            {!showBudget && budgetsButton}
          </div>
        </>}

        {vehicle ? rows.length > 0 && <NoteHeading>{tr('By type')}</NoteHeading>
          : (total > 0 || planned.size > 0 || split === 'project') && <div className="mt-3 mb-1"><Segments<Split> label={tr('Show by')} value={split} onChange={(s) => { setSplitRaw(s); go({ open: null }) }} options={[{ value: 'vehicle', label: tr('Vehicle') }, { value: 'project', label: tr('Project') }, { value: 'type', label: tr('Type') }]} /></div>}
        <ul>{rows.map(([k, n], i) => {
          const isOpen = open === k, x = line(k, n, i)
          return (
            <li key={k} className="border-b border-neutral">
              <button type="button" aria-expanded={isOpen} onClick={() => go({ open: isOpen ? null : k })} className="block w-full text-start py-2.5">
                <span className="flex items-center gap-2 mb-1.5"><span className="flex-1 min-w-0 font-semibold leading-snug break-words">{nameOf(k)}</span><span className="tabular">{money(n)}</span><Icon name="expand" size={20} className={`text-muted -me-1 ${isOpen ? 'rotate-180' : ''}`} /></span>
                <Bar thin part={x.part} tone={x.tone} label={x.text || money(n)} />
                {x.text && <span className={`block text-sm leading-snug mt-1.5 ${x.tone === 'late' ? 'text-error' : x.tone === 'warn' ? 'text-warning' : 'text-muted'}`}>{x.text}</span>}
              </button>
              {isOpen && list(k)}
            </li>
          )
        })}</ul>

        {vehicle && inPeriod.length > 0 && <>
          <NoteHeading>{tr('Latest')}</NoteHeading>
          <ul>{(all ? inPeriod : inPeriod.slice(0, 5)).map((s) => <Purchase key={`${s.kind}-${s.id}`} s={s} cost={cost} money={money} onOpen={openTo} />)}</ul>
          {inPeriod.length > 5 && <button type="button" className="link-btn" onClick={() => setAll(!all)}>{all ? tr('Show fewer') : tr('Show {n} more', { n: inPeriod.length - 5 })}</button>}
        </>}

        {!vehicle && owners.length > 0 && <div className="mt-5"><NoteRow title={tr('Whose spending')} value={who === '*' ? tr('Everyone') : who === '' ? tr('Mine') : who} end="chevron" onClick={() => setSheet('whose')} /></div>}
        {!vehicle && noPrice > 0 && <p className="text-sm text-muted mt-3">{tr('{n} bought things have no price, so they are not in the total.', { n: noPrice })}</p>}
        {!vehicle && unconverted > 0 && <p className="text-sm text-muted mt-3">{tr('{n} costs are in another currency with no rate, so they are counted as they are. Add a rate in Settings.', { n: unconverted })}</p>}
      </NoteBody>
      <Sheet open={sheet === 'budget'} title={tr('Budgets')} onClose={() => setSheet(null)}>{sheet === 'budget' && <BudgetForm budgets={budgets} vehicles={vehicles} first={vehicle?.id} onDone={() => setSheet(null)} />}</Sheet>
      <Sheet open={sheet === 'whose'} title={tr('Whose spending')} onClose={() => setSheet(null)}>
        <PickerList value={who} options={[{ value: '*', label: tr('Everyone') }, { value: '', label: tr('Mine') }, ...owners.map((o) => ({ value: o, label: o }))]} onPick={(o) => { setWhose(o); go({ open: null }); setSheet(null) }} />
      </Sheet>
    </>
  )
}
/** In the middle of a sentence: "Timing belt" as "timing belt", but MOT stays MOT. */
const lower = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLocaleLowerCase() + s.slice(1) : s)

/** Twelve bars. The highest is stronger. The whole column can be tapped; pointing at it shows the amount. */
function MonthBars({ bars, top, money, onPick }: { bars: { m: string; n?: number }[]; top: string; money: (n: number) => string; onPick: (m: string) => void }) {
  const most = Math.max(...bars.map((b) => b.n ?? 0), 1)
  return (
    <div role="group" aria-label={tr('Spending by month')} className="grid grid-cols-12 mt-3">
      {bars.map(({ m, n }, i) => (
        <button key={m} type="button" disabled={n == null} aria-label={n == null ? monthName(m) : `${monthName(m)}: ${money(n)}`} onClick={() => onPick(m)} className="group relative min-w-0 flex flex-col items-center">
          <span className="w-full h-[134px] px-1 flex flex-col justify-end border-b border-neutral">{n != null && <span className={`block rounded-t bg-primary ${m === top ? '' : 'opacity-55 group-hover:opacity-80'}`} style={{ height: Math.max(2, (n / most) * 112) }} />}</span>
          <span className={`text-[13px] leading-none pt-2 pb-1 ${m === top ? 'font-semibold' : 'text-muted'} ${n == null ? 'opacity-50' : ''}`}>{fmtDate(`${m}-01`, { month: 'narrow' })}</span>
          {n != null && <span aria-hidden className={`pointer-events-none absolute z-10 hidden group-hover:block group-focus-visible:block whitespace-nowrap rounded-md bg-base-300 border border-neutral px-2 py-0.5 text-sm tabular ${i < 2 ? 'start-0' : i > 9 ? 'end-0' : ''}`} style={{ bottom: 32 + Math.max(2, (n / most) * 112) }}>{money(n)}</span>}
        </button>
      ))}
    </div>
  )
}

// ---------- Purchases ----------
interface Planned { key: string; name: string; to: string; price?: number }
/** What a project still needs, priced. The same sums as on the project page. `rates` = in the Settings money. */
function plannedFor(id: string, { jobs, tools, vehicles }: Pick<Data, 'jobs' | 'tools' | 'vehicles'>, rates?: Rates): Planned[] {
  const j = jobs.find((x) => x.id === id)!, cur = vehicleCurrency(vehicles.find((v) => v.id === j.vehicleId))
  return needsOf(j, tools, stockPlan(jobs, tools, vehicles)).filter((n) => !n.have).map((n) => {
    const c = lineCost(n)
    return { key: n.key, name: n.name, to: n.item ? `/stuff?item=${n.item.id}` : `/stuff?job=${id}&part=${n.part!.id}`, price: c == null || !rates ? c : convert(c, cur, rates) ?? c }
  })
}
function Line({ icon, tint = 'text-muted', day, name, price, sub, onOpen }: { icon: IconName; tint?: string; day?: string; name: ReactNode; price: ReactNode; sub?: string; onOpen: () => void }) {
  // Little room, on a small phone or with large text: the day goes under the name.
  return (
    <li className="@container"><Tap onClick={onOpen} className="flex items-center gap-2.5 min-h-11 py-1">
      <Icon name={icon} size={18} className={`${tint} shrink-0 ms-0.5`} />
      {day != null && <span className="@max-[20.4rem]:hidden w-[3.3rem] shrink-0 whitespace-nowrap text-sm text-muted">{day}</span>}
      <span className={`flex-1 min-w-0 leading-snug break-words ${icon === 'cart' ? 'text-muted' : ''}`}>{name}{day != null && <span className="@min-[20.4rem]:hidden block text-sm text-muted">{day}</span>}</span>
      <span className={`text-end tabular ${icon === 'cart' ? 'text-muted' : ''}`}>{price}{sub && <span className="block text-sm text-muted">{sub}</span>}</span>
    </Tap></li>
  )
}
interface Money { cost: (s: Spend | Bill) => number; money: (n: number) => string; onOpen: (to: string) => void }
/** Bought: tick, day, name, price. Tapping it opens where it came from. */
const Purchase = ({ s, cost, money, onOpen, name }: Money & { s: Spend; name?: string }) => (
  <Line icon="check" tint="text-success" day={dayMonth(s.day)} name={name ?? s.label} price={money(cost(s))} sub={s.orig && cost(s) !== s.own ? moneyIn(s.orig.amount, s.orig.cur) : undefined} onOpen={() => onOpen(s.link)} />
)
/** What is behind one line, right under it. A monthly payment has no single day: "Road tax, £15 a month" and what it came to. */
function Purchases({ spends, bills, planned, project, ...m }: Money & { spends: Spend[]; bills: { b: Bill; times: number }[]; planned?: Planned[]; project?: string }) {
  const [all, setAll] = useState(false)
  return (
    <div className="pb-2">
      <ul>
        {(all ? spends : spends.slice(0, SHOW)).map((s) => <Purchase key={`${s.kind}-${s.id}`} s={s} {...m} name={project && s.id === project ? spendKindName['Garage work'] : undefined} />)}
        {(all || spends.length <= SHOW) && bills.map(({ b, times }) => <Line key={b.id} icon="check" tint="text-success" name={<>{b.label}<span className="text-muted">, {tr('{x} a month', { x: m.money(m.cost(b)) })}</span></>} price={m.money(m.cost(b) * times)} onOpen={() => m.onOpen(`/reminders/${b.id}`)} />)}
      </ul>
      {spends.length > SHOW && <button type="button" className="link-btn" onClick={() => setAll(!all)}>{all ? tr('Show fewer') : tr('Show {n} more', { n: spends.length + bills.length - SHOW })}</button>}
      {!!planned?.length && <ul>{planned.map((x) => <Line key={x.key} icon="cart" name={x.name} price={x.price != null ? m.money(x.price) : tr('No price')} onOpen={() => m.onOpen(x.to)} />)}</ul>}
      {project && <Link to={`/spending?project=${project}`} className="link-btn">{tr('All of this project')}</Link>}
    </div>
  )
}

/** One project, from its first day (S6), in its vehicle's money. */
function OneProject({ id, data }: { id: string; data: Data }) {
  const nav = useNavigate(), [all, setAll] = useState(false)
  const j = data.jobs.find((x) => x.id === id)
  if (!j) return <PageHead back="/spending" title={tr('Project not found')} />
  const v = data.vehicles.find((x) => x.id === j.vehicleId), money = (n: number) => moneyOf(n, vehicleCurrency(v)), cost = (s: Spend | Bill) => s.own
  const bought = data.spends.filter((s) => s.projectId === id).sort((a, b) => b.day.localeCompare(a.day)), planned = finished(j) ? [] : plannedFor(id, data)
  const spent = bought.reduce((s, x) => s + x.own, 0), togo = planned.reduce((s, x) => s + (x.price ?? 0), 0), whole = spent + togo
  const pct = whole ? Math.round((spent / whole) * 100) : 0, open = (to: string) => { if (!openByLink(to)) nav(to) }
  const nameless = planned.filter((x) => x.price == null).length
  return (
    <>
      <PageHead back={`/jobs/${id}`} title={tr('Spending')} sub={[j.title, v?.nickname].filter(Boolean).join(', ')} action={<AddButton onClick={() => openForm({ kind: 'cost', q: { project: id, ...(j.vehicleId ? { vehicle: j.vehicleId } : {}) } })}>{tr('Expense')}</AddButton>} />
      <NoteBody>
        <Tiles>
          <Tile icon="check" label={tr('Spent')} value={money(spent)} sub={purchasesText(j, data.costs)} />
          <Tile icon="cart" label={tr('Planned')} value={money(togo)} sub={tr('{n} items to buy', { n: planned.length })} />
        </Tiles>
        {whole > 0 && <div className="mt-3 pb-3 border-b border-neutral">
          <div className="flex items-center gap-3 mb-1.5"><h2 className="flex-1 font-body !font-semibold text-base">{tr('In all')}</h2><span className="tabular">{money(whole)}</span></div>
          <Bar part={spent / whole} label={tr('{n}% bought', { n: pct })} />
          <p className="text-sm text-muted mt-1.5">{[tr('{n}% bought', { n: pct }), nameless > 0 && tr('{n} without a price', { n: nameless })].filter(Boolean).join(', ')}</p>
        </div>}
        <NoteHeading>{tr('Bought')}</NoteHeading>
        {bought.length === 0 && <p className="text-muted py-2">{tr('Nothing bought yet')}</p>}
        <ul>{(all ? bought : bought.slice(0, SHOW)).map((s) => <Purchase key={`${s.kind}-${s.id}`} s={s} cost={cost} money={money} onOpen={open} name={s.id === id ? spendKindName['Garage work'] : undefined} />)}</ul>
        {bought.length > SHOW && <button type="button" className="link-btn" onClick={() => setAll(!all)}>{all ? tr('Show fewer') : tr('Show {n} more', { n: bought.length - SHOW })}</button>}
        {planned.length > 0 && <>
          <div className="flex items-center gap-3 min-h-11 mt-3"><h2 className="flex-1 text-[19px] leading-tight">{tr('To buy')}</h2><Link to={`/jobs/${id}?tab=items`} className="link-btn">{tr('Items')}</Link></div>
          <ul>{planned.map((x) => <Line key={x.key} icon="cart" name={x.name} price={x.price != null ? money(x.price) : tr('No price')} onOpen={() => open(x.to)} />)}</ul>
        </>}
      </NoteBody>
    </>
  )
}

// ---------- Budgets (S4) ----------
function BudgetForm({ budgets, vehicles, first, onDone }: { budgets: Budgets; vehicles: Vehicle[]; first?: string; onDone: () => void }) {
  const ids = ['', ...[...vehicles].sort((a, b) => Number(b.id === first) - Number(a.id === first)).map((v) => v.id)]
  const old = (id: string) => (id ? budgets.vehicles[id] : budgets.all)
  // A year suits one vehicle better: MOT, tax and tyres come all at once.
  const [f, setF] = useState<Record<string, { text: string; per: Budget['per'] }>>(() => Object.fromEntries(ids.map((id) => [id, { text: old(id)?.amount.toString() ?? '', per: old(id)?.per ?? (id ? 'year' : 'month') }])))
  useEffect(() => { if (first) document.getElementById(`budget-${first}`)?.focus() }, [first])
  async function save(e: FormEvent) {
    e.preventDefault()
    const was = await getBudgets(), next: Budgets = { vehicles: {} }
    for (const id of ids) {
      const amount = Number(f[id].text)
      if (!(amount > 0)) continue
      if (id) next.vehicles[id] = { amount, per: f[id].per }; else next.all = { amount, per: f[id].per }
    }
    await saveBudgets(next)
    onDone()
    showToast(tr('Saved'), () => saveBudgets(was))
  }
  const sign = (cur: Currency) => CURRENCIES.find((c) => c.value === cur)!.label
  return (
    <form onSubmit={(e) => void save(e)}>
      {ids.map((id) => {
        const v = vehicles.find((x) => x.id === id), name = v?.nickname ?? tr('Everything (budget)'), put = (x: Partial<{ text: string; per: Budget['per'] }>) => setF({ ...f, [id]: { ...f[id], ...x } })
        return (
          <div key={id} className={`flex flex-wrap items-center gap-2 py-2 ${id ? '' : 'pb-4 mb-2 border-b border-neutral'}`}>
            <label htmlFor={`budget-${id}`} className="flex-1 max-[359px]:basis-full min-w-0 font-semibold leading-snug break-words">{name}</label>
            <span className="box !w-[6.4rem] max-[359px]:!w-0 max-[359px]:flex-1 shrink-0 !py-0 !px-2.5 flex items-center gap-1 focus-within:!border-primary"><span className="text-muted">{sign(v ? vehicleCurrency(v) : currency)}</span>
              <input id={`budget-${id}`} className="w-full min-w-0 h-[46px] bg-transparent !outline-none tabular" inputMode="decimal" value={f[id].text} onChange={(e) => put({ text: typedMoney(e.target.value) })} /></span>
            <ToggleButton<Budget['per']> className="!min-h-12 w-[7.2rem] shrink-0 !justify-between" label={`${name}, ${tr('Budget')}`} value={f[id].per} options={[{ value: 'month', label: tr('a month') }, { value: 'year', label: tr('a year') }]} onChange={(per) => put({ per })} />
          </div>
        )
      })}
      <p className="text-sm leading-snug text-muted mt-1 mb-3">{tr('Leave a box empty for no budget.')}</p>
      <SaveButton />
    </form>
  )
}
