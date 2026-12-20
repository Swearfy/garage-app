import { db, newId, now, type Vehicle } from '../db'
import { convertReading } from './units'
import { locale } from '../i18n'
import { tr } from '../i18n'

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
  /** One-off or fixed reminders: due at this reading (vehicle's unit), with or without a date. Whichever comes first. */
  dueAt?: number
  /** Does not repeat: marking it done turns it off instead of moving the date on. */
  once?: boolean
  /** Date reminders: MOT due date, tax or insurance end date (YYYY-MM-DD). */
  dueDate?: string
  /** "Only this one": a date and/or reading for the current round only. Marking it done drops it and the usual rule carries on. */
  only?: { date?: string; at?: number }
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
export interface DoneEntry { at: string; reading?: number; newDate?: string; cost?: number }

/** Repeats counted from when it was last done (oil, tyres), as opposed to a fixed date (MOT) or a one-off. */
export const afterDone = (r: Pick<Reminder, 'kind' | 'dueDate' | 'once'>) => !r.once && (r.kind === 'service' || (r.kind === 'other' && !r.dueDate))

export const kindLabel: Record<ReminderKind, string> = { service: tr('Service'), mot: tr('MOT'), tax: tr('Tax'), insurance: tr('Insurance'), other: tr('Other date'), mileage: tr('Update the mileage') }

// ---- dates (local, YYYY-MM-DD) ----
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const todayDay = () => isoDay(new Date())
export const parseDay = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d) }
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
}

const unitWord = (u: Vehicle['unit'] | undefined) => (u === 'km' ? 'km' : tr('miles'))
const plural = (n: number, w: 'day' | 'week' | 'month') => tr(`{n} ${w}`, { n })
const roughly = (days: number) => (days < 14 ? plural(days, 'day') : days < 60 ? plural(Math.round(days / 7), 'week') : plural(Math.round(days / 30.4), 'month'))

