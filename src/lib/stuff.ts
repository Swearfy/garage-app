import { db, gbp, newId, type Job, type JobPart, type StuffKind, type Tool, type Vehicle } from '../db'
import type { IconName } from '../components/Icon'
import type { Tint } from '../components/IconTile'
import { locale } from '../i18n'
import { tr } from '../i18n'

/**
 * Stuff = the tools table. kind 'tool' comes back; kind 'material' gets used up (parts, fluids, consumables).
 * state owned = Have, wishlist = To buy. Rules: research/tools-vs-materials.md.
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
export const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
/** "5 L", "3 pcs". */
export const amountText = (n: number, unit?: string) => `${Number(n.toFixed(2))}${unit ? ` ${unit}` : ''}`

/** A material whose amount we keep count of. No amount entered = not tracked (no warnings, no maths). */
export const tracked = (t?: Tool) => !!t && kindOf(t) === 'material' && t.trackAmount !== false && t.amount != null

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

export interface StockState { enough: boolean; short: number; sharedWith: Job[] }
export interface Stock {
  /** Per job part id (tracked materials only). */
  byPart: Map<string, StockState>
  /** Per item id: total still to get for open jobs, and which jobs. */
  short: Map<string, { amount: number; jobs: Job[] }>
}
export function stockPlan(jobs: Job[], tools: Tool[], vehicles?: Vehicle[]): Stock {
  const byPart = new Map<string, StockState>(), short = new Map<string, { amount: number; jobs: Job[] }>()
  const open = jobs.filter((j) => counts(j, vehicles)).sort(jobOrder)
  for (const t of tools) {
    if (!tracked(t)) continue
    let left = t.amount!
    const before: Job[] = []
    for (const j of open) {
      for (const p of j.parts) {
        if (p.itemId !== t.id) continue
        const qty = p.qty ?? 1
        const gap = left >= qty ? 0 : qty - Math.max(left, 0)
        byPart.set(p.id, { enough: gap === 0, short: gap, sharedWith: [...before] })
        if (gap) { const s = short.get(t.id) ?? { amount: 0, jobs: [] }; s.amount += gap; s.jobs.push(j); short.set(t.id, s) }
        left -= qty
        if (!before.includes(j)) before.push(j)
      }
    }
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
    let have = p.bought || t?.state === 'owned'
    let st: StockState | undefined
    if (tracked(t)) {
      // Pooled stock: what counts is the amount on hand against all open jobs, not this job's bought tick.
      st = stock?.byPart.get(p.id)
      have = st ? st.enough : t!.amount! >= qty
    } else if (t?.low && t.state === 'owned' && !p.bought) have = true // still some; Running low shows on To buy
    out.push({ key: `p-${p.id}`, name: p.name, kind: t ? kindOf(t) : 'material', item: t, part: p, have, price: p.price, qty, stock: st })
  }
  return out
}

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
  return tools.filter((t) => words.every((w) => norm(t.name).includes(w)))
    .sort((a, b) => (a.state === b.state ? a.name.localeCompare(b.name) : a.state === 'owned' ? -1 : 1)).slice(0, 6)
}

const day = () => new Date().toISOString().slice(0, 10)

/**
 * Bought from Stuff (not on a job). Tools: the price paid sits on the item, as before.
 * Materials get bought again and again, so each purchase is its own Spending line (counted once, when bought),
 * and the amount bought is added to what's on hand.
 */
export async function buyItem(t: Tool, paid?: number, amountBought?: number) {
  const ts = new Date().toISOString()
  if (kindOf(t) === 'material') {
    if (paid != null) await db.spends.add({ id: newId(), day: day(), amount: paid, kind: 'Parts', label: t.name, vehicleId: t.vehicleId, createdAt: ts, updatedAt: ts })
    await db.tools.update(t.id, { state: 'owned', low: false, wishStatus: undefined, updatedAt: ts, ...(amountBought != null && t.trackAmount !== false ? { amount: (t.amount ?? 0) + amountBought } : {}) })
    return
  }
  await db.tools.update(t.id, { state: 'owned', paid, boughtAt: day(), wishStatus: undefined, updatedAt: ts })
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
  const text = flat([t.name, t.partNumber, t.notes, t.ownedDetail].filter(Boolean).join(' '))
  const missing = (['oilSpec', 'oilGrade'] as const).map((k) => v.specs?.[k]?.value?.trim()).filter((x): x is string => !!x)
    .filter((want) => !want.split(/[,/]| or /i).some((one) => flat(one) && text.includes(flat(one))))
  return missing.length ? `${v.nickname} needs ${missing.join(', ')}. Check the bottle before you use it.` : undefined
}

