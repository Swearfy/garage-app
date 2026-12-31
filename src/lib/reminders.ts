import { firstDueAfterSwap, lastSwap } from './engines'
import { db, newId, now, type EngineSwap, type Flag, type Tool, type Vehicle, dayOf } from '../db'
import { convertReading } from './units'
import { locale } from '../i18n'
import { tr } from '../i18n'
import { fixFlags } from './flags'
import { kindOf, tracked } from './stuff'
import { fitsShown } from './fits'

/** service = miles/months, whichever first. mot/tax/insurance = a fixed date. */
export type ReminderKind = 'service' | 'mot' | 'tax' | 'insurance' | 'other' | 'mileage'
export type Payment = 'monthly' | 'one-off'
export type Confidence = 'high' | 'medium' | 'low'

export interface Reminder {
  id: string; vehicleId?: string; kind: ReminderKind; title: string
  /** Service: repeat every N (vehicle's unit) and/or N months. */
  every?: number; everyMonths?: number
  /** 'mileage' kind: remind to update the reading this many days after the last one (default 14). */
  everyDays?: number
  lastDoneAt?: string; lastDoneReading?: number
  /** The start above was worked out ("counting from today", or from the next date), so it isn't shown as the last time it was done. */
  counted?: boolean
  /** One-off or fixed reminders: due at this reading (vehicle's unit), with or without a date. Whichever comes first. */
  dueAt?: number
  /** Does not repeat: marking it done turns it off instead of moving the date on. */
  once?: boolean
  /** Date reminders: MOT due date, tax or insurance end date (YYYY-MM-DD). */
  dueDate?: string
  /** "Only this one": a date and/or reading for the current round only. Marking it done drops it and the usual rule carries on. */
  only?: { date?: string; at?: number }
  /** After an engine swap: whose miles it counts. Unset = engine for engine oil, the display for the rest. Readings are always saved as the display shows them. */
  by?: 'engine' | 'display'
  payment?: Payment; amount?: number
  remindDays: number; remindDistance?: number
  snoozedUntil?: string
  /** "Not needed": hidden from due lists and alerts until turned back on. */
  off?: boolean
  /** Each time it was marked done (for service history). */
  history?: DoneEntry[]
  notes?: string; source?: string; confidence?: Confidence
  createdAt: string; updatedAt: string
}

/** One 'done' mark. cost = what it cost that time (MOT fee, service bill), for Spending. */
export interface DoneEntry { at: string; reading?: number; newDate?: string; cost?: number; /** what was typed in Add record, when it isn't just the reminder's name */ title?: string; /** the project that did it, so Car history shows one line */ jobId?: string; /** how the reminder stood before, so a wrong entry can be taken back */ was?: Was; /** the reading saved with it */ mileageId?: string; /** what it used from the inventory */ items?: UsedItem[] }
export interface UsedItem { id: string; name: string; amount: number; unit?: string }
export type Was = Pick<Reminder, 'lastDoneAt' | 'lastDoneReading' | 'counted' | 'dueDate' | 'dueAt' | 'only' | 'off' | 'snoozedUntil'>

/** Repeats counted from when it was last done (oil, tyres), as opposed to a fixed date (MOT) or a one-off. */
export const afterDone = (r: Pick<Reminder, 'kind' | 'dueDate' | 'once'>) => !r.once && (r.kind === 'service' || (r.kind === 'other' && !r.dueDate))

export const kindLabel: Record<ReminderKind, string> = { service: tr('Service'), mot: tr('MOT'), tax: tr('Tax'), insurance: tr('Insurance'), other: tr('Other date'), mileage: tr('Update the mileage') }

// ---- dates (local, YYYY-MM-DD) ----
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const todayDay = () => isoDay(new Date())
export const parseDay = (s: string) => { const [y, m, d] = dayOf(s).split('-').map(Number); return new Date(y, m - 1, d) }
export function addMonths(day: string, n: number) {
  const d = parseDay(day); const want = d.getMonth() + n
  d.setMonth(want)
  if (d.getMonth() !== ((want % 12) + 12) % 12) d.setDate(0) // 31 Jan + 1 month = 28/29 Feb
  return isoDay(d)
}
export const addDays = (day: string, n: number) => { const d = parseDay(day); d.setDate(d.getDate() + n); return isoDay(d) }
export const daysBetween = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000)
export const longDate = (day: string) => parseDay(day).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })

