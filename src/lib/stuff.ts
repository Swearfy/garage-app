import { photoIdsOf, photoPatch } from './photoIds'
import { fitsPatch, fitsShown, numbersOf, numbersPatch, numberWords } from './fits'
import { db, gbp, newId, today as localDay, type Cart, type ExtraSpend, type Job, type JobPart, type StuffKind, type Tool, type Vehicle } from '../db'
import type { IconName } from '../components/Icon'
import type { Tint } from '../components/IconTile'
import { locale, num } from '../i18n'
import { matches, parseQuery } from './search'
import { shortDayFmt, tr } from '../i18n'

/**
 * Stuff = the tools table. kind 'tool' comes back; kind 'material' gets used up (parts, fluids, consumables).
 * state owned = Have, wishlist = To buy, listed = only on a vehicle's parts list. Rules: research/tools-vs-materials.md.
 */
export const kindOf = (t: Tool): StuffKind => ((t.kind as string) === 'part' || (t.kind as string) === 'fluid' ? 'material' : t.kind ?? 'tool')
export const kindWord: Record<StuffKind, string> = { tool: 'Tool', material: 'Material' }
export const kindLook: Record<StuffKind, [IconName, Tint]> = { tool: ['handyman', 'blue'], material: ['toolbox', 'orange'] }
/** Icon for one item (Kit 22:12: no oil drop). */
export function lookOf(t?: Tool): [IconName, Tint] {
  if (!t || kindOf(t) === 'material') return kindLook.material
  return kindLook.tool
}

/** One link and one default price. Older items kept them in the pinned deal. */
export const linkOf = (t: Tool) => t.url ?? t.deal?.url
export const priceOf = (t: Tool) => t.price ?? t.deal?.price
export function shopOf(t: Tool): string | undefined {
  if (t.shop) return t.shop
  const u = linkOf(t)
  if (!u) return undefined
  try { return new URL(u).hostname.replace(/^www\./, '').split('.')[0].replace(/^./, (c) => c.toUpperCase()) } catch { return undefined }
}

/** Short day like "12 Dec". */
export const shortDay = (d: string) => shortDayFmt(d)
/** "5 L", "3 pcs". The count unit is stored as 'pcs' and said in the app's language. */
/** One thing is just "1", not "1 pcs". */
/** The same as it is typed, without thousands separators: for boxes, and for words that are read back. */
export const amountPlain = (n: number, unit?: string) => `${Number(n.toFixed(2))}${unit && !(unit === 'pcs' && n === 1) ? ` ${unit === 'pcs' ? tr('pcs') : unit}` : ''}`
/** Pieces are only a number: "4 more", as "2 L more". */
export const countText = (n: number, unit?: string) => amountText(n, unit === 'pcs' ? undefined : unit)
export const amountText = (n: number, unit?: string) => `${num(Number(n.toFixed(2)))}${unit && !(unit === 'pcs' && n === 1) ? `\u00a0${unit === 'pcs' ? tr('pcs') : unit}` : ''}`

/** A material whose amount we keep count of. No amount entered = not tracked (no warnings, no maths). */
export const tracked = (t?: Tool) => !!t && kindOf(t) === 'material' && t.trackAmount !== false && t.amount != null

/** A tool you own. It has no "amount not set": without a number it is one. */
const ownTool = (t?: Tool) => !!t && kindOf(t) === 'tool' && t.state === 'owned'
/** How many or how much there is, for what is compared with what projects need: counted materials, and every tool you own. */
const pooled = (t?: Tool) => tracked(t) || ownTool(t)
export const onHand = (t: Tool) => (ownTool(t) ? Math.max(1, t.amount ?? 1) : tracked(t) && t.state === 'owned' ? t.amount! : 0)

/** Used up: owned, counted, and none left. It sorts with low stock but doesn't count as owned. */
export const ranOut = (t: Tool) => t.state === 'owned' && tracked(t) && t.amount! <= 0
function cartSum(carts: Cart[] = []) { return carts.reduce((a, c) => a + (c.qty ?? 0), 0) }
const tidy = (n: number) => Number(n.toFixed(3))
/** Owned, and by now enough for every cart: nothing is wanted any more. */
const covered = (t: Tool) => t.state === 'owned' && tracked(t) && !!t.carts?.length && t.carts.every((c) => c.qty != null) && cartSum(t.carts) <= t.amount!
/** Owned, and on the wishlist as well: put there with Buy again, or because it is running low and nobody took it off. */
export const wantedAgain = (t: Tool) => t.state === 'owned' && (t.again ? !covered(t) : t.again ?? (kindOf(t) === 'material' && !!t.low))
/**
 * How much the cart on a parts list asked for. On the wishlist only while the item still says that number: once somebody
 * types another one there, that one counts as any other wishlist quantity.
 */
export const cartQty = (t: Tool): number | undefined => (covered(t) ? undefined : t.state === 'owned' && t.again && tracked(t) && cartSum(t.carts) > t.amount! ? tidy(cartSum(t.carts) - t.amount!) : t.againQty == null || t.againQty <= 0 ? undefined
  : t.state === 'owned' ? (t.again ? t.againQty : undefined) : t.state === 'wishlist' && (parseAmount(t.ownedDetail)?.amount ?? (t.ownedDetail ? undefined : 1)) === t.againQty ? t.againQty : undefined)
/** No longer wanted by a cart: bought, or taken off. */
const cartOff = { again: undefined, againQty: undefined, carts: undefined }
/**
 * What an item looks like with these carts and no others. The wishlist asks for what all of them take together, less what
 * is owned, so stock counts once. A number somebody typed on the wishlist is the new total: a cart after that adds or takes off its own amount.
 */
export function cartPatch(t: Tool, carts: Cart[], unit = t.unit): Partial<Tool> {
  const owned = t.state === 'owned', typed = parseAmount(t.ownedDetail)
  const extra = t.state === 'wishlist' ? tidy((typed ? inUnit(typed.amount, typed.unit, unit) : t.againQty ?? 0) - cartSum(t.carts)) : 0
  const all = tidy(cartSum(carts) + extra - (owned && tracked(t) ? t.amount! : 0)), known = extra !== 0 || carts.some((c) => c.qty != null)
  if ((!carts.length && extra <= 0) || (known && all <= 0)) return owned ? { ...cartOff, again: false } : { state: 'listed', ...cartOff, ownedDetail: undefined, high: undefined, wishStatus: undefined }
  const cart = { carts: carts.length ? carts : undefined, againQty: known && carts.length ? all : undefined }
  return owned ? { ...cart, again: true } : { ...cart, state: 'wishlist', later: false, unit, ownedDetail: known && (all > 1 || isMeasure(unit)) ? amountPlain(all, unit) : undefined }
}
/** Everything a cart writes, always with all the keys, so two of them can be compared. */
export const cartFields = (t: Partial<Tool>) => ({ state: t.state, again: t.again, againQty: t.againQty, carts: t.carts, ownedDetail: t.ownedDetail, unit: t.unit, later: t.later, high: t.high, wishStatus: t.wishStatus })
/** What projects take of it, before what is owned. */
type Takes = { job: Job; qty: number }[]
const takesOf = (t: Tool, jobs: Job[], vehicles?: Vehicle[]): Takes => jobs.filter((j) => (tracked(t) ? counts(j, vehicles) : !finished(j))).flatMap((job) => job.parts.filter((p) => p.itemId === t.id && !settled(p)).map((p) => ({ job, qty: p.qty ?? 1 })))
const takenFor = (takes: Takes, vehicleId: string) => takes.reduce((a, x) => a + (x.job.vehicleId === vehicleId ? x.qty : 0), 0)
/** Carts and projects together: for one vehicle the larger of the two, different vehicles add up. 0 = no cart asks. */
function askedWith(t: Tool, takes: Takes) {
  const asked = cartQty(t)
  if (!asked || !t.carts?.length || !takes.length) return asked ?? 0
  const extra = t.state === 'wishlist' ? asked - cartSum(t.carts) : 0
  return Math.max(0, tidy(takes.reduce((a, x) => a + x.qty, 0) + t.carts.reduce((a, c) => a + Math.max(0, (c.qty ?? 0) - takenFor(takes, c.vehicleId)), 0) + extra - onHand(t)))
}
/** What the carts on the parts lists still need, with what projects take from the same stock. */
export const askedFor = (t: Tool, jobs: Job[], vehicles?: Vehicle[]) => askedWith(t, takesOf(t, jobs, vehicles))
/** How much more the wishlist asks for with this cart on top. */
export function cartAdds(t: Tool, cart: Cart, jobs: Job[], vehicles?: Vehicle[]) {
  const takes = takesOf(t, jobs, vehicles), all = (carts: Cart[]) => Math.max(0, takes.reduce((a, x) => a + x.qty, 0) + carts.reduce((a, c) => a + Math.max(0, (c.qty ?? 0) - takenFor(takes, c.vehicleId)), 0) - (tracked(t) ? onHand(t) : 0))
  const others = (t.carts ?? []).filter((c) => c.vehicleId !== cart.vehicleId)
  return tidy(all([...others, cart]) - all(others))
}
/** How much of it each cart is short of, on top of its vehicle's projects: what is owned goes to projects first, then to the carts in turn. */
export function cartShares(t: Tool, jobs: Job[] = [], vehicles?: Vehicle[]): Cart[] {
  const takes = takesOf(t, jobs, vehicles)
  let left = Math.max(0, onHand(t) - takes.reduce((a, x) => a + x.qty, 0)), room = (t.state === 'wishlist' && parseAmount(t.ownedDetail)?.amount) || Infinity
  return (t.carts ?? []).map((c) => {
    if (c.qty == null) return c
    const want = Math.max(0, c.qty - takenFor(takes, c.vehicleId)), got = Math.min(left, want), qty = Math.min(room, want - got)
    left -= got; room -= qty
    return { ...c, qty: tidy(qty) }
  })
}
/** A purchase without a project counts for the vehicle it was put on the wishlist for, else for the first one it fits. */
const costVehicle = (t: Tool) => t.carts?.[0]?.vehicleId ?? t.vehicleId
/** Counted one by one (no L or kg, no packs): a price on it is the price of each. */
/** The same amount in another unit: only litres and millilitres, kilos and grams. Any other pair keeps the number. */
export function inUnit(n: number, from?: string, to?: string) {
  const size: Record<string, [string, number]> = { l: ['l', 1], ltr: ['l', 1], litre: ['l', 1], liter: ['l', 1], litres: ['l', 1], liters: ['l', 1], litru: ['l', 1], litri: ['l', 1], cl: ['l', 0.01], ml: ['l', 0.001], kg: ['g', 1000], g: ['g', 1] }
  const a = size[from?.toLowerCase() ?? ''], b = size[to?.toLowerCase() ?? '']
  return a && b && a[0] === b[0] ? Number(((n * a[1]) / b[1]).toFixed(3)) : n
}
/** Litres, kilos, metres. Any other word ('sheets', 'cans') is a thing you count, like pcs. */
const MEASURES = new Set(['ml', 'cl', 'dl', 'l', 'ltr', 'litre', 'liter', 'litres', 'liters', 'litru', 'litri', 'mg', 'g', 'gr', 'kg', 'oz', 'lb', 'lbs', 'mm', 'cm', 'm', 'metre', 'meter', 'metres', 'meters', 'metru', 'metri', 'ft', 'feet', 'inch', 'gal', 'pt', 'pint', 'pints'])
export const isMeasure = (unit?: string) => !!unit && MEASURES.has(unit.toLowerCase())
export const perUnit = (t?: Tool) => !!t && kindOf(t) === 'material' && !t.packSize && !isMeasure(t.unit)