/** Rule 9: fold a duplicate into another item. Amounts add up, jobs point at the one kept, the duplicate goes. */
export async function mergeItems(from: Tool, into: Tool) {
  const ts = new Date().toISOString()
  await db.transaction('rw', db.tools, db.jobs, async () => {
    const jobs = await db.jobs.filter((j) => j.toolIds.includes(from.id) || j.parts.some((p) => p.itemId === from.id)).toArray()
    for (const j of jobs) {
      await db.jobs.update(j.id, {
        toolIds: [...new Set(j.toolIds.map((id) => (id === from.id ? into.id : id)))],
        parts: j.parts.map((p) => (p.itemId === from.id ? { ...p, itemId: into.id } : p)), updatedAt: ts,
      })
    }
    const amount = from.amount != null || into.amount != null ? (into.amount ?? 0) + (from.amount ?? 0) : undefined
    const owned = into.state === 'owned' || from.state === 'owned'
    await db.tools.update(into.id, {
      amount, state: owned ? 'owned' : into.state, where: into.where ?? from.where, unit: into.unit ?? from.unit, vehicleId: into.vehicleId ?? from.vehicleId,
      partNumber: into.partNumber ?? from.partNumber, notes: [into.notes, from.notes].filter(Boolean).join('\n') || undefined, updatedAt: ts,
    })
    await db.tools.delete(from.id)
  })
}

/** One line on the shopping list (Kit > Shopping). */
export interface ShopLine { key: string; name: string; sub: string; price?: number; qty: number; item?: Tool; job?: Job; partId?: string; short?: number; low?: boolean; maybe?: boolean; section: 'tool' | 'material' }

/**
 * Mark (QA CH16/AN12): the ONE shopping list. Kit > Shopping and Spending's "Shopping list" both use this,
 * so their totals always agree. Lines marked maybe are "Maybe someday" and never count in the total.
 */
export function buyLines(tools: Tool[], jobs: Job[], vehicles: Vehicle[]): ShopLine[] {
  const open = jobs.filter((j) => counts(j, vehicles))
  const stock = stockPlan(jobs, tools, vehicles)
  const vName = (id?: string) => vehicles.find((v) => v.id === id)?.nickname
  const forJob = (j?: Job) => (j ? `For ${[vName(j.vehicleId), j.title].filter(Boolean).join(': ')}` : '')
  const jobFor = new Map<string, Job>()
  for (const j of open) { for (const id of j.toolIds) if (!jobFor.has(id)) jobFor.set(id, j); for (const p of j.parts) if (p.itemId && !p.bought && !jobFor.has(p.itemId)) jobFor.set(p.itemId, j) }
  const out: ShopLine[] = []
  for (const t of tools) {
    const section = kindOf(t)
    const short = stock.short.get(t.id)
    if (tracked(t) && short) {
      // Pack size (optional): "2 × 5 L" instead of "3 L more"; the usual price is per pack.
      const packs = t.packSize ? Math.ceil(short.amount / t.packSize) : 1
      out.push({ key: t.id, name: t.name, item: t, section, qty: packs, short: t.packSize ? packs * t.packSize : short.amount, job: short.jobs[0],
        sub: `${t.packSize ? `${packs} × ${amountText(t.packSize, t.unit)} (short ${amountText(short.amount, t.unit)})` : tr('{x} more', { x: amountText(short.amount, t.unit) })} · ${short.jobs.map((j) => j.title).join(', ')}`, price: priceOf(t) }) // usual price, as a rough figure
      continue
    }
    if (t.state === 'owned') {
      if (section === 'material' && t.low) out.push({ key: t.id, name: t.name, item: t, section, qty: 1, low: true, price: priceOf(t), sub: [tr('Running low'), shopOf(t)].filter(Boolean).join(' · ') })
      continue
    }
    if (tracked(t) && jobFor.has(t.id)) continue // an open job needs it and there is enough on hand
    // QA U3: Maybe later = set aside, or only wanted by ideas / paused jobs. "Move to Shopping" sets later = false.
    const wantedBy = jobs.filter((x) => x.toolIds.includes(t.id) || x.parts.some((p) => p.itemId === t.id && !p.bought))
    if (t.later !== false && (t.later || (wantedBy.length && !wantedBy.some((x) => counts(x, vehicles))))) {
      out.push({ key: t.id, name: t.name, item: t, section, qty: 1, price: priceOf(t), maybe: true,
        sub: wantedBy.length ? tr('For {x}', { x: wantedBy.map((x) => [vName(x.vehicleId), x.title].filter(Boolean).join(': ')).join(', ') }) : shopOf(t) ?? tr('Maybe someday') })
      continue
    }
    const j = jobFor.get(t.id)
    const part = j?.parts.find((p) => p.itemId === t.id && !p.bought)
    out.push({ key: t.id, name: t.name, item: t, section, job: j, partId: part?.id, price: part?.price ?? priceOf(t), qty: part?.qty && !t.unit ? part.qty : 1,
      sub: [forJob(j), shopOf(t)].filter(Boolean).join(' · ') || tr('Need to get') })
  }
  for (const j of open) for (const p of j.parts) {
    if (p.itemId || p.bought) continue
    out.push({ key: `${j.id}-${p.id}`, name: p.name, job: j, partId: p.id, price: p.price, qty: p.qty ?? 1, section: 'material', sub: forJob(j) })
  }
  return out
}

/** Total of the lines that count (not Maybe someday): price × qty; lines without a price add nothing. */
export const shoppingTotal = (lines: ShopLine[]) => lines.filter((l) => !l.maybe).reduce((s, l) => s + (l.price ?? 0) * l.qty, 0)