// ---- due logic ----
export type DueState = 'overdue' | 'soon' | 'ok' | 'unknown' | 'snoozed' | 'off'
export interface Due {
  state: DueState
  date?: string; daysLeft?: number
  at?: number; distanceLeft?: number
  /** Distance reminders: rough date from the vehicle's usual mileage (needs readings at least 2 weeks apart). */
  estDate?: string; estDays?: number
  /** One plain sentence, e.g. "Due in 12 days" or "Overdue by 300 miles". */
  text: string
  /** Time left for the right-hand side of a row, e.g. "12 days", "5 months", "800 miles". */
  short: string
  /** True when the date or reading was changed for this round only. */
  only?: boolean
  /** Which half is overdue or coming soon, when it is due by a date and a distance. */
  dateSoon?: boolean; distanceSoon?: boolean
  /** Off because you turned it off, not because the vehicle is stored. */
  turnedOff?: boolean
}

const unitWord = (u: Vehicle['unit'] | undefined) => (u === 'km' ? 'km' : tr('miles'))
const plural = (n: number, w: 'day' | 'week' | 'month') => tr(`{n} ${w}`, { n })
export const roughly = (days: number) => (days < 14 ? plural(days, 'day') : days < 60 ? plural(Math.round(days / 7), 'week') : plural(Math.round(days / 30.4), 'month'))

/** Usual distance per day from mileage readings (first and last, at least 14 days apart). */
export function ratePerDay(entries: { at: string; reading: number; work?: boolean }[]) {
  // A lower number written down with a piece of work (a job logged later) is left out, as for the vehicle's own mileage.
  const sorted = [...entries].sort((a, b) => a.at.localeCompare(b.at))
    .reduce<typeof entries>((kept, m) => (m.work && kept.length && m.reading < Math.max(...kept.map((k) => k.reading)) ? kept : [...kept, m]), [])
  if (sorted.length < 2) return undefined
  const a = sorted[0], b = sorted[sorted.length - 1]
  const days = daysBetween(dayOf(a.at), dayOf(b.at))
  return days >= 14 && b.reading > a.reading ? (b.reading - a.reading) / days : undefined
}

/**
 * How early a reminder counts as "due soon": about 20% of its interval, capped by remindDays
 * and remindDistance (default 500 miles / 800 km). So a 500-mile chain lube is due soon at 100 miles left, not straight away.
 */
export function soonWindow(r: Reminder, v?: Vehicle) {
  const capDist = r.remindDistance ?? (v?.unit === 'km' ? 800 : 500)
  const repeats = afterDone(r)
  const distance = repeats && r.every ? Math.min(capDist, Math.round(r.every * 0.2)) : capDist
  const days = repeats && r.everyMonths ? Math.min(r.remindDays, Math.max(1, Math.round(r.everyMonths * 30.4 * 0.2))) : r.remindDays
  return { days, distance }
}

/** Off the road, stored or on SORN: MOT and tax stop. The rest keeps counting (28 Dec). */
/** SORN stops MOT and tax. Stored without a SORN stops only MOT: such a vehicle must still be taxed and insured. */
export const stillApplies = (r: Reminder, v: Vehicle) => !v.laidUp || (r.kind !== 'mot' && !(r.kind === 'tax' && v.laidUp.sorn))

/** Does it count this engine's own miles? Only after a swap. */
export const byEngine = (r: Reminder, v?: Vehicle) => !!v?.engines?.length && r.kind !== 'mileage' && (r.by ?? (isEngineOil(r.title) ? 'engine' : 'display')) === 'engine'
/** An engine went in: a count that only started when the reminder was made, or when an engine change was deleted, was not for this one. */
export function dropCounted(r: Reminder, v: Vehicle) {
  if (r.counted && byEngine(r, v) && afterDone(r)) { delete r.lastDoneAt; delete r.lastDoneReading; delete r.counted }
}
/** The swap it starts from again: nothing has been done to this engine yet. A record made since the swap takes over. */
export function newEngine(r: Reminder, v?: Vehicle): EngineSwap | undefined {
  const s = byEngine(r, v) && afterDone(r) ? lastSwap(v) : undefined
  return s && !(r.lastDoneAt && dayOf(r.lastDoneAt) >= s.day) ? s : undefined
}