/** The one status line, coloured by meaning: brass To buy, green Have, violet Lent. */
export function statusOf(t: Tool): { text: string; tone: 'buy' | 'have' | 'lent' } {
  if (t.lentTo) return { text: tr('Lent to {name} · {date}', { name: t.lentTo.name, date: shortDay(t.lentTo.since) }), tone: 'lent' }
  if (t.state === 'owned') {
    if (kindOf(t) === 'material') {
      if (t.low) return { text: tr('Running low'), tone: 'buy' }
      const amt = t.trackAmount === false ? '' : t.amount != null ? amountText(t.amount, t.unit) : tr('amount not set')
      return { text: [tr('Owned'), amt, t.where].filter(Boolean).join(' · '), tone: 'have' }
    }
    return { text: t.where ? tr('Owned · {x}', { x: t.where }) : tr('Owned'), tone: 'have' }
  }
  if (t.state === 'listed') return { text: tr('Not owned'), tone: 'buy' }
  const shop = shopOf(t)
  return { text: shop ? tr('Need to get · {x}', { x: shop }) : tr('Need to get'), tone: 'buy' }
}
export const toneClass = { buy: 'text-primary', have: 'text-success', lent: 'text-[#B7A6F5]' } as const

// ---- Shared stock (rule 1): needs of open jobs add up, in job order, against the amount on hand.

/** Jobs whose needs count. Paused jobs, ideas and laid-up or archived vehicles don't. */
export function counts(j: Job, vehicles?: Vehicle[]) {
  if (j.status === 'Done' || j.status === 'Sent to a shop' || j.status === 'Paused' || j.status === 'Dropped' || j.status === 'Idea') return false
  const v = j.vehicleId ? vehicles?.find((x) => x.id === j.vehicleId) : undefined
  return !(v && (v.archived || (v as { laidUp?: boolean }).laidUp))
}
const rank: Partial<Record<Job['status'], number>> = { 'In progress': 0, 'Waiting for tools or parts': 1, Planned: 2 }
const jobOrder = (a: Job, b: Job) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt)

export interface StockState { enough: boolean; short: number; sharedWith: Job[]; /** what all the projects are short of together */ total?: number }
export interface Stock {
  /** Per job part id (counted materials, and tools you own). */
  byPart: Map<string, StockState>
  /** Per item id: total still to get for open jobs, and which jobs. */
  short: Map<string, { amount: number; jobs: Job[] }>
}
export function stockPlan(jobs: Job[], tools: Tool[], vehicles?: Vehicle[]): Stock {
  const byPart = new Map<string, StockState>(), short = new Map<string, { amount: number; jobs: Job[] }>()
  const open = jobs.filter((j) => counts(j, vehicles)).sort(jobOrder)
  for (const t of tools) {
    if (ownTool(t)) {
      // A tool comes back after use, so projects don't add up: each one only needs enough of them for itself.
      const have = onHand(t)
      const lines = jobs.filter((j) => !finished(j)).sort(jobOrder).flatMap((j) => j.parts.filter((p) => p.itemId === t.id).map((p) => ({ j, p, gap: settled(p) ? 0 : Math.max(0, (p.qty ?? 1) - have) })))
      for (const { p, gap } of lines) byPart.set(p.id, { enough: !gap, short: gap, sharedWith: [], total: gap || undefined })
      const least = lines.filter((x) => x.gap && open.includes(x.j)).sort((a, b) => b.gap - a.gap)
      if (least.length) short.set(t.id, { amount: least[0].gap, jobs: least.map((x) => x.j) })
      continue
    }
    if (!tracked(t)) continue
    let left = t.amount!
    const before: Job[] = []
    for (const j of open) {
      for (const p of j.parts) {
        if (p.itemId !== t.id) continue
        // Marked Used when the project was completed: settled, even if it is reopened.
        if (typeof p.used === 'number') { byPart.set(p.id, { enough: true, short: 0, sharedWith: [] }); continue }
        const qty = p.qty ?? 1
        const gap = left >= qty ? 0 : qty - Math.max(left, 0)
        byPart.set(p.id, { enough: gap === 0, short: gap, sharedWith: [...before] })
        if (gap) { const s = short.get(t.id) ?? { amount: 0, jobs: [] }; s.amount += gap; s.jobs.push(j); short.set(t.id, s) }
        left -= qty
        if (!before.includes(j)) before.push(j)
      }
    }
  }
  for (const t of tools) {
    if (ownTool(t)) continue
    const total = short.get(t.id)?.amount
    if (total) for (const j of open) for (const p of j.parts) if (p.itemId === t.id && byPart.get(p.id)?.short) byPart.get(p.id)!.total = total
  }
  return { byPart, short }
}

// ---- Needs on a job.

/** One need on a job: a linked Stuff item and/or the job's own line (its own price and qty). */
export interface Need { key: string; name: string; kind: StuffKind; item?: Tool; part?: JobPart; have: boolean; price?: number; qty: number; stock?: StockState }

/** Everything a job needs. Old tool links (toolIds) show too; new needs are part lines with itemId. Pass stock for shared amounts. */
export function needsOf(j: Job, tools: Tool[], stock?: Stock): Need[] {
  const byId = new Map(tools.map((t) => [t.id, t]))
  const out: Need[] = []
  for (const id of j.toolIds) {
    const t = byId.get(id)
    if (!t) continue
    out.push({ key: `t-${id}`, name: t.name, kind: kindOf(t), item: t, have: t.state === 'owned', price: priceOf(t), qty: 1 })
  }
  for (const p of j.parts) {
    const t = p.itemId ? byId.get(p.itemId) : undefined
    const qty = p.qty ?? 1
    let have = p.bought || t?.state === 'owned' || typeof p.used === 'number'
    let st: StockState | undefined
    if (ownTool(t) && !settled(p) && !finished(j)) {
      st = stock?.byPart.get(p.id)
      have = st ? st.enough : onHand(t!) >= qty
    } else if (tracked(t) && typeof p.used !== 'number') {
      // Pooled stock: what counts is the amount on hand against all open jobs, not this job's bought tick.
      st = stock?.byPart.get(p.id)
      have = st ? st.enough : t!.amount! >= qty
    } else if (t?.low && t.state === 'owned' && !p.bought) have = true // still some; Running low shows on To buy
    out.push({ key: `p-${p.id}`, name: p.name, kind: t ? kindOf(t) : 'material', item: t, part: p, have, price: p.price ?? (t && !p.bought ? priceOf(t) : undefined), qty, stock: st })
  }
  return out
}

/** Measured in litres, kilos and so on: a price on it is for all of it, never "each". */
export const measured = (t?: Tool) => isMeasure(t?.unit)
/**
 * What finishing a project does to a material or part that got used (FinishJob, "Used"). Counted stock goes down;
 * one without a quantity is used up, "None left".
 */
export function usedUp(t: Tool, used: number): Partial<Tool> {
  return tracked(t) ? { amount: Math.max(0, Number((t.amount! - used).toFixed(3))), updatedAt: new Date().toISOString() }
    : { amount: 0, unit: t.unit ?? 'pcs', trackAmount: undefined, ownedDetail: undefined, low: false, updatedAt: new Date().toISOString() }
}

/**
 * What a line still costs: price × number. Stock you count is priced by the piece (`priceEach`) or by the pack; older
 * items have one price for everything that is short. A project's part of it is its share of the shortage.
 */
export function lineCost(n: Need): number | undefined {
  if (n.price == null) return undefined
  if (!tracked(n.item) && !n.stock?.short) return measured(n.item) ? n.price : n.price * n.qty
  const { total, short } = n.stock ?? {}
  // A paused project has no share of the stock: what it needs, at the same price for one.
  if (!total || !short) return Number(stockCost(n.item!, n.price, n.qty).toFixed(2))
  return Number((stockCost(n.item!, n.price, total) * (short / total)).toFixed(2))
}
/** What this much of counted stock costs: by the pack, by the piece, or one price for all of it. */
const stockCost = (t: Tool, price: number, amount: number) => price * (t.packSize ? Math.ceil(amount / t.packSize) : (t.priceEach || kindOf(t) === 'tool') && !measured(t) ? amount : 1)
/** Planned on a project: the one figure for the project page, the Wishlist and Spending. */
export const plannedOf = (needs: Need[]) => needs.reduce((s, n) => s + (n.have ? 0 : lineCost(n) ?? 0), 0)

/** How many things this job still has to get. */
export const needsCount = (j: Job, tools: Tool[], stock?: Stock) => needsOf(j, tools, stock).filter((n) => !n.have).length

