import { db } from '../db'
import { buyLines } from './stuff'
import { convert, loadRates, type Rates, vehicleCurrency } from './currency'
import { currency as settingsCurrency, type Currency } from '../i18n'

/** Mark F1: everything money-related, worked out from what's already saved. Nothing is guessed. */
export type SpendKind = 'Tools' | 'Parts' | 'Garage work' | 'Bills'
export const spendKinds: SpendKind[] = ['Tools', 'Parts', 'Garage work', 'Bills']

export interface Spend { id: string; kind: SpendKind; day: string; amount: number; label: string; vehicleId?: string; projectId?: string; link: string
  /** Mao: set when it was paid in another currency than Settings. `amount` is already converted; this is what was paid. */
  orig?: { amount: number; cur: Currency } }
export interface Bill { id: string; label: string; vehicleId?: string; amount: number; payment: 'monthly' | 'one-off'; from: string /* YYYY-MM it started counting */; to?: string /* last YYYY-MM it counts (vehicle on SORN) */ }
export interface ToBuy { id: string; label: string; price?: number; link: string; vehicleId?: string }

const day10 = (s: string) => s.slice(0, 10)

export async function loadSpending() {
  const [tools, jobs, reminders, extra, vehicles] = await Promise.all([db.tools.toArray(), db.jobs.toArray(), db.reminders.toArray(), db.spends.toArray(), db.vehicles.toArray()])
  const sornFrom = new Map(vehicles.filter((v) => v.laidUp?.sorn).map((v) => [v.id, v.laidUp!.since.slice(0, 7)]))
  const spends: Spend[] = []
  let noPrice = 0

  for (const t of tools) {
    if (t.state !== 'owned') continue
    if (t.paid == null) { if (t.boughtAt) noPrice++; continue } // owned before the app and never priced: not a spend
    // Older tools saved with a price but no date count on the day they were added.
    spends.push({ id: t.id, kind: 'Tools', day: day10(t.boughtAt ?? t.createdAt), amount: t.paid, label: t.name, link: `/tools/${t.id}` })
  }
  for (const j of jobs) {
    // A job with stages is a big job: it groups its own spending (old projects were merged into these).
    const projectId = j.projectId ?? (j.stages?.length ? j.id : undefined)
    // Stable dates only: editing an old job must not move its spending to this month.
    const day = day10(j.doneAt ?? j.createdAt)
    for (const p of j.parts) {
      if (!p.bought) continue
      if (p.price == null) { noPrice++; continue }
      spends.push({ id: p.id, kind: 'Parts', day: p.boughtAt ?? day, amount: p.price, label: `${p.name} (${j.title})`, vehicleId: j.vehicleId, projectId, link: `/jobs/${j.id}` })
    }
    if (j.shopCost != null) spends.push({ id: j.id, kind: 'Garage work', day, amount: j.shopCost, label: `${j.title}${j.doneBy ? `, ${j.doneBy}` : ''}`, vehicleId: j.vehicleId, projectId, link: `/jobs/${j.id}` })
  }

  // Fran: each "Mark as done" with a cost (MOT fee, service bill) counts on the day it was done.
  for (const r of reminders) {
    for (const h of r.history ?? []) {
      if (h.cost == null) continue
      spends.push({ id: `${r.id}-${h.at}`, kind: 'Bills', day: day10(h.at), amount: h.cost, label: r.title, vehicleId: r.vehicleId, link: `/reminders/${r.id}` })
    }
  }

  // Costs logged by hand from Spending.
  for (const x of extra) spends.push({ id: x.id, kind: x.kind, day: x.day, amount: x.amount, label: x.label, vehicleId: x.vehicleId, projectId: x.projectId, link: `/spending/cost/${x.id}` })

  const bills: Bill[] = reminders
    .filter((r) => r.amount != null && r.payment && !r.off) // a turned-off reminder isn't a bill any more
    .map((r) => ({ id: r.id, label: r.title, vehicleId: r.vehicleId, amount: r.amount!, payment: r.payment!, from: r.createdAt.slice(0, 7), to: r.vehicleId && sornFrom.has(r.vehicleId) ? prevMonth(sornFrom.get(r.vehicleId)!) : undefined }))

  // QA CH16/AN12: the same shopping list as Kit > Shopping (lib/stuff buyLines), so the totals agree.
  const toBuy: ToBuy[] = buyLines(tools, jobs, vehicles).filter((l) => !l.maybe).map((l) => ({
    id: l.key, label: l.job ? `${l.name} (${l.job.title})` : l.name, price: l.price != null ? l.price * l.qty : undefined,
    link: l.item ? '/stuff?tab=buy' : l.job ? `/jobs/${l.job.id}` : '/stuff?tab=buy', vehicleId: l.job?.vehicleId ?? l.item?.vehicleId,
  }))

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
  for (const s of spends) { const c = conv(s.amount, s.vehicleId); s.amount = c.n; s.orig = c.orig }
  for (const b of bills) b.amount = conv(b.amount, b.vehicleId).n
  for (const t of toBuy) if (t.price != null) t.price = conv(t.price, t.vehicleId).n

  const budget = (await db.settings.get('monthlyBudget'))?.value as number | undefined
  return { spends, bills, toBuy, noPrice, budget, unconverted, rates: rates satisfies Rates }
}

export const setBudget = (n?: number) => (n == null ? db.settings.delete('monthlyBudget') : db.settings.put({ key: 'monthlyBudget', value: n }))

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