/** Whichever comes first: date or distance. */
export function dueOf(r: Reminder, v?: Vehicle, today = todayDay(), perDay?: number): Due {
  if (r.off) return { state: 'off', turnedOff: true, text: tr('Turned off'), short: tr('Off') }
  if (v?.laidUp && !stillApplies(r, v)) return { state: 'off', text: tr('Paused while laid up'), short: tr('Paused') }
  let date: string | undefined
  let at: number | undefined
  if (afterDone(r)) {
    if (r.lastDoneAt && r.everyMonths) date = addMonths(r.lastDoneAt, r.everyMonths)
    else if (r.lastDoneAt && r.everyDays) date = addDays(r.lastDoneAt, r.everyDays)
    if (r.lastDoneReading != null && r.every) at = r.lastDoneReading + r.every
    const fresh = newEngine(r, v)
    if (fresh) { date = r.everyMonths ? addMonths(fresh.day, r.everyMonths) : r.everyDays ? addDays(fresh.day, r.everyDays) : undefined; at = r.every ? firstDueAfterSwap(fresh, r.every) : undefined }
  } else if (r.kind === 'mileage') {
    date = addDays(dayOf(v?.mileageAt ?? r.createdAt), r.everyDays ?? 14)
  } else { date = r.dueDate; if (r.dueAt != null) at = r.dueAt }
  if (r.only && r.kind !== 'mileage') { date = r.only.date; at = r.only.at }
  if (!date && at == null) return { state: 'unknown', text: r.kind === 'service' ? tr('Add when it was last done') : tr('Add the date'), short: tr('No date') }

  const daysLeft = date ? daysBetween(today, date) : undefined
  const distanceLeft = at != null && v?.mileage != null ? at - v.mileage : undefined
  const u = unitWord(v?.unit)
  // Estimate when the distance runs out at the usual rate. Only used when it comes before the date (whichever first).
  let estDays = distanceLeft != null && distanceLeft > 0 && perDay && perDay > 0 ? Math.round(distanceLeft / perDay) : undefined
  if (estDays != null && daysLeft != null && estDays >= daysLeft) estDays = undefined
  const estDate = estDays != null ? addDays(today, estDays) : undefined
  const overdue = (daysLeft != null && daysLeft < 0) || (distanceLeft != null && distanceLeft <= 0)
  const { days: soonDays, distance: soonDist } = soonWindow(r, v)
  const dateSoon = daysLeft != null && daysLeft <= soonDays, distanceSoon = (distanceLeft != null && distanceLeft <= soonDist) || (estDays != null && estDays <= soonDays)
  const soon = dateSoon || distanceSoon
  const snoozed = r.snoozedUntil != null && r.snoozedUntil > today

  const parts: string[] = []
  if (overdue) {
    if (daysLeft != null && daysLeft < 0) parts.push(plural(-daysLeft, 'day'))
    if (distanceLeft != null && distanceLeft <= 0) parts.push(`${(-distanceLeft).toLocaleString(locale())} ${u}`)
  } else {
    if (daysLeft != null) parts.push(daysLeft === 0 ? tr('today') : tr('in {x}', { x: plural(daysLeft, 'day') }))
    if (distanceLeft != null) parts.push(tr('in {x}', { x: `${distanceLeft.toLocaleString(locale())} ${u}` }) + (estDays != null ? tr(' (about {x} at your usual driving)', { x: roughly(estDays) }) : ''))
    else if (at != null) parts.push(tr('at {x}', { x: `${at.toLocaleString(locale())} ${u}` }))
  }
  const state: DueState = overdue ? (snoozed ? 'snoozed' : 'overdue') : soon ? (snoozed ? 'snoozed' : 'soon') : 'ok'
  const lead = r.kind === 'tax' || r.kind === 'insurance' ? (overdue ? 'Ended' : 'Ends') : (overdue ? 'Overdue by' : 'Due')
  const when = overdue && lead === 'Ended' ? tr('{x} ago', { x: parts.join(' ') }) : parts.join(overdue ? tr(' and ') : tr(' or '))
  const text = state === 'snoozed' ? tr('Snoozed until {date}', { date: longDate(r.snoozedUntil!) }) : tr(`${lead} {when}`, { when })
  const short = overdue ? tr('Overdue')
    : estDays != null ? `~${roughly(estDays)}`
    : daysLeft != null && (distanceLeft == null || daysLeft <= 60) ? (daysLeft === 0 ? tr('Today') : daysLeft > 60 ? plural(Math.round(daysLeft / 30.4), 'month') : plural(daysLeft, 'day'))
    : distanceLeft != null ? `${distanceLeft.toLocaleString(locale())} ${u}`
    : daysLeft != null ? plural(Math.round(daysLeft / 30.4), 'month') : ''
  return { state, date, daysLeft, at, distanceLeft, estDate, estDays, text, short, dateSoon, distanceSoon, only: r.only ? true : undefined }
}