/** Total of the priced to-get needs (price × qty for counted things), and how many have no price. Never guessed. */
export function toBuyTotal(needs: Need[]) {
  const buy = needs.filter((n) => !n.have && !n.part?.bought)
  return { total: buy.reduce((s, n) => s + (n.price ?? 0) * (tracked(n.item) ? 1 : n.qty), 0), unpriced: buy.filter((n) => n.price == null).length }
}

export const money = (n: number) => gbp(n)

/** Items whose name matches what was typed, owned first, for "You already have this" and "Did you mean…". */
export function matchStuff(tools: Tool[], q: string) {
  const norm = (s: string) => s.toLowerCase().replace(/[-_/]/g, '')
  const words = norm(q).split(/\s+/).filter((w) => w.length > 1)
  if (!words.length) return []
  // A plural finds the single thing: "jacks" → jack, "boxes" → box, "batteries" → battery.
  const forms = (w: string) => [w, ...(w.length > 3 ? [w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/s$/, '')] : [])]
  // The same forgiving match as the search boxes too: a typo or a missing space still finds it.
  const query = parseQuery(q)
  return tools.filter((t) => words.every((w) => forms(w).some((f) => norm(t.name).includes(f))) || matches(query, t.name))
    .sort((a, b) => Number(b.state === 'owned') - Number(a.state === 'owned') || a.name.localeCompare(b.name)).slice(0, 6)
}

/**
 * Bought from Stuff (not on a job). Tools: the price paid sits on the item, as before.
 * Materials get bought again and again, so each purchase is its own Spending line (counted once, when bought),
 * and the amount bought is added to what's on hand.
 */
export async function buyItem(t: Tool, paid?: number, amountBought?: number, job?: Job) {
  const ts = new Date().toISOString()
  if (kindOf(t) === 'material') {
    if (paid != null) await db.spends.add({ id: newId(), day: localDay(), amount: paid, kind: 'Parts', label: t.name, itemId: t.id, vehicleId: job?.vehicleId ?? costVehicle(t), projectId: job?.id, createdAt: ts, updatedAt: ts })
    await db.tools.update(t.id, { state: 'owned', low: false, ...cartOff, wishStatus: undefined, updatedAt: ts, ...(amountBought != null && t.trackAmount !== false ? { amount: (t.amount ?? 0) + amountBought } : {}) })
    return
  }
  // One more of a tool you have: what the first one cost stays in Spending, and there are two of them now.
  const second = t.state === 'owned'
  if (second) await keepCost(t)
  await db.tools.update(t.id, { state: 'owned', paid, boughtAt: localDay(), undated: undefined, low: false, ...cartOff, wishStatus: undefined, updatedAt: ts, ...(second ? { amount: (t.amount ?? 1) + 1 } : {}) })
}

/** Add what was bought to the item's amount (pooled stock, rule 7). */
export async function addAmount(t: Tool | undefined, amountBought?: number) {
  if (!t || kindOf(t) !== 'material' || amountBought == null || t.trackAmount === false) return
  await db.tools.update(t.id, { amount: (t.amount ?? 0) + amountBought, low: false, updatedAt: new Date().toISOString() })
}

/**
 * Rule 2: oils match by item, never by grade. If an oil linked to a vehicle's job doesn't name the grade and
 * spec on that vehicle's Quick look, say so plainly ("Polo needs VW 508 00"). Never suggest a swap.
 */
export function specWarning(t: Tool | undefined, v: Vehicle | undefined): string | undefined {
  if (!t || !v || kindOf(t) !== 'material' || !/\boil\b/i.test(t.name) || /filter|drain|pump|seal/i.test(t.name)) return undefined
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const text = flat([t.name, numberWords(t), t.notes, t.ownedDetail].filter(Boolean).join(' '))
  const missing = (['oilSpec', 'oilGrade'] as const).map((k) => v.specs?.[k]?.value?.trim()).filter((x): x is string => !!x)
    .filter((want) => !want.split(/[,/]| or /i).some((one) => flat(one) && text.includes(flat(one))))
  return missing.length ? `${v.nickname} needs ${missing.join(', ')}. Check the bottle before you use it.` : undefined
}

/** Tool, Material or Part, as the item form shows it. */
export type ItemType = 'tool' | 'material' | 'part'
export const typeOf = (t: Tool): ItemType => (kindOf(t) === 'tool' ? 'tool' : t.part || (t.kind as string) === 'part' ? 'part' : 'material')
export const typePatch = (x: ItemType): Pick<Tool, 'kind' | 'part'> => ({ kind: x === 'tool' ? 'tool' : 'material', part: x === 'part' || undefined })

/** Wishlist priority. Empty until you set one; it only orders things inside one project. */
export type Priority = 'high' | 'low'
export const priorityOf = (t?: Tool): Priority | undefined => (t?.later ? 'low' : t?.high ? 'high' : undefined)
export const priorityPatch = (p: Priority | undefined, t?: Tool): Pick<Tool, 'high' | 'later'> => ({ high: p === 'high' || undefined, later: p === 'low' ? true : t?.later ? (p ? false : undefined) : t?.later })
/** High first, then no priority, then low. */
export const priorityRank = (t?: Tool) => ({ high: 0, low: 2 })[priorityOf(t)!] ?? 1

/** Counted things get their number in front, "4 x exhaust bolts". */
export const countName = (name: string, n?: number) => (n && n > 1 ? `${num(n)} x ${name}` : name)

/** Lent out, or past its date: said in amber wherever the item is offered. */
export const troubleOf = (t: Tool) => (t.lentTo ? tr('Lent to {name}', { name: t.lentTo.name }) : t.useBy && t.useBy < localDay() ? tr('Out of date') : undefined)

/** Two of the same thing as one: `into` stays, `from` only fills what is empty. Quantities add up when the units match. */
export function mergedItem(from: Tool, into: Tool): Tool {
  const owned = into.state === 'owned' || from.state === 'owned'
  const sameUnit = !into.unit || !from.unit || into.unit === from.unit
  const text = into.ownedDetail || into.amount != null
  const amounts = into.amount != null
    ? { amount: from.amount != null && sameUnit ? into.amount + from.amount : into.amount, unit: into.unit ?? (from.amount != null ? from.unit : undefined) }
    : text ? {} : { amount: from.amount, unit: from.unit ?? into.unit, ownedDetail: from.ownedDetail }
  const fields = [...(into.fields ?? []), ...(from.fields ?? []).filter((f) => !into.fields?.some((x) => x.label === f.label && x.value === f.value))]
  // Two prices paid are added, or Spending would drop.
  // A price without a day isn't in Spending: it never adds itself to one that is.
  const priced = [into, from].filter((t) => t.paid != null), dated = priced.filter((t) => !t.undated), counts = dated.length ? dated : priced
  const paid = counts.length ? counts.reduce((a, t) => a + t.paid!, 0) : undefined, undated = (priced.length > 0 && !dated.length) || undefined
  // Numbers and vehicles are joined; what `into` says about one of them wins.
  const flat = (x: string) => x.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase(), numbers = [...numbersOf(into)]
  for (const n of numbersOf(from)) { const same = numbers.findIndex((x) => flat(x.number) === flat(n.number)); if (same < 0) numbers.push(n); else if (!numbers[same].make && n.make) numbers[same] = { ...numbers[same], make: n.make } }
  const listed = !!into.fits || !!from.fits, unit = into.unit ?? from.unit
  const fits = [...fitsShown(into), ...fitsShown(from).filter((f) => !fitsShown(into).some((x) => x.vehicleId === f.vehicleId)).map((f) => ({ ...f, qty: f.qty == null ? undefined : inUnit(f.qty, from.unit, unit) }))]
  const more = (from.carts ?? []).filter((c) => !into.carts?.some((x) => x.vehicleId === c.vehicleId)).map((c) => ({ ...c, qty: c.qty == null ? undefined : inUnit(c.qty, from.unit, unit) }))
  const filled = Object.fromEntries(Object.entries(into).filter(([, v]) => v != null && v !== '')) as Partial<Tool>
  const out: Tool = {
    ...from, ...filled, ...amounts, paid, undated,
    ...photoPatch([...photoIdsOf(into), ...photoIdsOf(from)]), needsDetails: into.needsDetails,
    ...(listed ? fitsPatch(fits) : { fits: undefined, vehicleId: into.vehicleId ?? from.vehicleId }), ...numbersPatch(numbers),
    id: into.id, name: into.name, kind: into.kind, part: into.part, createdAt: into.createdAt, updatedAt: into.updatedAt,
    ownedDetail: 'ownedDetail' in amounts ? amounts.ownedDetail : into.ownedDetail,
    priceEach: into.price != null ? into.priceEach : from.priceEach,
    packSize: into.packSize ?? (sameUnit ? from.packSize : undefined), seedId: into.seedId,
    state: owned ? 'owned' : into.state === 'wishlist' || from.state === 'wishlist' ? 'wishlist' : into.state, low: into.state === 'owned' ? into.low : from.state === 'owned' ? from.low : undefined, again: into.again, againQty: into.againQty, carts: into.carts,
    later: owned ? undefined : into.later, high: owned ? undefined : into.high, wishStatus: owned ? undefined : into.wishStatus,
    notes: [into.notes, from.notes].filter(Boolean).join('\n') || undefined, fields: fields.length ? fields : undefined,
  }
  // Both were asked for: the carts add up, less what is owned now.
  return more.length ? { ...out, ...cartPatch(out, [...(into.carts ?? []), ...more], unit) } : out
}

/** Where the merged item is: at one of the two places, or at both, which notes what is at the other one. */
export type MergePlace = 'into' | 'from' | 'both'
export const twoPlaces = (from: Tool, into: Tool) => !!from.where?.trim() && !!into.where?.trim() && from.where.trim().toLowerCase() !== into.where.trim().toLowerCase()
export function otherPlaceNote(from: Tool) {
  const x = from.amount != null && kindOf(from) !== 'tool' ? amountText(from.amount, from.unit) : from.ownedDetail && kindOf(from) !== 'tool' ? from.ownedDetail : '1'
  const place = from.where!.trim(), low = place[0].toLocaleLowerCase(locale()) + place.slice(1)
  // A place called "In the van" already says it.
  return /^(in|on|under|at|în|pe|sub|la)\s/i.test(place) ? `${x} ${low}` : tr('{x} in the {place}', { x, place: low })
}

