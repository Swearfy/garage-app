import { db, newId, now, type Fit, type Job, type PartNumber, type Tool, type Vehicle } from '../db'
import type { BinRow } from '../db'
import { tr } from '../i18n'
import { fitOn, fitsPatch, fitsShown, numbersOf, numbersPatch } from './fits'
import type { Due, Reminder } from './reminders'
import { amountPlain, amountText, buyLines, cartAdds, cartFields, cartPatch, cartShares, countName, finished, inUnit, isMeasure, kindOf, offWishlist, parseAmount, ranOut, settled, stockPlan, tracked, usesOf, wantedAgain, type ShopLine, type Stock, type Undo } from './stuff'
import { bySoonest } from './vehicleLines'

/**
 * The parts list of a vehicle (PAGE-RULES 15). A part is a normal item: its `fits` puts it on the list. Nothing here is
 * suggested by the app, it only shows what somebody wrote down.
 */

export interface PartsData { tools: Tool[]; jobs: Job[]; vehicles: Vehicle[]; /** loadDue(vehicle), for the order of the groups */ due?: { r: Reminder; due: Due }[] }

/** What the right side of a row shows, the first one that is true. */
export type PartState = 'enough' | 'wishlist' | 'some' | 'low' | 'none'
export interface PartRow {
  item: Tool; fit: Fit
  /** a project of this vehicle is short of it */ project?: boolean
  /** "3 x Spark plug", "Engine oil 0W-20, 4 L" */
  name: string
  /** the first part number */
  number?: string
  /** How much this vehicle takes, in the item's unit. Unset: a measured thing nobody said an amount for. */
  need?: number
  state: PartState
  /** "1 L owned", "3 L on wishlist", "Low". Empty for none. */
  text: string
  /** What the cart adds: only what is short. Unset = no number to say. */
  short?: number
  /** Its line on the wishlist. With a `job` it is there for a project, so the cart opens the item instead of taking it off. */
  line?: ShopLine
}
export interface PartGroup { /** what is saved as `use`; '' = Other */ key: string; title: string; rows: PartRow[] }