const rank: Record<DueState, number> = { overdue: 0, soon: 1, unknown: 2, ok: 3, snoozed: 4, off: 5 }
export function sortByDue<T extends { due: Due }>(list: T[]) {
  return list.sort((a, b) => rank[a.due.state] - rank[b.due.state] || (a.due.daysLeft ?? a.due.estDays ?? 99999) - (b.due.daysLeft ?? b.due.estDays ?? 99999))
}

/** How far through its interval a reminder is, 0..1 (undefined when we can't tell). */
export function progressOf(r: Reminder, due: Due): number | undefined {
  if (due.state === 'overdue') return 1
  if (r.every && due.distanceLeft != null) return 1 - due.distanceLeft / r.every
  if (due.daysLeft != null && due.date) {
    const total = r.lastDoneAt ? daysBetween(r.lastDoneAt, due.date) : r.everyMonths ? r.everyMonths * 30.4 : 365
    if (total > 0) return 1 - due.daysLeft / total
  }
  return undefined
}

// ---- actions ----
/** next = what the person put in the "next" boxes, when it differs from the rule. fixed = issues sorted at the same time. */
export interface DoneInfo { at?: string; reading?: number; cost?: number; next?: NextDue; fixed?: string[]; title?: string; /** taken from the inventory: how much of each item */ used?: { id: string; amount: number }[]; /** MOT advisories: each becomes an issue */ notes?: string[] }
export interface NextDue { date?: string; reading?: number }
export async function markDone(r: Reminder, v?: Vehicle, opts: DoneInfo = {}): Promise<() => Promise<void>> {
  const day = opts.at ?? todayDay(), reading = 'reading' in opts ? opts.reading : v?.mileage
  // A new reading goes with the vehicle's others; an older date never moves the current mileage.
  const { syncVehicleMileage } = await import('./history')
  const usedOf = (id: string) => opts.used!.find((u) => u.id === id)!.amount
  const tools = (await db.tools.bulkGet((opts.used ?? []).map((u) => u.id))).filter((t) => t != null)
  const mid = newId(), fresh = v && reading != null && reading !== v.mileage
  await db.reminders.update(r.id, donePatch(r, { at: day, reading, cost: opts.cost, title: opts.title, mileageId: fresh ? mid : undefined, ...(tools.length ? { items: tools.map((t) => ({ id: t.id, name: t.name, unit: t.unit, amount: usedOf(t.id) })) } : {}) }, opts.next))
  if (fresh) { await db.mileage.add({ id: mid, vehicleId: v.id, at: day === todayDay() ? now() : `${day}T12:00:00.000Z`, reading, unit: v.unit, work: true }); await syncVehicleMileage(v.id) }
  const unfix = opts.fixed?.length ? await fixFlags(opts.fixed, { at: day, reading }) : undefined
  for (const t of tools) await db.tools.update(t.id, { amount: Math.max(0, Number(((t.amount ?? 0) - usedOf(t.id)).toFixed(3))), updatedAt: now() })
  const flags = v ? (opts.notes ?? []).map((text): Flag => ({ id: newId(), vehicleId: v.id, text, when: 'next', createdAt: now(), updatedAt: now() })) : []
  await db.flags.bulkAdd(flags)
  return async () => { await db.reminders.put(r); await unfix?.(); await db.tools.bulkPut(tools); await db.flags.bulkDelete(flags.map((f) => f.id)); if (fresh) { await db.mileage.delete(mid); await syncVehicleMileage(v.id) } }
}
/** What changes on a reminder that was done: the same for Mark as done, Complete project and Add record. */
function donePatch(r: Reminder, entry: DoneEntry, next?: NextDue): Partial<Reminder> {
  const patch: Partial<Reminder> = { snoozedUntil: undefined, only: undefined, updatedAt: now() }
  const rule = nextAfter(r, entry), older = isOlder(r, entry)
  if (r.once) patch.off = true
  else if (afterDone(r)) {
    // An older record goes into the history, but never moves the count back.
    if (older) { delete patch.only; delete patch.snoozedUntil } else {
      patch.lastDoneAt = entry.at; patch.counted = undefined
      // Without a reading the miles can't be counted from the old one, or it would stay overdue.
      patch.lastDoneReading = entry.reading
      if (next && (next.date !== rule?.date || next.reading !== rule?.reading) && (next.date || next.reading != null)) patch.only = { date: next.date, at: next.reading }
    }
  } else if (older) { delete patch.only; delete patch.snoozedUntil } else {
    patch.dueDate = next?.date ?? rule?.date
    if (r.dueAt != null) patch.dueAt = next?.reading
  }
  const was: Was = { lastDoneAt: r.lastDoneAt, lastDoneReading: r.lastDoneReading, counted: r.counted, dueDate: r.dueDate, dueAt: r.dueAt, only: r.only, off: r.off, snoozedUntil: r.snoozedUntil }
  patch.history = [...(r.history ?? []), { ...entry, ...(patch.dueDate ? { newDate: patch.dueDate } : {}), was }]
  return patch
}