/** Projects of `from` move to `into`, then `from` goes. */
export async function mergeItems(from: Tool, into: Tool, place: MergePlace = 'both') {
  const ts = new Date().toISOString()
  const merged = mergedItem(from, into)
  if (twoPlaces(from, into)) {
    if (place === 'from') merged.where = from.where
    if (place === 'both') merged.notes = [merged.notes, otherPlaceNote(from)].filter(Boolean).join('\n')
  }
  await db.transaction('rw', db.tools, db.jobs, db.photos, async () => {
    const jobs = await db.jobs.filter((j) => j.toolIds.includes(from.id) || j.parts.some((p) => p.itemId === from.id)).toArray()
    for (const j of jobs) {
      await db.jobs.update(j.id, {
        toolIds: [...new Set(j.toolIds.map((id) => (id === from.id ? into.id : id)))],
        parts: j.parts.map((p) => (p.itemId === from.id ? { ...p, itemId: into.id } : p)), updatedAt: ts,
      })
    }
    await db.tools.put({ ...merged, updatedAt: ts })
    await db.tools.delete(from.id)
  })
}

/** Everything a change to these items can touch, so Undo puts it back exactly. */
export async function snapshotItems(ids: string[]): Promise<() => Promise<void>> {
  const items = (await db.tools.bulkGet(ids)).filter((t): t is Tool => !!t)
  const photos = (await db.photos.bulkGet(items.flatMap(photoIdsOf))).filter((p) => !!p)
  const jobs = await db.jobs.toArray()
  return async () => {
    await db.transaction('rw', db.tools, db.jobs, db.photos, async () => {
      for (const id of ids) {
        const now = await db.tools.get(id)
        await db.photos.bulkDelete(photoIdsOf(now).filter((x) => !photos.some((p) => p.id === x)))
        if (now && !items.some((t) => t.id === id)) await db.tools.delete(id)
      }
      await db.tools.bulkPut(items)
      await db.photos.bulkPut(photos)
      // Only projects these items were on; anything else changed since then stays.
      const on = (j: Job) => j.toolIds.some((x) => ids.includes(x)) || j.parts.some((p) => p.itemId && ids.includes(p.itemId))
      const cur = new Map((await db.jobs.toArray()).map((j) => [j.id, j]))
      await db.jobs.bulkPut(jobs.filter((j) => on(j) || (cur.has(j.id) && on(cur.get(j.id)!))))
    })
  }
}

/**
 * Taken off the wishlist by hand. Something that isn't owned stays on its vehicles' parts lists; without one there is
 * nowhere left to keep it, and false says so. Projects' own lines are not touched.
 */
export async function offWishlist(t: Tool): Promise<boolean> {
  const ts = new Date().toISOString()
  if (t.state === 'owned') await db.tools.update(t.id, { ...cartOff, again: false, updatedAt: ts })
  else if (t.fits?.length) await db.tools.update(t.id, { state: 'listed', ...cartOff, ownedDetail: undefined, high: undefined, wishStatus: undefined, updatedAt: ts })
  else return false
  return true
}

/** Something you already had: no price, no date, nothing in Spending. Buying is the tick on the Wishlist. */
export async function moveItem(t: Tool, to: 'owned' | 'wishlist') {
  const ts = new Date().toISOString(), material = kindOf(t) === 'material'
  if (to === 'owned') {
    const got = material ? parseAmount(t.ownedDetail) : undefined
    await db.tools.update(t.id, { state: 'owned', low: false, ...cartOff, later: undefined, wishStatus: undefined, updatedAt: ts, ...(got ? { amount: got.amount, unit: got.unit ?? t.unit, ownedDetail: undefined } : {}) })
  } else {
    // Older stock has one price for all of it; on the wishlist it is for one.
    const whole = tracked(t) && perUnit(t) && !t.priceEach && t.price != null && t.amount! > 1
    await db.tools.update(t.id, { ...(whole ? { price: Number((t.price! / t.amount!).toFixed(2)), priceEach: true } : {}), state: 'wishlist', low: false, ...cartOff, needsDetails: undefined, later: false, updatedAt: ts, ...(material && t.amount != null ? { ownedDetail: amountPlain(t.amount, t.unit), amount: undefined } : {}) })
  }
}

/** One line on the shopping list (Kit > Shopping). */
export interface ShopLine { key: string; name: string; sub: string; price?: number; qty: number; item?: Tool; job?: Job; partId?: string; short?: number; low?: boolean; maybe?: boolean; /** also needed on this project, where it is the same one thing */ also?: Job; section: 'tool' | 'material'
  /** Set when price × qty isn't the sum: projects at different prices. */ total?: number
  /** More than one project needs it: each one's part. One tick buys all of them. */ shares?: Share[] }

/** One project's part of something being bought. */
export interface Share { job: Job; part?: JobPart; qty: number; cost?: number }
export interface Plan { shares: Share[]; /** what the parts list asks for on top of the projects: no project pays for it */ spare?: { qty: number; cost?: number }; /** how much gets bought */ amount: number; cost?: number }

export const lineTotal = (l: ShopLine) => l.total ?? (l.price == null ? undefined : Number((l.price * l.qty).toFixed(2)))

/** Splits money by weight, to the penny; the last one takes the rounding. */
function split(total: number, weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0) || 1
  let left = Math.round(total * 100)
  return weights.map((w, i) => { const x = i === weights.length - 1 ? left : Math.round((total * 100 * w) / sum); left -= x; return x / 100 })
}

/**
 * Everything one tick of an item buys, project by project: stock you count, what all of them are short of; a material
 * or part still on the wishlist, every project's line. Of a tool you own, what the ticked project is short of. A tool on
 * the wishlist is bought once, so it has no plan.
 */
/** The number on a wishlist item counted one by one, "6 pcs", or how many of a tool: the price beside it is for one. */
export const wantedCount = (t: Tool) => {
  if (t.state !== 'owned' && kindOf(t) === 'tool') return t.amount ?? 0
  const got = t.state !== 'owned' && kindOf(t) === 'material' && !measured(t) ? parseAmount(t.ownedDetail) : undefined
  return got && !isMeasure(got.unit) ? got.amount : 0
}

/** A line of counted stock has one price per pack, or one for everything it is short of. */
const linePrice = (t: Tool, price: number | undefined, amount: number) => (price == null || t.packSize ? price : Number(stockCost(t, price, amount).toFixed(2)))

export function planBuy(item: Tool, tools: Tool[], jobs: Job[], vehicles: Vehicle[], ticked?: Job): Plan | undefined {
  if (kindOf(item) !== 'material') {
    const stock = item.state === 'owned' ? stockPlan(jobs, tools, vehicles) : undefined, s = stock?.short.get(item.id)
    const job = s?.jobs.find((j) => j.id === ticked?.id) ?? s?.jobs[0], part = job?.parts.find((p) => p.itemId === item.id && stock!.byPart.get(p.id)?.short)
    if (!job || !part) return undefined
    const qty = stock!.byPart.get(part.id)!.short, each = part.price ?? priceOf(item), cost = each == null ? undefined : Number((each * qty).toFixed(2))
    return { shares: [{ job, part, qty, cost }], amount: qty, cost }
  }
  const known = (shares: { cost?: number }[]) => (shares.some((x) => x.cost != null) ? Number(shares.reduce((a, x) => a + (x.cost ?? 0), 0).toFixed(2)) : undefined)
  if (tracked(item)) {
    const stock = stockPlan(jobs, tools, vehicles), s = stock.short.get(item.id)
    if (!s) return undefined
    const shares: Share[] = s.jobs.filter((j, i) => s.jobs.indexOf(j) === i).map((job) => {
      const mine = job.parts.filter((p) => p.itemId === item.id && stock.byPart.get(p.id)?.short)
      return { job, part: mine[0], qty: mine.reduce((a, p) => a + stock.byPart.get(p.id)!.short, 0) }
    })
    // Asked for by a cart as well: never twice for one vehicle.
    const all = Math.max(s.amount, askedFor(item, jobs, vehicles)), spare: Plan['spare'] = all > s.amount ? { qty: Number((all - s.amount).toFixed(3)) } : undefined
    const packs = item.packSize ? Math.ceil(all / item.packSize) : 1
    const each = priceOf(item) ?? shares.find((x) => x.part?.price != null)?.part!.price
    if (each != null) split(stockCost(item, each, all), [...shares, ...(spare ? [spare] : [])].map((x) => x.qty)).forEach((cost, i) => { (shares[i] ?? spare!).cost = cost })
    return { shares, spare, amount: item.packSize ? packs * item.packSize : all, cost: known([...shares, ...(spare ? [spare] : [])]) }
  }
  if (item.state === 'owned') return undefined
  const need = jobs.filter((j) => !finished(j)).sort(jobOrder).flatMap((job): Share[] => {
    const part = job.parts.find((p) => p.itemId === item.id && !p.bought)
    if (!part && !job.toolIds.includes(item.id)) return []
    const qty = part?.qty ?? 1, each = part?.price ?? priceOf(item)
    return [{ job, part, qty, cost: each == null ? undefined : Number((each * (measured(item) ? 1 : qty)).toFixed(2)) }]
  })
  // One tick buys it for every project that says it needs it, a paused one too, so the line is all of them.
  const shares = need
  if (!shares.length) return undefined
  // What the projects need is the amount: the item's own number only counts without a project, or when a cart on a parts
  // list asked for more. A measured thing has one price for all of it, so there the extra costs nothing by itself.
  const sum = shares.reduce((a, x) => a + x.qty, 0), more = askedWith(item, shares) - sum, own = priceOf(item)
  const spare = more > 0 ? { qty: Number(more.toFixed(3)), cost: own == null || measured(item) ? undefined : Number((own * more).toFixed(2)) } : undefined
  return { shares, spare, amount: sum + (spare?.qty ?? 0), cost: known([...shares, ...(spare ? [spare] : [])]) }
}

/**
 * Mark (QA CH16/AN12): the ONE shopping list. Kit > Shopping and Spending's "Shopping list" both use this,
 * so their totals always agree. Lines marked maybe are "Maybe someday" and never count in the total.
 */