/** Usual distance per day from mileage readings (first and last, at least 14 days apart). */
export function ratePerDay(entries: { at: string; reading: number }[]) {
  if (entries.length < 2) return undefined
  const sorted = [...entries].sort((a, b) => a.at.localeCompare(b.at))
  const a = sorted[0], b = sorted[sorted.length - 1]
  const days = daysBetween(a.at.slice(0, 10), b.at.slice(0, 10))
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

/** Laid up: only MOT, tax and insurance still apply, and none of them when it's on SORN. */
export const stillApplies = (r: Reminder, v: Vehicle) => !v.laidUp || (!v.laidUp.sorn && (r.kind === 'mot' || r.kind === 'tax' || r.kind === 'insurance'))

/** Whichever comes first: date or distance. */
export function dueOf(r: Reminder, v?: Vehicle, today = todayDay(), perDay?: number): Due {
  if (r.off) return { state: 'off', text: tr('Turned off'), short: tr('Off') }
  if (v?.laidUp && !stillApplies(r, v)) return { state: 'off', text: tr('Paused while laid up'), short: tr('Paused') }
  let date: string | undefined
  let at: number | undefined
  if (afterDone(r)) {
    if (r.lastDoneAt && r.everyMonths) date = addMonths(r.lastDoneAt, r.everyMonths)
    else if (r.lastDoneAt && r.everyDays) date = addDays(r.lastDoneAt, r.everyDays)
    if (r.lastDoneReading != null && r.every) at = r.lastDoneReading + r.every
  } else if (r.kind === 'mileage') {
    date = addDays((v?.mileageAt ?? r.createdAt).slice(0, 10), r.everyDays ?? 14)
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
  const soon = (daysLeft != null && daysLeft <= soonDays) || (distanceLeft != null && distanceLeft <= soonDist) || (estDays != null && estDays <= soonDays)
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
  return { state, date, daysLeft, at, distanceLeft, estDate, estDays, text, short, only: r.only ? true : undefined }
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
export async function markDone(r: Reminder, v?: Vehicle, opts: { newEnd?: string; cost?: number } = {}) {
  const { newEnd, cost } = opts
  const day = todayDay()
  const patch: Partial<Reminder> = { snoozedUntil: undefined, only: undefined, updatedAt: now() }
  const entry: DoneEntry = { at: day, reading: v?.mileage, cost }
  if (r.once) {
    patch.off = true
  } else if (afterDone(r)) {
    patch.lastDoneAt = day
    if (v?.mileage != null) patch.lastDoneReading = v.mileage
  } else {
    // MOT: next one is a year after the old due date (you can MOT up to a month early and keep the date).
    patch.dueDate = newEnd ?? nextFixed(r, day)
  }
  if (patch.dueDate) entry.newDate = patch.dueDate
  patch.history = [...(r.history ?? []), entry]
  await db.reminders.update(r.id, patch)
}
/** Same date each time: the next due date after this one (every year unless the reminder says otherwise). */
export const nextFixed = (r: Reminder, day = todayDay()) => r.everyDays && !r.everyMonths ? addDays(r.dueDate ?? day, r.everyDays) : addMonths(r.dueDate ?? day, r.everyMonths ?? 12)
export const setOff = (r: Reminder, off: boolean) => db.reminders.update(r.id, { off: off || undefined, snoozedUntil: undefined, updatedAt: now() })
/** For a service reminder with no starting point: count from today and the current reading. */
export const startToday = (r: Reminder, v?: Vehicle) => db.reminders.update(r.id, { lastDoneAt: todayDay(), lastDoneReading: v?.mileage, updatedAt: now() })
export const snooze = (r: Reminder, days = 7) => db.reminders.update(r.id, { snoozedUntil: addDays(todayDay(), days), updatedAt: now() })

export function blankReminder(kind: ReminderKind, vehicleId?: string): Reminder {
  const t = now()
  if (kind === 'mileage') return { id: newId(), kind, vehicleId, title: kindLabel.mileage, everyDays: 14, remindDays: 0, createdAt: t, updatedAt: t }
  return { id: newId(), kind, vehicleId, title: kind === 'service' ? '' : kindLabel[kind], remindDays: kind === 'service' ? 14 : 30, createdAt: t, updatedAt: t }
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


// ---- for Finish job (Mark's FinishJob sheet) ----
const jobWords = ['oil', 'filter', 'brake', 'coolant', 'plug', 'chain', 'sprocket', 'tyre', 'tire', 'belt', 'battery', 'wiper', 'air con', 'aircon', 'gearbox', 'fork', 'valve', 'service', 'mot']

/**
 * Reminders on the job's vehicle that this job probably covers, by shared key words
 * ("Oil and filter change" ↔ "Oil and filter"). Suggestions only: show them ticked and let the user untick.
 */
export async function remindersForJob(job: { title: string; vehicleId?: string }) {
  if (!job.vehicleId) return []
  const t = job.title.toLowerCase()
  const words = jobWords.filter((w) => t.includes(w))
  if (!words.length) return []
  const rs = await db.reminders.where('vehicleId').equals(job.vehicleId).filter((r) => !r.off && r.kind !== 'tax' && r.kind !== 'insurance' && r.kind !== 'mileage').toArray()
  return rs.filter((r) => { const rt = `${r.title} ${r.kind}`.toLowerCase(); return words.some((w) => rt.includes(w)) })
}

/**
 * Mark reminders done from a finished job: restarts their count from that day and reading, logs history.
 * Pass the reading the user entered (saved to the vehicle separately by the caller). Cost is left out on purpose:
 * the job's own parts and shop cost already count in Spending.
 */
export async function markRemindersDoneFromJob(ids: string[], opts: { reading?: number; at?: string; jobId?: string }) {
  const at = opts.at ?? todayDay()
  for (const id of ids) {
    const r = await db.reminders.get(id)
    if (!r) continue
    const entry: DoneEntry = { at, reading: opts.reading }
    const patch: Partial<Reminder> = { snoozedUntil: undefined, only: undefined, updatedAt: now(), history: [...(r.history ?? []), entry] }
    if (r.once) patch.off = true
    else if (!afterDone(r)) patch.dueDate = nextFixed(r, at)
    else { patch.lastDoneAt = at; if (opts.reading != null) patch.lastDoneReading = opts.reading }
    await db.reminders.update(id, patch)
  }
  const { syncNotifications } = await import('./remindersNotify')
  await syncNotifications()
}