/**
 * Corrects (`to`) or takes back (no `to`) one line of a reminder's history. When that line is what the reminder counts from,
 * its last time and next one follow. A next date typed by hand stays. Older data has no `was`: then the line before it decides,
 * and without one a repeating reminder asks when it was last done.
 */
export function recountPatch(r: Reminder, index: number, to?: Pick<DoneEntry, 'at' | 'reading' | 'cost' | 'items'>): Partial<Reminder> {
  const old = r.history![index], rest = r.history!.filter((_, i) => i !== index)
  const latest = (l: DoneEntry[]) => [...l].sort((a, b) => dayOf(b.at).localeCompare(dayOf(a.at)))[0] as DoneEntry | undefined
  const before = latest(rest)
  const patch: Partial<Reminder> = { updatedAt: now() }
  // What the line after this one goes back to is now what this one went back to.
  const kept = !to && rest[index]?.was && old.was ? rest.map((h, i) => (i === index ? { ...h, was: old.was } : h)) : rest
  const next: DoneEntry | undefined = to && { ...old, ...to }
  const isNow = !before || dayOf(before.at) <= dayOf(old.at)
  if (r.once) { if (!to) patch.off = undefined }
  else if (afterDone(r)) {
    if (r.lastDoneAt && !r.counted && dayOf(r.lastDoneAt) === dayOf(old.at)) {
      const from: Partial<DoneEntry> | undefined = next && (!before || dayOf(before.at) <= next.at) ? next : before
      if (from) Object.assign(patch, { lastDoneAt: dayOf(from.at!), lastDoneReading: from.reading, counted: undefined })
      else Object.assign(patch, { lastDoneAt: old.was?.lastDoneAt, lastDoneReading: old.was?.lastDoneReading, counted: old.was?.counted })
      if (!to) patch.only = old.was?.only
    } else if (next && r.lastDoneAt && next.at > dayOf(r.lastDoneAt)) Object.assign(patch, { lastDoneAt: next.at, lastDoneReading: next.reading, counted: undefined })
  } else if (isNow && old.newDate && old.newDate === r.dueDate) {
    // The date it had before this line.
    const back = old.was ? old.was.dueDate : before?.newDate ?? addMonths(old.newDate, -(r.everyMonths ?? 12))
    if (!next) Object.assign(patch, { dueDate: back, ...(old.was ? { dueAt: old.was.dueAt, only: old.was.only } : {}) })
    else if (next.at !== dayOf(old.at) && nextAfter({ ...r, dueDate: back }, { at: dayOf(old.at) })?.date === old.newDate) {
      patch.dueDate = nextAfter({ ...r, dueDate: back }, next)?.date
      next.newDate = patch.dueDate
    }
  }
  patch.history = next ? r.history!.map((h, i) => (i === index ? next : h)) : kept
  return patch
}
/** The lines a project added (Complete project), taken back when it is reopened. Returns the undo. */
export async function takeBackFromJob(jobId: string): Promise<() => Promise<void>> {
  const before = (await db.reminders.toArray()).filter((r) => r.history?.some((h) => h.jobId === jobId))
  for (const r of before) await db.reminders.update(r.id, recountPatch(r, r.history!.findIndex((h) => h.jobId === jobId)))
  return async () => { await db.reminders.bulkPut(before) }
}
/** A deleted record that comes back (Recently deleted): it counts again when it is the newest. */
export function putBackRecord(r: Reminder, h: DoneEntry): Partial<Reminder> {
  const patch: Partial<Reminder> = { history: [...(r.history ?? []), h], updatedAt: now() }
  if (r.once) patch.off = true
  else if (afterDone(r)) { if (!r.lastDoneAt || r.counted || dayOf(h.at) >= dayOf(r.lastDoneAt)) Object.assign(patch, { lastDoneAt: dayOf(h.at), lastDoneReading: h.reading, counted: undefined, only: undefined }) }
  else if (h.newDate && (!r.dueDate || h.newDate > r.dueDate)) patch.dueDate = h.newDate
  return patch
}
/** Far more than usual since the last reading: probably a typo. How many more, or nothing. */
export function bigJump(v: Vehicle | undefined, n: number | undefined, day = todayDay()): number | undefined {
  if (v?.mileage == null || !v.mileageAt || n == null) return
  const more = n - v.mileage, k = v.unit === 'km' ? 1.6 : 1
  return more > 3000 * k && more > 1500 * k * (daysBetween(dayOf(v.mileageAt), day) / 30) ? more : undefined
}
/** What a mileage box starts with: the last reading, unless it is over a month old and would be a guess. */
export const freshMiles = (v?: Vehicle) => (v?.mileage != null && v.mileageAt && daysBetween(dayOf(v.mileageAt), todayDay()) <= 30 ? String(v.mileage) : '')