/** Bought, or already used up by this project: nothing left to get for this line. */
export const settled = (p: JobPart) => p.bought || typeof p.used === 'number'
export function buyLines(tools: Tool[], jobs: Job[], vehicles: Vehicle[]): ShopLine[] {
  const open = jobs.filter((j) => counts(j, vehicles))
  const stock = stockPlan(jobs, tools, vehicles)
  const vName = (id?: string) => vehicles.find((v) => v.id === id)?.nickname
  const forJob = (j?: Job) => (j ? `For ${[vName(j.vehicleId), j.title].filter(Boolean).join(': ')}` : '')
  const jobFor = new Map<string, Job>()
  for (const j of open) { for (const id of j.toolIds) if (!jobFor.has(id)) jobFor.set(id, j); for (const p of j.parts) if (p.itemId && !settled(p) && !jobFor.has(p.itemId)) jobFor.set(p.itemId, j) }
  const out: ShopLine[] = []
  const linked = (t: Tool) => jobs.filter((x) => !finished(x) && (x.toolIds.includes(t.id) || x.parts.some((p) => p.itemId === t.id && !settled(p))))
  for (const t of tools) {
    const section = kindOf(t)
    const short = stock.short.get(t.id)
    if (pooled(t) && short) {
      // Pack size (optional): "2 × 5 L" instead of "3 L more"; the usual price is per pack.
      const packs = t.packSize ? Math.ceil(short.amount / t.packSize) : 1
      out.push({ key: t.id, name: t.name, item: t, section, qty: packs, short: t.packSize ? packs * t.packSize : short.amount, job: short.jobs[0],
        sub: `${t.packSize ? `${packs} × ${amountText(t.packSize, t.unit)} (short ${amountText(short.amount, t.unit)})` : tr('{x} more', { x: amountText(short.amount, t.unit) })} · ${short.jobs.map((j) => j.title).join(', ')}`, price: linePrice(t, (ownTool(t) ? undefined : priceOf(t)) ?? short.jobs[0].parts.find((p) => p.itemId === t.id && !settled(p))?.price ?? priceOf(t), short.amount) }) // usual price, as a rough figure
      continue
    }
    if (t.state === 'owned') {
      const asked = tracked(t) && cartQty(t) ? askedFor(t, jobs, vehicles) : undefined
      if (asked) {
        const packs = t.packSize ? Math.ceil(asked / t.packSize) : 1, short = t.packSize ? packs * t.packSize : asked
        out.push({ key: t.id, name: t.name, item: t, section, qty: packs, short, low: t.low || undefined, price: linePrice(t, priceOf(t), asked), sub: [tr('{x} more', { x: amountText(short, t.unit) }), shopOf(t)].filter(Boolean).join(' · ') })
      } else if (wantedAgain(t)) out.push({ key: t.id, name: t.name, item: t, section, qty: 1, low: t.low || undefined, price: priceOf(t) ?? t.paid, sub: [t.low && tr('Running low'), shopOf(t)].filter(Boolean).join(' · ') })
      continue
    }
    if (tracked(t) && jobFor.has(t.id)) continue // an open job needs it and there is enough on hand
    // QA U3: Maybe later = set aside, or only wanted by ideas / paused jobs. "Move to Shopping" sets later = false.
    const wantedBy = jobs.filter((x) => x.toolIds.includes(t.id) || x.parts.some((p) => p.itemId === t.id && !settled(p)))
    // On a vehicle's parts list only, and no open project asks for it.
    if (t.state === 'listed' && !linked(t).length) continue
    if (t.later !== false && (t.later || (wantedBy.length && !wantedBy.some((x) => counts(x, vehicles))))) {
      const lj = linked(t)[0]
      const lp = lj?.parts.find((p) => p.itemId === t.id && !settled(p))
      out.push({ key: t.id, name: t.name, item: t, section, qty: lp?.qty && !measured(t) ? lp.qty : 1, price: lp?.price ?? priceOf(t), maybe: true, job: lj, partId: lp?.id,
        sub: wantedBy.length ? tr('For {x}', { x: wantedBy.map((x) => [vName(x.vehicleId), x.title].filter(Boolean).join(': ')).join(', ') }) : shopOf(t) ?? tr('Maybe someday') })
      continue
    }
    const lineIn = (x?: Job) => x?.parts.find((p) => p.itemId === t.id && !settled(p))
    let j = jobFor.get(t.id) ?? linked(t)[0]
    // One tool does for all its projects, so the one that needs the most of them says how many.
    if (section === 'tool' && j) for (const x of linked(t).sort(jobOrder)) if ((lineIn(x)?.qty ?? 1) > (lineIn(j)?.qty ?? 1)) j = x
    const part = lineIn(j)
    out.push({ key: t.id, name: t.name, item: t, section, job: j, partId: part?.id, price: part?.price ?? priceOf(t), qty: part?.qty && !measured(t) ? part.qty : 1,
      sub: [forJob(j), shopOf(t)].filter(Boolean).join(' · ') || tr('Need to get') })
  }
  // Picture garage: a waiting or later project's own lines show too, marked maybe so Spending's total is unchanged.
  for (const j of jobs.filter((x) => !finished(x))) for (const p of j.parts) {
    // An item that was deleted since is no item: the line stands for itself again.
    if (settled(p) || tools.some((t) => t.id === p.itemId)) continue
    out.push({ key: `${j.id}-${p.id}`, name: p.name, job: j, partId: p.id, price: p.price, qty: p.qty ?? 1, section: 'material', sub: forJob(j), maybe: !counts(j, vehicles) || undefined })
  }
  // A thing several projects need is one line with everything to buy.
  return out.map((l) => {
    const plan = l.item && planBuy(l.item, tools, jobs, vehicles, l.maybe ? l.job : undefined)
    if (!plan || (plan.shares.length < 2 && !plan.spare)) {
      const wanted = l.item && l.short == null && !l.job ? wantedCount(l.item) : 0
      return wanted > l.qty ? { ...l, qty: wanted } : l
    }
    const first = plan.shares[0]
    return { ...l, job: first.job, partId: first.part?.id, shares: plan.shares, total: plan.cost,
      ...(l.short != null ? { short: plan.amount } : measured(l.item) ? { qty: 1, price: plan.cost } : { qty: plan.amount, price: plan.cost == null ? undefined : plan.cost / plan.amount }) }
  })
}

/**
 * A thing two projects need is one line in buyLines. By project it shows under each of them, marked with the other one,
 * so every project's lines add up to what its own page says. Ticking either buys it once.
 */
export function linesByProject(lines: ShopLine[], tools: Tool[], jobs: Job[], vehicles: Vehicle[]): ShopLine[] {
  const stock = stockPlan(jobs, tools, vehicles)
  // Stock you count: each project shows what it is short of itself, at its own cost, not what all of them need together.
  const share = (n: Need) => { const pack = n.item!.packSize, short = n.stock!.short, packs = pack ? Math.ceil(short / pack) : 1; return { qty: packs, short: pack ? packs * pack : short } }
  const out = lines.flatMap((l): ShopLine[] => {
    if (!l.shares) return [l]
    const all = amountText(l.short ?? l.qty, l.item?.unit)
    return l.shares.map((x, i) => ({ ...l, key: i ? `${l.key}-${x.job.id}` : l.key, job: x.job, partId: x.part?.id, all,
      qty: l.short != null || measured(l.item) ? 1 : x.qty, short: l.short != null ? x.qty : undefined, total: x.cost,
      price: x.cost == null ? undefined : l.short != null || measured(l.item) ? x.cost : x.cost / x.qty, also: i ? l.shares![0].job : undefined }))
  }).map((l) => {
    if (l.shares) return l
    const n = l.short != null && l.job && needsOf(l.job, tools, stock).find((x) => x.item?.id === l.item?.id && x.stock?.short)
    return n ? { ...l, ...share(n), price: linePrice(n.item!, n.price, n.stock!.short) ?? l.price } : l
  })
  for (const j of jobs) {
    if (finished(j)) continue
    for (const n of needsOf(j, tools, stock)) {
      if (n.have || !n.item || out.some((l) => l.item?.id === n.item!.id && (l.shares || l.job?.id === j.id))) continue
      const base = lines.find((l) => l.item?.id === n.item!.id)
      if (base) out.push({ ...base, key: `${base.key}-${j.id}`, job: j, partId: n.part?.id, price: n.stock?.short ? linePrice(n.item, n.price, n.stock.short) : n.price, qty: pooled(n.item) ? base.qty : n.qty, short: base.short, ...(n.stock?.short ? share(n) : {}), also: base.job })
    }
  }
  return out
}

/** Total of the lines that count (not Maybe someday): price × qty; lines without a price add nothing. */
export const shoppingTotal = (lines: ShopLine[]) => lines.filter((l) => !l.maybe).reduce((s, l) => s + (lineTotal(l) ?? 0), 0)

// ---------- Picture garage: My stuff and To buy ----------

export const finished = (j: Job) => j.status === 'Done' || j.status === 'Sent to a shop' || j.status === 'Dropped'

/**
 * A bought line's price is what was paid for the whole line, so it is never multiplied by qty (Spending counts it the same way).
 * Until it is bought, price is for one.
 */
export const paidFor = (parts: JobPart[]) => parts.reduce((s, p) => s + (p.bought ? p.price ?? 0 : 0), 0)
/** Spent on a project: bought parts, what a garage charged, and costs from Spending that were put on it. */
export const jobSpent = (j: Job, costs: ExtraSpend[] = []) => paidFor(j.parts) + (j.shopCost ?? 0) + costs.reduce((s, c) => s + (c.projectId === j.id ? c.amount : 0), 0)
/** How many times something was bought for a project: its items, also those without a price, and its expenses. Labour isn't a purchase. */
export const purchasesOf = (j: Job, costs: ExtraSpend[]) => j.parts.filter((p) => p.bought || p.unpaid).length + costs.filter((c) => c.projectId === j.id && c.kind !== 'Garage work').length
/** "3 purchases and labour": all the lines its Spending has. */
export function purchasesText(j: Job, costs: ExtraSpend[]) {
  const n = purchasesOf(j, costs), labour = j.shopCost != null || costs.some((c) => c.projectId === j.id && c.kind === 'Garage work')
  return !labour ? tr('{n} purchases', { n }) : n ? tr('{n} purchases and labour', { n }) : tr('Garage work')
}
/** Still to pay for these To buy lines. */
export const linesToGo = (lines: ShopLine[]) => lines.reduce((s, l) => s + (lineTotal(l) ?? 0), 0)

