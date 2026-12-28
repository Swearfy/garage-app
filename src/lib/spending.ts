import { db, dayOf, type Budgets, type Tool } from '../db'
import { isRecord } from './history'
import { kindOf } from './stuff'
import { convert, loadRates, type Rates, vehicleCurrency } from './currency'
import { currency as settingsCurrency, tr, type Currency } from '../i18n'

/** Mark F1: everything money-related, worked out from what's already saved. Nothing is guessed. */
export type SpendKind = 'Tools' | 'Parts' | 'Garage work' | 'Bills'
/** In the order the expense form shows them. The names are the same everywhere. */
export const spendKinds: SpendKind[] = ['Parts', 'Tools', 'Garage work', 'Bills']
export const spendKindName: Record<SpendKind, string> = { Parts: tr('Parts and materials'), Tools: tr('Tools'), 'Garage work': tr('Garage work'), Bills: tr('Running costs') }

export interface Spend { id: string; kind: SpendKind; day: string; amount: number; label: string; vehicleId?: string; projectId?: string; link: string
  /** One purchase can be split between vehicles. */
  buyId?: string
  /** Where it came from, for one vehicle's By type. */
  from: SpendFrom
  /** In the vehicle's own money, as it was paid. */
  own: number
  /** Mao: set when it was paid in another currency than Settings. `amount` is already converted; this is what was paid. */
  orig?: { amount: number; cur: Currency } }
export interface Bill { id: string; label: string; vehicleId?: string; amount: number; /** in the vehicle's own money */ own: number; payment: 'monthly' | 'one-off'; from: string /* YYYY-MM it started counting */; to?: string /* last YYYY-MM it counts (vehicle on SORN) */ }
export type SpendFrom = 'service' | 'reminder' | 'project' | 'expense'
export const spendFroms: Record<SpendFrom, string> = { service: tr('Service'), reminder: tr('Reminders'), project: tr('Projects'), expense: tr('Expenses') }


/** In a list that holds several vehicles, what was bought at once for them is one line. */
export function onePurchase(list: Spend[]): Spend[] {
  const out: Spend[] = []
  for (const s of list) {
    const at = s.buyId ? out.findIndex((x) => x.buyId === s.buyId) : -1
    if (at < 0) out.push(s)
    else out[at] = { ...out[at], amount: out[at].amount + s.amount, own: out[at].own + s.own, orig: undefined }
  }
  return out
}