/** A record from before the last time it was done: kept in the history, but it doesn't change when the next one is due. */
export function isOlder(r: Reminder, done: { at: string }) {
  if (r.once || !done.at) return false
  if (afterDone(r)) return !r.counted && !!r.lastDoneAt && dayOf(r.lastDoneAt) > done.at
  if (r.history?.some((h) => dayOf(h.at) > done.at)) return true
  const next = r.kind === 'tax' || r.kind === 'insurance' ? undefined : nextAfter(r, done)?.date
  return !!next && !!r.dueDate && next < r.dueDate
}
/**
 * When it is next, once it has been done on that day at that reading (PAGE-RULES 3, "When the next one is due").
 * MOT: tested in the last month before it runs out keeps the old day (gov.uk/getting-an-mot); any other day gives a year minus a day.
 * Tax and insurance: the old end date plus the repeat. Everything else: the day and reading it was done, plus the repeat.
 */
export function nextAfter(r: Reminder, done: { at: string; reading?: number }): NextDue | undefined {
  if (r.once) return undefined
  const months = r.everyMonths ?? 12
  if (r.kind === 'mot') {
    const old = r.dueDate
    const early = old ? addDays(addMonths(old, -1), 1) : ''
    return { date: old && done.at >= early && done.at <= old ? addMonths(old, months) : addDays(addMonths(done.at, months), -1) }
  }
  if (!afterDone(r)) {
    const from = r.kind === 'tax' || r.kind === 'insurance' ? r.dueDate ?? done.at : done.at
    return { date: r.everyDays && !r.everyMonths ? addDays(from, r.everyDays) : addMonths(from, months) }
  }
  const date = r.everyMonths ? addMonths(done.at, r.everyMonths) : r.everyDays ? addDays(done.at, r.everyDays) : undefined
  return { date, reading: r.every != null && done.reading != null ? done.reading + r.every : undefined }
}
/** The last time it was really done: its newest history line, or the day it was set up with. */
export function lastTime(r: Reminder): { at: string; reading?: number } | undefined {
  const h = [...(r.history ?? [])].sort((a, b) => b.at.localeCompare(a.at))[0]
  const set = afterDone(r) && !r.counted && r.lastDoneAt ? { at: dayOf(r.lastDoneAt), reading: r.lastDoneReading } : undefined
  return h && (!set || dayOf(h.at) >= set.at) ? { at: dayOf(h.at), reading: h.reading } : set
}
export const setOff = (r: Reminder, off: boolean) => db.reminders.update(r.id, { off: off || undefined, snoozedUntil: undefined, updatedAt: now() })
/** For a service reminder with no starting point: count from today and the current reading. */
export const startToday = (r: Reminder, v?: Vehicle) => db.reminders.update(r.id, { lastDoneAt: todayDay(), lastDoneReading: v?.mileage, counted: true, updatedAt: now() })
export const snooze = (r: Reminder, days = 7) => db.reminders.update(r.id, { snoozedUntil: addDays(todayDay(), days), updatedAt: now() })