/** "2 L", "1.5", "3 sheets" → number and unit. Words ("Half a can") stay as text. */
export function parseAmount(text?: string): { amount: number; unit?: string } | undefined {
  const m = text?.trim().match(/^(\d+(?:[.,]\d+)?)\s*(\p{L}{0,14})$/u)
  return m ? { amount: Number(m[1].replace(',', '.')), unit: (m[2] === tr('pcs') ? 'pcs' : m[2]) || undefined } : undefined
}

export type Undo = () => Promise<void>
/** The Undo of a tick, with what it bought, so the message can say it and the numbers can be corrected. */
export type Ticked = Undo & { itemId?: string; amount: number; total?: number; needs: { title: string; qty: number }[] }

/** Puts back these projects and items as they were, and the costs too. */
export async function keeper() {
  const jobs = await db.jobs.toArray(), tools = await db.tools.toArray()
  const spends = await db.spends.toArray()
  return async (): Promise<void> => {
    await db.transaction('rw', db.jobs, db.tools, db.spends, async () => {
      const nowJobs = new Map((await db.jobs.toArray()).map((j) => [j.id, j]))
      // Taken out and added, not written over: the hooks in db.ts would treat it as an edit and drop a project's place.
      const changed = jobs.filter((j) => JSON.stringify(nowJobs.get(j.id)) !== JSON.stringify(j))
      await db.jobs.bulkDelete(changed.map((j) => j.id)); await db.jobs.bulkAdd(changed)
      const had = new Set(tools.map((t) => t.id)), nowTools = new Map((await db.tools.toArray()).map((t) => [t.id, t]))
      await db.tools.bulkPut(tools.filter((t) => JSON.stringify(nowTools.get(t.id)) !== JSON.stringify(t)))
      await db.tools.bulkDelete([...nowTools.keys()].filter((id) => !had.has(id)))
      const nowSpends = new Map((await db.spends.toArray()).map((x) => [x.id, x])), hadSpends = new Set(spends.map((x) => x.id))
      await db.spends.bulkPut(spends.filter((x) => JSON.stringify(nowSpends.get(x.id)) !== JSON.stringify(x)))
      await db.spends.bulkDelete([...nowSpends.keys()].filter((k) => !hadSpends.has(k)))
    })
  }
}

const addSpend = (item: Tool, amount: number, job?: Job, buyId?: string, buyQty?: number, day = localDay()) => {
  const ts = new Date().toISOString()
  return db.spends.add({ id: newId(), day, buyQty, amount, kind: kindOf(item) === 'tool' ? 'Tools' : 'Parts', label: item.name, itemId: item.id, buyId, vehicleId: job?.vehicleId ?? costVehicle(item), projectId: job?.id, createdAt: ts, updatedAt: ts })
}

/** Change some lines of a project, read fresh. */
async function setParts(jobId: string, change: (p: JobPart) => JobPart) {
  const j = await db.jobs.get(jobId)
  if (j) await db.jobs.update(jobId, { parts: j.parts.map(change), updatedAt: new Date().toISOString() })
}

function itemFrom(line: JobPart, job: Job): Tool {
  const type = (line as { kind?: ItemType }).kind ?? 'material', ts = new Date().toISOString()
  // A part goes on the vehicle's list, and the project's need is what puts it on the wishlist.
  const list = type === 'part' && !!job.vehicleId
  // A line whose item was deleted remembers its category and unit (deleteItem).
  const was = line as { categoryId?: string; unit?: string }
  return { id: newId(), name: line.name, ...typePatch(type), categoryId: was.categoryId ?? '', ...(was.unit ? { unit: was.unit } : {}), state: list ? 'listed' : 'wishlist', price: line.price, url: line.url, vehicleId: type === 'tool' ? undefined : job.vehicleId, ...(list ? fitsPatch([{ vehicleId: job.vehicleId! }]) : {}), createdAt: ts, updatedAt: ts }
}
/** A bought line whose item is no longer in the inventory. Only true when the item isn't found: check that first. */
export const wasDeleted = (p: JobPart | undefined) => !!p?.bought && !!p.itemId
/** A project's own line opened as an item: from then on it is one. Nothing about the project or its cost changes. */
export async function itemOfLine(jobId: string, partId: string): Promise<string | undefined> {
  return db.transaction('rw', db.tools, db.jobs, async () => {
    const job = await db.jobs.get(jobId), line = job?.parts.find((p) => p.id === partId)
    if (!job || !line || (line.itemId && (await db.tools.get(line.itemId)))) return line?.itemId
    // Bought, and its item was deleted since: looking at the line doesn't bring it back.
    if (wasDeleted(line)) return undefined
    const made = itemFrom(line, job)
    await db.tools.add(line.bought ? { ...made, state: 'owned', boughtAt: undefined } : made)
    await setParts(jobId, (p) => (p.id === partId ? { ...p, itemId: made.id } : p))
    return made.id
  })
}

/**
 * Unticking a bought line whose item was deleted, or that never had one. It is a real item again straight away, so it is
 * found when adding it elsewhere. It gets its old id back: another project that bought it too still points to that.
 * The price was for all of them and is for one again.
 */
export async function unbuyLine(jobId: string, partId: string): Promise<Undo> {
  const undo = await keeper()
  await db.transaction('rw', db.tools, db.jobs, db.bin, async () => {
    const job = await db.jobs.get(jobId), was = job?.parts.find((p) => p.id === partId)
    if (!job || !was) return
    const each = was.price != null && (was.qty ?? 1) > 1 ? Number((was.price / was.qty!).toFixed(2)) : was.price
    // The deleted item, if it is still in Recently deleted, gives back its category and unit.
    const gone = was.itemId ? (await db.bin.toArray()).flatMap((b) => b.rows).find((r) => r.table === 'tools' && (r.value as Tool).id === was.itemId)?.value as Tool | undefined : undefined
    const keep = gone ? { categoryId: gone.categoryId, ...(gone.unit ? { unit: gone.unit } : {}), ...(gone.packSize ? { packSize: gone.packSize } : {}) } : {}
    const made = { ...itemFrom({ ...was, price: each }, job), ...keep, ...(was.itemId ? { id: was.itemId } : {}) }
    if (!(await db.tools.get(made.id))) await db.tools.add(perUnit(made) ? { ...made, priceEach: true } : made)
    // Another project's part of the same purchase stays bought: the purchase is that much smaller now.
    if (was.buyId) for (const x of await db.jobs.filter((y) => y.id !== jobId && y.parts.some((p) => p.buyId === was.buyId && p.buyQty != null)).toArray())
      await db.jobs.update(x.id, { parts: x.parts.map((p) => (p.buyId === was.buyId && p.buyQty != null ? { ...p, buyQty: Math.max(p.qty ?? 1, p.buyQty - (was.qty ?? 1)) } : p)) })
    await setParts(jobId, (p) => (p.id === partId ? { ...p, itemId: made.id, bought: false, boughtAt: undefined, buyId: undefined, buyQty: undefined, price: each } : p))
  })
  return undo
}

/** The price of a line bought without one, typed later on the project. */
export async function priceLine(jobId: string, partId: string, total: number): Promise<Undo> {
  const undo = await keeper()
  const job = await db.jobs.get(jobId), line = job?.parts.find((p) => p.id === partId)
  if (!job || !line) return undo
  if (line.bought) await setParts(jobId, (p) => (p.id === partId ? { ...p, price: total } : p))
  else {
    const item = line.itemId ? await db.tools.get(line.itemId) : undefined
    if (item) await addSpend(item, total, job, line.buyId, line.buyQty, line.boughtAt)
    await setParts(jobId, (p) => (p.id === partId ? { ...p, unpaid: undefined, boughtAt: undefined } : p))
  }
  return undo
}

/**
 * Tick on the Wishlist, or "Mark as bought" on a project: the item moves to Owned in the full amount every project
 * needs, and each project gets its own share of the cost. `paid` is the total typed; null = not said; left out =
 * the prices already known. `bought` is how much, when it isn't what was needed: the rest stays on the wishlist.
 */