export async function loadSpending() {
  const [tools, jobs, reminders, extra, vehicles] = await Promise.all([db.tools.toArray(), db.jobs.toArray(), db.reminders.toArray(), db.spends.toArray(), db.vehicles.toArray()])
  const sornFrom = new Map(vehicles.filter((v) => v.laidUp?.sorn).map((v) => [v.id, v.laidUp!.since.slice(0, 7)]))
  const spends: Omit<Spend, 'own'>[] = []
  let noPrice = 0
  // A thing counts by its own kind: a tool under Tools, a material or a part under Parts and materials.
  const kindOfItem = (t: Tool): SpendKind => (kindOf(t) === 'tool' && !t.part ? 'Tools' : 'Parts')
  const byId = new Map(tools.map((t) => [t.id, t]))
  /** A bought item opens its own page, for as long as it exists. */
  const itemLink = (id?: string) => (id && byId.has(id) ? `/stuff?item=${id}` : undefined)

  // A material's price is a purchase of its own, or a line on a project: that one has the price.
  const pricedApart = new Set([...extra.map((x) => x.itemId), ...jobs.flatMap((j) => j.parts.filter((p) => p.bought && p.price != null).map((p) => p.itemId))].filter(Boolean))
  for (const t of tools) {
    if (t.state !== 'owned') continue
    if (t.paid == null) { if (t.boughtAt && !pricedApart.has(t.id)) noPrice++; continue } // owned before the app and never priced: not a spend
    if (t.undated) continue // the price is known, the day isn't
    // Older tools saved with a price but no date count on the day they were added.
    spends.push({ id: t.id, kind: kindOfItem(t), day: dayOf(t.boughtAt ?? t.createdAt), amount: t.paid, label: t.name, link: itemLink(t.id)!, from: 'expense' })
  }
  for (const j of jobs) {
    // Every job is a project of its own now.
    const projectId = j.projectId ?? j.id
    // Stable dates only: editing an old job must not move its spending to this month.
    const day = dayOf(j.doneAt ?? j.createdAt), from: SpendFrom = isRecord(j) ? 'service' : 'project'
    for (const p of j.parts) {
      if (!p.bought) continue
      if (p.price == null) { noPrice++; continue }
      const item = p.itemId ? byId.get(p.itemId) : undefined
      const kind: SpendKind = item ? kindOfItem(item) : (p as { kind?: string }).kind === 'tool' ? 'Tools' : 'Parts'
      spends.push({ id: p.id, kind, day: p.boughtAt ?? day, amount: p.price, label: p.name, vehicleId: j.vehicleId, projectId, link: itemLink(p.itemId) ?? `/jobs/${j.id}`, from })
    }
    if (j.shopCost != null) spends.push({ id: j.id, kind: 'Garage work', day, amount: j.shopCost, label: from === 'service' ? j.title : `${spendKindName['Garage work']}, ${j.title}`, vehicleId: j.vehicleId, projectId: from === 'service' ? undefined : projectId, link: from === 'service' && j.vehicleId ? `/garage/${j.vehicleId}/history?record=${j.id}` : `/jobs/${j.id}`, from })
  }

  // Fran: each "Mark as done" with a cost (MOT fee, service bill) counts on the day it was done.
  for (const r of reminders) {
    for (const h of r.history ?? []) {
      if (h.cost == null) continue
      spends.push({ id: `${r.id}-${h.at}`, kind: 'Bills', day: dayOf(h.at), amount: h.cost, label: h.title ?? r.title, vehicleId: r.vehicleId, link: r.vehicleId ? `/garage/${r.vehicleId}/history?record=${r.id}-${(r.history ?? []).indexOf(h)}` : `/reminders/${r.id}`, from: r.kind === 'service' || h.title ? 'service' : 'reminder' })
    }
  }

  // An engine swap: the engine itself.
  for (const v of vehicles) for (const s of v.engines ?? []) if (s.cost != null) spends.push({ id: s.id, kind: 'Parts', day: s.day, amount: s.cost, label: tr('Engine changed'), vehicleId: v.id, link: `/garage/${v.id}?tab=details&engine=${s.id}`, from: 'service' })

  // Costs logged by hand from Spending.
  for (const x of extra) spends.push({ id: x.id, kind: x.kind, day: x.day, amount: x.amount, label: x.label, vehicleId: x.vehicleId, projectId: x.projectId, buyId: x.projectId ? undefined : x.buyId, link: itemLink(x.itemId) ?? `/spending/cost/${x.id}`, from: x.projectId ? 'project' : 'expense' })

  const bills: Bill[] = reminders
    .filter((r) => r.amount != null && r.payment && !r.off) // a turned-off reminder isn't a bill any more
    .map((r) => ({ id: r.id, label: r.title, vehicleId: r.vehicleId, amount: r.amount!, own: r.amount!, payment: r.payment!, from: r.createdAt.slice(0, 7), to: r.vehicleId && sornFrom.has(r.vehicleId) ? prevMonth(sornFrom.get(r.vehicleId)!) : undefined }))

  // Mao: totals are in the Settings currency. Each vehicle has its own; items with no vehicle use Settings. No rate = counted as is, and flagged.
  const { rates } = await loadRates()
  const curOf = new Map(vehicles.map((v) => [v.id, vehicleCurrency(v)]))
  let unconverted = 0
  const conv = (n: number, vehicleId?: string): { n: number; orig?: { amount: number; cur: Currency } } => {
    const cur = (vehicleId && curOf.get(vehicleId)) || settingsCurrency
    if (cur === settingsCurrency) return { n }
    const c = convert(n, cur, rates)
    if (c == null) { unconverted++; return { n } }
    return { n: c, orig: { amount: n, cur } }
  }
  const converted: Spend[] = spends.map((s) => { const c = conv(s.amount, s.vehicleId); return { ...s, own: s.amount, amount: c.n, orig: c.orig } })
  for (const b of bills) b.amount = conv(b.amount, b.vehicleId).n

  return { spends: converted, bills, noPrice, budgets: await getBudgets(), unconverted, rates: rates satisfies Rates }
}

/** In the Settings money for all vehicles, in the vehicle's own for one. */
export const getBudgets = async (): Promise<Budgets> => ({ vehicles: {}, ...((await db.settings.get('budgets'))?.value as Budgets | undefined) })
export const saveBudgets = (value: Budgets) => db.settings.put({ key: 'budgets', value })

/**
 * Monthly bills count from the month they were added up to this month, never in the past before that or in the future.
 * One-off bills are listed separately (we don't know when they were paid).
 */
export const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
export const billCountsIn = (b: Bill, ym: string) => b.payment === 'monthly' && ym >= b.from && ym <= thisMonth() && (!b.to || ym <= b.to)
/** The month before YYYY-MM: on SORN, bills stop from the month it went off the road. */
const prevMonth = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}` }
export const monthlyBills = (bills: Bill[], ym: string) => bills.filter((b) => billCountsIn(b, ym)).reduce((s, b) => s + b.amount, 0)
/** A plausible YYYY-MM: from 1990 up to this month. */
export const sane = (ym: string) => /^\d{4}-\d{2}$/.test(ym) && ym >= '1990-01' && ym <= thisMonth()
export const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0)