const norm = (s?: string) => (s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
const flat = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Engine oil itself: not its filter, pump or seals, and not the oil of a gearbox, fork, chain or brakes. */
export const isEngineOilName = (name: string) => /\b(oil|ulei|uleiul)\b/.test(flat(name))
  && !/filter|filtru|pump|pomp|seal|simering|garnit|gasket|ring|gear|cutie|transmis|diff|fork|furc|chain|lant|brake|fran|plug|buson|cap\b|capac|cooler|radiator|pan\b|sump|baie|jug|funnel|palnie|hydraul|hidraul|steering|servo|shock|2.?stroke|two.?stroke|sensor|senzor|spanner|wrench|cheie/.test(flat(name))
/** "Oil with filter" from Quick figures, in litres. */
export function oilFigure(v?: Vehicle): number | undefined {
  const m = v?.specs?.oilCapacity?.value.match(/(\d+(?:[.,]\d+)?)\s*(\p{L}*)/u), n = m ? Number(m[1].replace(',', '.')) : 0
  if (!m || !(n > 0)) return undefined
  return !m[2] || /^l/i.test(m[2]) ? n : /^ml$/i.test(m[2]) ? n / 1000 : undefined
}
/** The amount a part without one of its own takes from Quick figures, for the grey text in the box: "4 L". */
export const oilHint = (name: string, v?: Vehicle) => { const n = isEngineOilName(name) ? oilFigure(v) : undefined; return n == null ? undefined : amountPlain(n, 'L') }

/** How much this vehicle takes, in the item's unit. */
export function needOf(t: Tool, fit: Fit, v?: Vehicle): number | undefined {
  if (fit.qty != null) return fit.qty
  const oil = isEngineOilName(t.name) && (!t.unit || isMeasure(t.unit)) ? oilFigure(v) : undefined
  if (oil != null) return inUnit(oil, 'L', t.unit ?? 'L')
  return isMeasure(t.unit) ? undefined : 1
}
/** The unit it is said in: engine oil from Quick figures is litres before anybody said so. */
const unitOf = (t: Tool) => t.unit ?? (isEngineOilName(t.name) ? 'L' : undefined)
/** "4 L", "3", or nothing when it is just one: for "Polo, 4 L" on the item page. */
export const needText = (t: Tool, fit: Fit, v?: Vehicle) => { const n = needOf(t, fit, v); return n == null || (n === 1 && !isMeasure(unitOf(t))) ? '' : amountText(n, unitOf(t) === 'pcs' ? undefined : unitOf(t)) }

function rowOf(t: Tool, fit: Fit, v: Vehicle, lines: Map<string, ShopLine>, data: PartsData, stock: Stock): PartRow {
  const unit = unitOf(t), need = needOf(t, fit, v), words = needText(t, fit, v), line = lines.get(t.id)
  const owned = t.state === 'owned' && !ranOut(t), counted = tracked(t), have = owned && counted ? t.amount! : 0
  const enough = owned && !t.low && (!counted || (need == null ? have > 0 : have >= need))
  const row = { item: t, fit, need, line, number: numbersOf(t)[0]?.number, name: isMeasure(unit) ? [t.name, words].filter(Boolean).join(', ') : need != null && need > 1 ? countName(t.name, need) : t.name,
    // What other vehicles' carts and projects already count on is not there for this one.
    short: need == null || (owned && !counted) ? undefined : cartAdds(t, { vehicleId: v.id, qty: need }, data.jobs, data.vehicles) || undefined }
  const mine = !!t.carts?.some((c) => c.vehicleId === v.id)
  // One that asked says Wishlist until the line is gone, though the stock would do for this vehicle alone.
  if (enough && !(mine && line)) return { ...row, state: 'enough', text: counted ? tr('{x} owned', { x: amountText(have, unit === 'pcs' ? undefined : unit) }) : tr('Owned') }
  // On the wishlist for this vehicle: its own cart, its own project, or somebody put it there without saying for which.
  const cart = cartShares(t, data.jobs, data.vehicles).find((c) => c.vehicleId === v.id), plain = !t.carts?.length && (t.state === 'wishlist' || wantedAgain(t))
  const asked = data.jobs.filter((j) => j.vehicleId === v.id && !finished(j)).flatMap((j) => (j.parts.some((p) => p.itemId === t.id) ? j.parts.filter((p) => p.itemId === t.id && !settled(p)).map((p) => (counted ? stock.byPart.get(p.id)?.short ?? 0 : p.qty ?? 1)) : j.toolIds.includes(t.id) && !owned ? [1] : []))
  const project = asked.reduce((a, n) => a + n, 0)
  if (line && (cart || project || plain)) {
    const typed = parseAmount(t.ownedDetail)?.amount ?? (isMeasure(unit) || (owned && counted) ? undefined : 1)
    const wished = cart || project ? (cart && cart.qty == null && !project ? undefined : (cart?.qty ?? 0) + project) : typed
    return { ...row, project: project > 0, state: 'wishlist', text: !wished || need == null || t.low || wished >= need ? tr('Wishlist') : tr('{x} on wishlist', { x: amountText(wished, unit === 'pcs' ? undefined : unit) }) }
  }
  if (owned && t.low) return { ...row, state: 'low', text: tr('Low (part)') }
  if (owned) return { ...row, state: 'some', text: tr('{x} owned', { x: amountText(have, unit === 'pcs' ? undefined : unit) }) }
  return { ...row, state: 'none', text: '' }
}

/** The list in its groups: one named like a reminder of this vehicle first, soonest due in front, then A to Z, Other last. */
export function partsOf(v: Vehicle, data: PartsData): PartGroup[] {
  const lines = new Map(buyLines(data.tools, data.jobs, data.vehicles).flatMap((l) => (l.item ? [[l.item.id, l] as const] : [])))
  const stock = stockPlan(data.jobs, data.tools, data.vehicles)
  const mine = (data.due ?? []).filter((x) => x.r.vehicleId === v.id)
  const soonest = [...bySoonest(v, mine.filter((x) => !x.r.off)), ...mine.filter((x) => x.r.off)].map((x) => norm(x.r.title))
  const groups = new Map<string, PartGroup>()
  for (const t of data.tools) {
    const fit = fitOn(t, v.id)
    if (!fit) continue
    const use = fit.use?.trim() ?? '', key = norm(use), g = groups.get(key) ?? { key: use, title: use || tr('Other'), rows: [] }
    g.rows.push(rowOf(t, fit, v, lines, data, stock))
    groups.set(key, g)
  }
  const place = (k: string) => (k === '' ? 2 : soonest.includes(k) ? 0 : 1)
  return [...groups].sort(([a, x], [b, y]) => place(a) - place(b) || (place(a) === 0 ? soonest.indexOf(a) - soonest.indexOf(b) : 0) || x.title.localeCompare(y.title))
    .map(([, g]) => ({ ...g, rows: g.rows.sort((a, b) => a.item.name.localeCompare(b.item.name) || a.item.id.localeCompare(b.item.id)) }))
}

/** What "For what" offers: the groups of this vehicle, then its service reminders. Other and New are up to the menu. */
export function groupNames(vehicleId: string, tools: Tool[], reminders: Reminder[]): string[] {
  const out = new Map<string, string>(), add = (s?: string) => { if (norm(s) && !out.has(norm(s))) out.set(norm(s), s!.trim()) }
  for (const s of tools.flatMap((t) => fitOn(t, vehicleId)?.use ?? []).sort((a, b) => a.localeCompare(b))) add(s)
  for (const r of reminders) if (r.vehicleId === vehicleId && r.kind === 'service') add(r.title)
  return [...out.values()]
}

/** Changes only these items; the undo puts them back and takes new ones out again. */
async function changing(ids: string[], change: () => Promise<unknown>): Promise<Undo> {
  const was = (await db.tools.bulkGet(ids)).filter((t) => t != null)
  await db.transaction('rw', db.tools, change)
  return async () => { await db.transaction('rw', db.tools, async () => { await db.tools.bulkDelete(ids.filter((id) => !was.some((t) => t.id === id))); await db.tools.bulkPut(was) }) }
}

/** With this vehicle on it, or its line there changed. A material's old vehicle comes along, or it would be lost. */
export function withFit(t: Tool, fit: Fit): Fit[] {
  const all = fitsShown(t)
  return all.some((f) => f.vehicleId === fit.vehicleId) ? all.map((f) => (f.vehicleId === fit.vehicleId ? { ...f, ...fit } : f)) : [...all, fit]
}
/** Off this vehicle's list. The caller asks first when the item then is nowhere (`usedNowhere`). */
export const removeFit = (t: Tool, vehicleId: string) => changing([t.id], () => db.tools.update(t.id, { ...fitsPatch(fitsShown(t).filter((f) => f.vehicleId !== vehicleId)), updatedAt: now() }))
/** Not owned, not wanted, in no open project and on no list but these: "This part isn't used anywhere else. Delete it?" */
export const usedNowhere = (t: Tool, jobs: Job[], left: Fit[] = []) => t.state === 'listed' && !left.length && !usesOf(t, jobs).some((u) => !u.fixed)

export interface NewPart { /** an item that is already there: it joins the list, no second record */ itemId?: string; name: string; numbers?: PartNumber[]; /** as typed: "4 L", "3", or empty */ much?: string; use?: string }
/**
 * Puts a part on a vehicle's list: a new item, not owned yet, or one that is already in the inventory or on another vehicle.
 * The type follows from the amount: measured in litres or kilos is a material, anything else a part.
 */
export async function addPart(v: Vehicle, p: NewPart): Promise<{ id: string; undo: Undo }> {
  const q = parseAmount(p.much), use = p.use?.trim().replace(/\s+/g, ' ') || undefined, ts = now()
  const old = p.itemId ? await db.tools.get(p.itemId) : undefined, id = old?.id ?? newId()
  if (old) {
    // Its own unit stays, unless nothing was said in it yet.
    const unit = old.unit ?? q?.unit, numbers = [...numbersOf(old), ...(p.numbers ?? []).filter((n) => n.number.trim() && !numbersOf(old).some((x) => norm(x.number) === norm(n.number)))]
    return { id, undo: await changing([id], () => db.tools.update(id, { ...fitsPatch(withFit(old, { vehicleId: v.id, qty: q ? inUnit(q.amount, q.unit, unit) : undefined, use })), ...numbersPatch(numbers), unit, updatedAt: ts })) }
  }
  const oil = !p.much?.trim() && oilFigure(v) != null && isEngineOilName(p.name), unit = q?.unit ?? (oil ? 'L' : undefined)
  const item: Tool = { id, name: p.name.trim(), categoryId: '', state: 'listed', kind: 'material', part: !isMeasure(unit) || undefined, unit,
    ...fitsPatch([{ vehicleId: v.id, qty: q?.amount, use }]), ...numbersPatch(p.numbers ?? []), createdAt: ts, updatedAt: ts }
  return { id, undo: await changing([id], () => db.tools.add(item)) }
}

/** The cart: adds what is short, at once. Enough owned, or already on the wishlist for this vehicle: left as it is. */
export async function wantParts(v: Vehicle, rows: PartRow[]): Promise<{ added: PartRow[]; owned: number; undo: Undo }> {
  const added = rows.filter((r) => r.state !== 'enough' && r.state !== 'wishlist'), ts = now()
  const undo = await changing(added.map((r) => r.item.id), async () => {
    for (const { item: t, need } of added) await db.tools.update(t.id, { ...cartPatch(t, [...(t.carts ?? []), { vehicleId: v.id, qty: need }], unitOf(t)), updatedAt: ts })
  })
  return { added, owned: rows.filter((r) => r.state === 'enough').length, undo }
}
/** Tapped again: this vehicle's amount goes off the wishlist, what others asked for stays. The part stays on the list. */
export const unwantPart = (t: Tool, vehicleId: string): Promise<Undo> => changing([t.id], () => (t.carts?.length
  ? db.tools.update(t.id, { ...cartPatch(t, t.carts.filter((c) => c.vehicleId !== vehicleId), unitOf(t)), updatedAt: now() }) : offWishlist(t)))
/**
 * "Buy again" and "Add to wishlist" on the item's own page: a cart for every vehicle it fits that is short.
 * Undefined when there is none, so nobody knows how much.
 */
export async function wantForAll(t: Tool, vehicles: Vehicle[]): Promise<{ text: string; vehicles: number; undo: Undo } | undefined> {
  const unit = unitOf(t), have = t.state === 'owned' && tracked(t) ? t.amount! : 0
  const carts = (t.fits ?? []).flatMap((fit) => { const v = vehicles.find((x) => x.id === fit.vehicleId), qty = v && needOf(t, fit, v); return v && (qty == null || qty > have) ? [{ vehicleId: v.id, qty }] : [] })
  if (!carts.length || (t.state === 'owned' && !tracked(t))) return undefined
  const patch = cartPatch(t, carts, unit)
  return { text: amountName(t.name, patch.againQty, unit), vehicles: carts.length, undo: await changing([t.id], () => db.tools.update(t.id, { ...patch, updatedAt: now() })) }
}
/** The vehicles or their amounts changed: each cart asks for what its vehicle takes now, and one without a vehicle goes. */
export function cartsAfter(t: Tool, fits: Fit[] | undefined, vehicles: Vehicle[]): Partial<Tool> {
  if (!t.carts?.length) return {}
  const carts = t.carts.flatMap((c) => { const fit = fits?.find((f) => f.vehicleId === c.vehicleId); return fit ? [{ ...c, qty: needOf(t, fit, vehicles.find((v) => v.id === c.vehicleId)) }] : [] })
  // On no list any more, the wishlist is the only place left for it.
  return !fits?.length && t.state === 'wishlist' ? { carts: undefined, againQty: undefined } : cartPatch(t, carts, unitOf(t))
}
const amountName = (name: string, n?: number, unit?: string) => (n == null || (n === 1 && !isMeasure(unit)) ? name : isMeasure(unit) ? `${name}, ${amountText(n, unit)}` : countName(name, n))
/** "Engine oil, 3 L": what the message says was added. */
export const wantedText = (r: PartRow) => amountName(r.item.name, r.short, unitOf(r.item))

/** "Rename Oil change": for every part of this vehicle. A name another group has joins the two. */
export async function renameUse(vehicleId: string, from: string, to: string): Promise<Undo> {
  const mine = (await db.tools.toArray()).filter((t) => { const f = fitOn(t, vehicleId); return f && norm(f.use) === norm(from) }), ts = now()
  return changing(mine.map((t) => t.id), async () => { for (const t of mine) await db.tools.update(t.id, { ...fitsPatch(withFit(t, { vehicleId, use: to.trim().replace(/\s+/g, ' ') || undefined })), updatedAt: ts }) })
}

/** What this vehicle's parts list has for a group with this name, for Mark as done: owned, with how much the vehicle takes. */
export const partsFor = (v: Vehicle, use: string, tools: Tool[]) => tools.flatMap((t) => { const fit = fitOn(t, v.id); return fit && norm(fit.use) === norm(use) && t.state === 'owned' && kindOf(t) === 'material' && tracked(t) && t.amount! > 0 ? [{ item: t, need: needOf(t, fit, v) }] : [] })

/**
 * A vehicle is deleted: its lines go from every item, and a part that then is used nowhere goes with it.
 * Gives the rows for Recently deleted, which put all of it back.
 */
export async function dropVehicleParts(vehicleId: string): Promise<BinRow[]> {
  const jobs = await db.jobs.toArray(), vehicles = await db.vehicles.toArray(), rows: BinRow[] = []
  await db.transaction('rw', db.tools, db.photos, async () => {
    for (const t of await db.tools.toArray()) {
      const at = t.fits?.findIndex((f) => f.vehicleId === vehicleId) ?? -1
      if (at < 0) continue
      const left = t.fits!.filter((f) => f.vehicleId !== vehicleId)
      if (usedNowhere(t, jobs, left)) {
        const ids = [...new Set([t.photoId, ...(t.photoIds ?? [])])].filter((x) => x != null), photos = (await db.photos.bulkGet(ids)).filter((p) => p != null)
        rows.push({ table: 'tools', value: t }, ...photos.map((value) => ({ table: 'photos', value })))
        await db.tools.delete(t.id); await db.photos.bulkDelete(ids)
        continue
      }
      // Only a project still wants it, and it is on no list any more: then it is an ordinary wishlist item.
      const orphan = t.state === 'listed' && !left.length
      const cart = t.carts?.some((c) => c.vehicleId === vehicleId) ? cartsAfter(t, left, vehicles) : undefined
      rows.push({ table: 'fit', value: { id: t.id, fit: t.fits![at], at, listed: orphan || undefined, cart: cart && { was: cartFields(t), left: cartFields({ ...t, ...cart }) } } })
      await db.tools.update(t.id, { ...fitsPatch(left), ...(orphan ? { state: 'wishlist' as const } : {}), ...cart })
    }
  })
  return rows
}

/** A grade like 0W-20 stays in one piece on screen. For messages only: text to select keeps its normal hyphen (Grade in PartsTab). */
export const noBreak = (s: string) => s.replace(/(\d+W)-(?=\d)/gi, '$1\u2011')