export async function tickLine(l: ShopLine, paid?: number | null, bought?: number): Promise<Ticked> {
  const undo = Object.assign(await keeper(), { amount: l.short ?? l.qty, needs: [] as Ticked['needs'] }) as Ticked
  const job = l.job ? await db.jobs.get(l.job.id) : undefined
  let item = l.item ? await db.tools.get(l.item.id) : undefined
  const ts = new Date().toISOString()
  const line = job?.parts.find((p) => p.id === l.partId)
  // A project's line with no item behind it gets one now, so it shows in Owned.
  if (!item && job && line) {
    item = itemFrom(line, job)
    await db.tools.add(item)
    await setParts(job.id, (p) => (p.id === line.id ? { ...p, itemId: item!.id } : p))
  }
  if (!item) return undo
  undo.itemId = item.id
  const [tools, jobs, vehicles] = await Promise.all([db.tools.toArray(), db.jobs.toArray(), db.vehicles.toArray()])
  const plan = planBuy(item, tools, jobs, vehicles, job)
  const got = item.state !== 'owned' && kindOf(item) === 'material' ? parseAmount(item.ownedDetail) : undefined
  const fresh = jobs.find((j) => j.id === job?.id)
  const own = fresh?.parts.find((p) => p.id === l.partId) ?? (line && fresh?.parts.find((p) => p.id === line.id))
  // An old tool link has no line to hold the price, so it gets one; otherwise it would count under "No project".
  const linkOnly = !!fresh && !own && item.state !== 'owned' && fresh.toolIds.includes(item.id)
  const single = l.price == null ? undefined : Number((l.price * l.qty).toFixed(2))
  let shares: Share[] = plan?.shares ?? (fresh && !l.short && (own || linkOnly) ? [{ job: fresh, part: own, qty: own?.qty ?? l.qty, cost: single }] : [])
  const needed = plan?.amount ?? (shares.length ? shares.reduce((a, x) => a + x.qty, 0) : undefined)
  undo.needs = shares.map((x) => ({ title: x.job.title, qty: x.qty }))
  const material = kindOf(item) === 'material'
  // Stock you count, or less than the projects need: the item holds the amount and the projects stay short of the rest.
  const topUp = !material && item.state === 'owned' && !!plan
  const stock = topUp || (material && ((tracked(item) && !!plan) || (bought != null && needed != null && bought < needed)))
  const buyId = newId()
  let spare = plan?.spare
  if (stock && bought != null && needed != null && bought < needed) {
    // Fill the projects in order; a project that gets nothing pays nothing.
    let left = bought
    shares = shares.map((x) => { const qty = Math.min(x.qty, left); left -= qty; return { ...x, qty, cost: x.cost == null ? undefined : x.cost * (qty / x.qty) } }).filter((x) => x.qty > 0)
    if (spare) { const qty = Math.min(spare.qty, left); spare = qty > 0 ? { qty, cost: spare.cost == null ? undefined : spare.cost * (qty / spare.qty) } : undefined }
  }
  /** Who pays: the projects, and last what the parts list wanted on top. */
  const payers = [...shares, ...(spare ? [spare] : [])]
  /** The total for this tick, spread over the projects by what each would have cost, or by amount. */
  const spread = (total: number) => split(total, payers.map((x) => (payers.every((y) => y.cost) && bought == null ? x.cost! : x.qty)))
  const costs: (number | undefined)[] = paid === null ? payers.map(() => undefined) : paid != null ? spread(paid) : payers.map((x) => x.cost == null ? undefined : Number(x.cost.toFixed(2)))
  const known = { state: 'owned' as const, low: false, ...cartOff, later: undefined, wishStatus: undefined, updatedAt: ts }
  const sum = () => (costs.some((c) => c != null) ? Number(costs.reduce((a: number, c) => a + (c ?? 0), 0).toFixed(2)) : undefined)

  if (stock) {
    const amount = bought ?? plan!.amount
    if (topUp) await db.tools.update(item.id, { ...known, amount: onHand(item) + amount })
    else await db.tools.update(item.id, { ...known, amount: (item.amount ?? got?.amount ?? 0) + amount, unit: item.unit ?? got?.unit ?? 'pcs', trackAmount: undefined, ownedDetail: undefined, ...stillEach(item) })
    for (const [i, x] of shares.entries()) {
      if (costs[i] != null) await addSpend(item, costs[i]!, x.job, buyId, amount)
      else if (x.part) await setParts(x.job.id, (p) => (p.id === x.part!.id ? { ...p, unpaid: x.qty, boughtAt: localDay(), buyId, buyQty: amount } : p))
    }
    if (spare && costs.at(-1) != null) await addSpend(item, costs.at(-1)!, undefined, buyId, amount)
    undo.amount = amount
    undo.total = sum()
  } else if (shares.length) {
    // As many as the line says. An older line of a measured thing may not say how much: then the item does.
    const all = bought ?? (measured(item) && shares.some((x) => x.part?.qty == null) ? Math.max(needed!, got?.amount ?? 0) : needed!)
    for (const [i, x] of shares.entries()) {
      const patch = { bought: true, boughtAt: localDay(), price: costs[i], itemId: item.id, buyId, buyQty: all }
      if (x.part) await setParts(x.job.id, (p) => (p.id === x.part!.id ? { ...p, ...patch } : p))
      else {
        const j = (await db.jobs.get(x.job.id))!
        await db.jobs.update(j.id, { parts: [...j.parts, { id: newId(), name: item.name, url: item.url, qty: x.qty, ...patch }], toolIds: j.toolIds.filter((t) => t !== item!.id), updatedAt: ts })
      }
    }
    if (spare && costs.at(-1) != null) await addSpend(item, costs.at(-1)!, undefined, buyId, all)
    // How many were bought is kept, so Owned says so. Words like "Half a can" stay as they are.
    const many = all
    const count = !material ? (many > 1 ? { amount: many } : {}) : item.trackAmount === false ? {}
      : item.amount != null ? { amount: item.amount + many }
      : !item.ownedDetail || got ? { amount: many, unit: item.unit ?? got?.unit ?? 'pcs', ownedDetail: undefined } : {}
    await db.tools.update(item.id, { ...known, ...count, ...stillEach(item) })
    undo.amount = many
    undo.total = sum()
  } else {
    const total = paid === null ? undefined : paid ?? single
    const empty = material && item.amount != null && item.amount <= 0
    const more = bought ?? l.short ?? got?.amount ?? ((item.low || empty) && item.amount != null ? item.packSize ?? (empty && !measured(item) ? 1 : undefined) : undefined)
    // Bought again, but not said how much of a measured thing: the old "none" goes.
    if (empty && more == null) await db.tools.update(item.id, { amount: undefined })
    await buyItem(empty && more == null ? { ...item, amount: undefined } : item, total, more, fresh)
    if (got) await db.tools.update(item.id, { unit: got.unit ?? item.unit, ownedDetail: undefined })
    await db.tools.update(item.id, stillEach(item))
    await db.spends.filter((x) => x.itemId === item!.id && !x.buyId && x.createdAt >= ts).modify({ buyId, buyQty: more })
    undo.amount = more ?? (material ? 1 : l.qty)
    undo.total = total
  }
  await db.tools.update(item.id, { cartsBought: item.carts?.length ? { buyId, was: { ...cartFields(item), amount: item.amount } } : undefined })
  if (item.carts?.length) await costPerCart(item, buyId, cartShares(item, jobs, vehicles))
  return undo
}
/** What no project paid for counts for the vehicles whose carts asked for it, by how much each was short of. */
async function costPerCart(item: Tool, buyId: string, carts: Cart[]) {
  const row = await db.spends.filter((x) => x.itemId === item.id && x.buyId === buyId && !x.projectId).first(), who = carts.filter((c) => c.qty !== 0)
  // More was typed on the wishlist than the carts asked for: that part is for the first vehicle it fits.
  const over = item.state === 'wishlist' ? (parseAmount(item.ownedDetail)?.amount ?? 0) - cartSum(item.carts) : 0, first = who.find((c) => c.vehicleId === item.vehicleId)
  if (over > 0 && first?.qty != null) first.qty += over
  else if (over > 0 && item.vehicleId && !first) who.push({ vehicleId: item.vehicleId, qty: over })
  if (!row || !who.length) return
  const costs = split(row.amount, who.map((c) => c.qty ?? 1))
  await db.spends.update(row.id, { amount: costs[0], vehicleId: who[0].vehicleId })
  await db.spends.bulkAdd(who.slice(1).map((c, i) => ({ ...row, id: newId(), amount: costs[i + 1], vehicleId: c.vehicleId })))
}

/**
 * The last time money went on this item: the whole purchase, with every project's share. A change or a refund goes
 * to all of them.
 */
export interface Purchase { id: string; amount: number; day: string; /** there was another purchase before this one */ earlier: boolean; /** how much was bought */ qty?: number; /** Corrects how much was bought. */ setQty: (qty: number) => Promise<void>; /** what `jobId` paid of it, when others paid too */ share?: number
  /** Corrects what was paid. */ set: (total: number) => Promise<Undo>; /** Corrects the day. */ setDay: (day: string) => Promise<Undo>; /** Takes it out of Spending. `keepLine`: the item goes back on the wishlist. */ take: (keepLine: boolean) => Promise<Undo> }

/** One project's share of a purchase, wherever it is written down. */
interface Entry { buyId?: string; day: string; at: string; amount: number; qty: number; jobId?: string; spend?: ExtraSpend; line?: { job: Job; part: JobPart }; tool?: boolean }