export function blankReminder(kind: ReminderKind, vehicleId?: string): Reminder {
  const t = now()
  if (kind === 'mileage') return { id: newId(), kind, vehicleId, title: kindLabel.mileage, everyDays: 14, remindDays: 0, createdAt: t, updatedAt: t }
  return { id: newId(), kind, vehicleId, title: kind === 'service' || kind === 'other' ? '' : kindLabel[kind], remindDays: kind === 'service' ? 14 : 30, createdAt: t, updatedAt: t }
}

/** All reminders with their due state, most urgent first. */
export async function loadDue(vehicleId?: string) {
  const [rs, vs, miles] = await Promise.all([
    vehicleId ? db.reminders.where('vehicleId').equals(vehicleId).toArray() : db.reminders.toArray(),
    db.vehicles.toArray(),
    vehicleId ? db.mileage.where('vehicleId').equals(vehicleId).toArray() : db.mileage.toArray(),
  ])
  const byId = new Map(vs.map((v) => [v.id, v]))
  const rates = new Map<string, number | undefined>()
  for (const v of vs) rates.set(v.id, ratePerDay(miles.filter((m) => m.vehicleId === v.id).map((m) => ({ ...m, reading: convertReading(m.reading, m.unit, v.unit) }))))
  // Skip reminders for archived or deleted vehicles.
  return sortByDue(rs.filter((r) => { if (!r.vehicleId) return true; const v = byId.get(r.vehicleId); return !!v && !v.archived })
    .map((r) => { const v = r.vehicleId ? byId.get(r.vehicleId) : undefined; return { r, v, due: dueOf(r, v, undefined, v ? rates.get(v.id) : undefined) } }))
}

/** A vehicle's usual distance per day, in its own unit. */
export async function usualPerDay(v: Vehicle) {
  const miles = await db.mileage.where('vehicleId').equals(v.id).toArray()
  return ratePerDay(miles.map((m) => ({ ...m, reading: convertReading(m.reading, m.unit, v.unit) })))
}

/** Delete a vehicle's reminders and reschedule phone notifications. Call when a vehicle is deleted. */
export async function removeRemindersFor(vehicleId: string) {
  await db.reminders.where('vehicleId').equals(vehicleId).delete()
  const { syncNotifications } = await import('./remindersNotify')
  await syncNotifications()
}

/**
 * Reminders that were fine at the old reading and are due soon or overdue at the new one.
 * For the "update mileage" form: show these straight after saving.
 */
export async function newlyDue(vehicleId: string, oldReading: number | undefined) {
  const v = await db.vehicles.get(vehicleId)
  if (!v) return []
  const list = await loadDue(vehicleId)
  const was = (r: Reminder) => dueOf(r, { ...v, mileage: oldReading }).state
  return list.filter((x) => (x.due.state === 'overdue' || x.due.state === 'soon') && x.r.every && x.due.state !== was(x.r))
}


/** An oil change or a service: the moment to look at the issues noted for the next service. */
export const isService = (r: Pick<Reminder, 'title' | 'kind'>) => r.kind !== 'mot' && r.kind !== 'tax' && r.kind !== 'insurance' && /\b(oil|service|ulei|revizie)\b/i.test(r.title)