async function entriesOf(item: Tool): Promise<Entry[]> {
  const [spends, jobs] = await Promise.all([db.spends.toArray(), db.jobs.toArray()])
  const out: Entry[] = []
  // Older purchases didn't note the item: the same name under Parts is it.
  const mine = spends.filter((x) => x.itemId === item.id || (!x.itemId && x.kind === 'Parts' && x.label === item.name)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  // Without a buy id, lines written within two seconds of each other are one tick.
  let group = '', last = 0
  for (const x of mine) {
    const at = Date.parse(x.createdAt)
    if (!x.buyId && !(at - last < 2000)) group = `s:${x.id}`
    if (!x.buyId) last = at
    out.push({ buyId: x.buyId ?? group, day: x.day, at: x.createdAt, amount: x.amount, qty: 1, jobId: x.projectId, spend: x })
  }
  for (const j of jobs) for (const p of j.parts) {
    if (p.itemId !== item.id || !(p.bought || p.unpaid)) continue
    const day = p.boughtAt ?? (j.doneAt ?? j.createdAt).slice(0, 10)
    // A tool or new material bought once marks every project's line on the same day.
    out.push({ buyId: p.buyId ?? `l:${day}`, day, at: j.updatedAt, amount: p.bought ? p.price ?? 0 : 0, qty: p.unpaid ?? p.qty ?? 1, jobId: j.id, line: { job: j, part: p } })
  }
  if (item.paid != null) {
    const day = (item.boughtAt ?? item.createdAt).slice(0, 10)
    out.push({ buyId: 'tool', day, at: item.boughtAt ?? item.createdAt, amount: item.paid, qty: 1, tool: true })
  }
  return out
}

export async function lastPurchase(item: Tool, jobId?: string): Promise<Purchase | undefined> {
  const groups = new Map<string, Entry[]>()
  for (const e of await entriesOf(item)) groups.set(e.buyId!, [...(groups.get(e.buyId!) ?? []), e])
  const newest = (g: Entry[]) => g.map((e) => `${e.day} ${e.at}`).sort().at(-1)!
  const g = [...groups.values()].filter((x) => !jobId || x.some((e) => e.jobId === jobId)).sort((a, b) => newest(b).localeCompare(newest(a)))[0]
  if (!g) return undefined
  const sum = (list: Entry[]) => Number(list.reduce((a, e) => a + e.amount, 0).toFixed(2))
  const restore = keeper
  return {
    // A price without a day has none to show.
    id: g[0].buyId!, amount: sum(g), day: g[0].tool && item.undated ? '' : g[0].day, earlier: groups.size > 1, qty: g[0].spend?.buyQty ?? g[0].line?.part.buyQty, share: jobId && g.some((e) => e.jobId !== jobId) ? sum(g.filter((e) => e.jobId === jobId)) : undefined,
    async set(total) {
      const undo = await restore()
      // In the proportion already paid; by amount when nobody has paid yet.
      const paid = g.every((e) => e.amount > 0)
      const parts = split(total, g.map((e) => (paid ? e.amount : e.qty)))
      for (const [i, e] of g.entries()) {
        if (e.spend) await db.spends.update(e.spend.id, { amount: parts[i] })
        else if (e.tool) await db.tools.update(item.id, { paid: parts[i] })
        else if (e.line!.part.bought) await setParts(e.line!.job.id, (p) => (p.id === e.line!.part.id ? { ...p, price: parts[i] } : p))
        else {
          await addSpend(item, parts[i], e.line!.job, e.buyId, e.line!.part.buyQty, e.line!.part.boughtAt)
          await setParts(e.line!.job.id, (p) => (p.id === e.line!.part.id ? { ...p, unpaid: undefined, boughtAt: undefined } : p))
        }
      }
      return undo
    },
    async setQty(buyQty) {
      for (const e of g) {
        if (e.spend) await db.spends.update(e.spend.id, { buyQty })
        else if (e.line) await setParts(e.line.job.id, (p) => (p.id === e.line!.part.id ? { ...p, buyQty } : p))
      }
    },
    async setDay(day) {
      const undo = await restore()
      for (const e of g) {
        if (e.spend) await db.spends.update(e.spend.id, { day })
        else if (e.tool) await db.tools.update(item.id, { boughtAt: day, undated: undefined })
        else if (e.line!.part.bought) await setParts(e.line!.job.id, (p) => (p.id === e.line!.part.id ? { ...p, boughtAt: day } : p))
      }
      return undo
    },
    async take(keepLine) {
      const undo = await restore()
      const before = await db.jobs.toArray(), costs = await db.spends.toArray()
      for (const e of g) {
        if (e.spend) await db.spends.delete(e.spend.id)
        else if (e.tool) await db.tools.update(item.id, { paid: undefined, boughtAt: undefined, undated: undefined })
        else {
          const cur = await db.jobs.get(e.line!.job.id), p = e.line!.part
          if (!cur) continue
          await db.jobs.update(cur.id, { updatedAt: new Date().toISOString(), parts: finished(cur) ? cur.parts.map((x) => (x.id === p.id ? { ...x, price: undefined, unpaid: undefined } : x))
            : !p.bought ? cur.parts.map((x) => (x.id === p.id ? { ...x, unpaid: undefined, boughtAt: undefined } : x))
            : keepLine ? cur.parts.map((x) => (x.id === p.id ? { ...x, bought: false, boughtAt: undefined, price: priceBefore(item, p, before, costs) } : x))
            : cur.parts.filter((x) => x.id !== p.id) })
        }
      }
      return undo
    },
  }
}

/** On the wishlist the price of a counted thing is for one. It stays that once it is owned. */
const stillEach = (was: Tool): Partial<Tool> => (was.state !== 'owned' && was.amount == null && perUnit(was) ? { priceEach: true } : {})

/** What one cost on a bought line, so it goes back on the wishlist at that. A measured thing keeps its price whole. */
function priceBefore(item: Tool, line: JobPart, jobs: Job[], costs: ExtraSpend[]) {
  if (line.price == null) return undefined
  // A shared purchase may include spare ones, and ones for a vehicle's cart: what was paid in all, by how many were bought.
  const same = line.buyId ? jobs.flatMap((j) => j.parts).filter((p) => p.itemId === item.id && p.buyId === line.buyId) : []
  const lines = same.reduce((a, p) => a + (p.price ?? 0), 0), all = lines + (line.buyId ? costs.reduce((a, x) => a + (x.itemId === item.id && x.buyId === line.buyId ? x.amount : 0), 0) : 0)
  // A measured thing has one price for all of it, so the projects' lines carry the carts' part too.
  if (measured(item)) return lines > 0 ? Number(((line.price * all) / lines).toFixed(2)) : line.price
  return Number((same.length && line.buyQty ? all / line.buyQty : line.price / (line.qty ?? 1)).toFixed(2))
}

/**
 * Returning a top-up: what was there before stays in Owned. How much that is, or 0 when the purchase was all of it.
 */
export const staysAfterReturn = (item: Tool, p: Purchase) => (kindOf(item) === 'tool' ? (p.earlier || (p.qty && (item.amount ?? 1) > p.qty) ? Math.max(0, (item.amount ?? 1) - (p.qty ?? 1)) : 0) : tracked(item) && p.qty && item.amount! > p.qty ? Number((item.amount! - p.qty).toFixed(3)) : 0)

/**
 * The item goes back on the wishlist, so projects that had it as bought need it again. Money still recorded on their
 * lines stays in Spending, as a cost of the project.
 */
export async function releaseLines(item: Tool): Promise<Undo> {
  const undo = await keeper()
  const before = await db.jobs.toArray(), costs = await db.spends.toArray()
  for (const j of before.filter((x) => !finished(x))) {
    const mine = j.parts.filter((p) => p.itemId === item.id && (p.bought || p.unpaid) && p.used === undefined)
    if (!mine.length) continue
    for (const p of mine) if (p.bought && p.price) await addSpend(item, p.price, j, p.buyId, p.buyQty, p.boughtAt)
    await db.jobs.update(j.id, { updatedAt: new Date().toISOString(), parts: j.parts.map((p) => (!mine.includes(p) ? p
      : { ...p, unpaid: undefined, boughtAt: undefined, buyId: undefined, buyQty: undefined, ...(p.bought ? { bought: false, price: priceBefore(item, p, before, costs) } : {}) })) })
  }
  return undo
}

/** "2 L more, 5 L pack": what is still needed, and the pack when it is sold in a bigger one. */
export const moreText = (needed: number, item: Tool, x = tr('{x} more', { x: countText(needed, item.unit) })) => (item.packSize != null && item.packSize > needed ? tr('{x}, {y} pack', { x, y: amountText(item.packSize, item.unit) }) : x)

/** What a tool that goes away had cost stays in Spending, as a line of its own. A price without a day was never in it. */
export async function keepCost(item: Tool): Promise<Undo> {
  if (item.paid == null || item.undated) return async () => {}
  const ts = new Date().toISOString(), id = newId()
  await db.spends.add({ id, day: (item.boughtAt ?? item.createdAt).slice(0, 10), amount: item.paid, kind: kindOf(item) === 'tool' ? 'Tools' : 'Parts', label: item.name, itemId: item.id, vehicleId: costVehicle(item), createdAt: ts, updatedAt: ts })
  return async () => { await db.spends.delete(id) }
}

/** The star on a Wishlist line: on = "Buy first". A project's line with no item behind it gets one. Returns the undo. */
export async function starLine(l: ShopLine, on: boolean): Promise<() => Promise<void>> {
  const ts = new Date().toISOString()
  const item = l.item ? await db.tools.get(l.item.id) : undefined
  if (item) {
    await db.tools.update(item.id, { ...priorityPatch(on ? 'high' : undefined, item), updatedAt: ts })
    return async () => { await db.tools.put(item) }
  }
  const job = l.job ? await db.jobs.get(l.job.id) : undefined
  const line = job?.parts.find((p) => p.id === l.partId)
  if (!job || !line) return async () => {}
  const made: Tool = { ...itemFrom(line, job), high: on || undefined }
  await db.transaction('rw', db.tools, db.jobs, async () => {
    await db.tools.add(made)
    await db.jobs.update(job.id, { parts: job.parts.map((p) => (p.id === line.id ? { ...p, itemId: made.id } : p)), updatedAt: ts })
  })
  return async () => { await db.jobs.put(job); await db.tools.delete(made.id) }
}

/** A project an item is for, as its page shows it. */
export interface ItemUse { jobId: string; title: string; qty: number; /** bought for it, or it is completed: not taken off here */ fixed: boolean; done: boolean }
export function usesOf(item: Tool, jobs: Job[]): ItemUse[] {
  return jobs.filter((j) => j.status !== 'Dropped').flatMap((j) => {
    const lines = j.parts.filter((p) => p.itemId === item.id)
    if (!lines.length && !j.toolIds.includes(item.id)) return []
    return [{ jobId: j.id, title: j.title, qty: lines.reduce((a, p) => a + (p.qty ?? 1), 0) || 1, fixed: finished(j) || lines.some(settled), done: finished(j) }]
  })
}
/** The projects this item is for, each with its own quantity. `price`: what one costs, for every line still to buy; left out = as it is. */
export async function setUses(item: Tool, want: { jobId: string; qty: number }[], price?: { each: number | undefined }) {
  const ts = new Date().toISOString()
  for (const j of await db.jobs.toArray()) {
    if (finished(j)) continue
    const w = want.find((x) => x.jobId === j.id), open = j.parts.find((p) => p.itemId === item.id && !settled(p)), linked = j.toolIds.includes(item.id)
    const got = j.parts.some((p) => p.itemId === item.id && settled(p))
    const line = (p?: JobPart): JobPart => ({ ...(p ?? { id: newId(), bought: false }), itemId: item.id, name: item.name, url: item.url, qty: w!.qty, price: price ? price.each : p?.price })
    let parts = j.parts, toolIds = j.toolIds
    if (w && open) parts = parts.map((p) => (p.id === open.id ? line(p) : p))
    else if (w && linked) { if (w.qty !== 1) { parts = [...parts, line()]; toolIds = toolIds.filter((x) => x !== item.id) } }
    else if (w && !got) parts = [...parts, line()]
    else if (!w && (open || linked)) { parts = parts.filter((p) => p.itemId !== item.id || settled(p)); toolIds = toolIds.filter((x) => x !== item.id) }
    if (JSON.stringify([parts, toolIds]) !== JSON.stringify([j.parts, j.toolIds])) await db.jobs.update(j.id, { parts, toolIds, updatedAt: ts })
  }
}