// ---- for Finish job (Mark's FinishJob sheet) ----
/** Each entry is one thing, in English and Romanian (without accents). */
const jobWords = [['oil', 'ulei'], ['air filter', 'filtru de aer'], ['cabin filter', 'pollen filter', 'filtru de polen', 'filtru de habitaclu'], ['fuel filter', 'diesel filter', 'filtru de combustibil', 'filtru de motorina', 'filtru de benzina'], ['brake', 'fran'], ['coolant', 'antigel'], ['plug', 'bujii'], ['chain', 'lant'], ['sprocket', 'pinion'], ['tyre', 'tire', 'anvelop', 'cauciuc'], ['belt', 'curea'], ['battery', 'bateri'], ['wiper', 'stergato'], ['air con', 'aircon', 'aer conditionat'], ['gearbox', 'gear oil', 'transmission', 'transmisie', 'cutie de viteze', 'cutie automata', 'cutie manuala'], ['differential', 'diff oil', 'diferential'], ['fork', 'furca'], ['valve', 'supape'], ['mot', 'itp']]
/** Say little on their own: "Air con service" is not the oil service. Used only when nothing above matches. */
const looseWords = [['filter', 'filtru'], ['service', 'revizi']]
/** With one of these, "oil" isn't the engine's: gearbox oil, fork oil, chain oil. */
const ownOil = ['gearbox', 'differential', 'fork', 'chain']
function wordsIn(text: string): string[] {
  const found = jobWords.filter((w) => mentions(text, w)).map((w) => w[0])
  return found.some((w) => ownOil.includes(w)) ? found.filter((w) => w !== 'oil') : found
}
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
/** Starts a word, so "mot" doesn't match "motor" and "oil" doesn't match "foil". */
const mentions = (text: string, forms: string[]) => forms.some((w) => new RegExp(`(^|[^a-z])${w}${w.length < 4 ? '($|[^a-z])' : ''}`).test(text))

/** Counted things you own that this work uses up: oil and oil filters for an oil change, pads for brakes. */
export function stockFor(r: Reminder, tools: Tool[]) {
  const want = wordsIn(plain(r.title))
  if (!isService(r)) return []
  return tools.filter((t) => t.state === 'owned' && kindOf(t) === 'material' && tracked(t) && t.amount! > 0 && (!t.vehicleId || fitsShown(t).some((f) => f.vehicleId === r.vehicleId))
    && wordsIn(plain(t.name)).some((w) => want.includes(w)))
    .sort((a, b) => Number(!a.vehicleId) - Number(!b.vehicleId) || Number(!/^m?l$/i.test(a.unit ?? '')) - Number(!/^m?l$/i.test(b.unit ?? ''))).slice(0, 3)
}

/** Engine oil, so not gearbox or fork oil. */
export const isEngineOil = (title: string) => wordsIn(plain(title)).includes('oil')

/**
 * Reminders on the job's vehicle that this job probably covers, by shared key words
 * ("Oil and filter change" ↔ "Oil and filter"). Suggestions only: show them ticked and let the user untick.
 */
export async function remindersForJob(job: { title: string; vehicleId?: string }) {
  if (!job.vehicleId) return []
  const t = plain(job.title)
  const exact = wordsIn(t), words = exact.length ? exact : looseWords.filter((w) => mentions(t, w)).map((w) => w[0])
  if (!words.length) return []
  const rs = await db.reminders.where('vehicleId').equals(job.vehicleId).filter((r) => !r.off && r.kind !== 'tax' && r.kind !== 'insurance' && r.kind !== 'mileage').toArray()
  return rs.filter((r) => { const rt = plain(r.kind === 'mot' ? `${r.title} mot` : r.title), has = [...wordsIn(rt), ...looseWords.filter((w) => mentions(rt, w)).map((w) => w[0])]; return words.some((w) => has.includes(w)) })
}

/**
 * Mark reminders done from a finished job: restarts their count from that day and reading, logs history.
 * Pass the reading the user entered (saved to the vehicle separately by the caller). Cost is left out on purpose:
 * the job's own parts and shop cost already count in Spending.
 */
export async function markRemindersDoneFromJob(ids: string[], opts: { reading?: number; at?: string; jobId?: string; /** the "next" boxes, by reminder id */ next?: Record<string, NextDue> }) {
  const at = opts.at ?? todayDay()
  for (const id of ids) {
    const r = await db.reminders.get(id)
    if (!r) continue
    await db.reminders.update(id, donePatch(r, { at, reading: opts.reading, jobId: opts.jobId }, opts.next?.[id]))
  }
  const { syncNotifications } = await import('./remindersNotify')
  await syncNotifications()
}
