import { similarName } from './dupes'
import { db, now, today, type EngineSwap, type ExtraSpend, type Flag, type Job, type MileageEntry, type Vehicle, dayOf } from '../db'
import { kindLabel, lastTime, loadDue, remindersForJob, type DoneEntry, type Due, type Reminder } from './reminders'
import { jobSpent } from './stuff'
import { flagTitle } from './flags'
import { convertReading } from './units'
import { tr } from '../i18n'

/** One line of Car history. Projects open their page; the rest open a small form. */
export type HistoryRow = { key: string; day: string; /** when it was written down, for the order within one day */ added: string; title: string; reading?: number; cost?: number } & (
  | { kind: 'job'; job: Job }
  | { kind: 'done'; /** oil, belts, tyres, or written down with + Record: not the MOT, tax or a date of your own */ service: boolean; reminderId: string; index: number; entry: DoneEntry }
  | { kind: 'miles'; entry: MileageEntry; onWork: boolean }
  | { kind: 'cost'; spend: ExtraSpend }
  | { kind: 'fixed'; flag: Flag }
  | { kind: 'engine'; swap: EngineSwap }
  | { kind: 'typed'; reminderId: string }
)
/** What a line is, as said under its name and in Filter. */
export type HistoryKind = 'service' | 'reminder' | 'project' | 'fixed' | 'expense' | 'engine' | 'miles'
export const historyKinds: Record<HistoryKind, string> = { service: tr('Service'), reminder: tr('Reminder'), project: tr('Project'), fixed: tr('Issue fixed'), expense: tr('Expense'), engine: tr('Engine'), miles: tr('Mileage') }
/** Work written down afterwards with + Record: a completed job with nothing in it but its name, day and cost. */
export const isRecord = (j: Job) => finished(j) && !j.steps.length && !j.toolIds.length && !j.parts.length && !j.notes?.trim() && !j.log?.length && !j.coverPhotoId && !j.startedAt
export const kindOfRow = (r: HistoryRow): HistoryKind =>
  r.kind === 'job' ? (isRecord(r.job) ? 'service' : 'project') : r.kind === 'done' ? (r.service ? 'service' : 'reminder') : r.kind === 'cost' ? 'expense' : r.kind === 'typed' ? 'service' : r.kind
/** Last done: something that comes round again, or a job done once. */
export interface LastDone { key: string; title: string; day?: string; reading?: number; r?: Reminder; due?: Due; job?: Job }

/** The mileage when something was done. With a time it is what the vehicle had right then, so miles added later that day don't change it. */
export function readingWhen(miles: MileageEntry[], when: string, isWork: (m: MileageEntry) => boolean): number | undefined {
  const own = when.length > 10 ? miles.find((m) => m.at === when) : undefined
  return own ? own.reading : newestReading(miles.filter((m) => (when.length > 10 ? m.at <= when : dayOf(m.at) <= when)), isWork)?.reading
}
/** The mileage on a finished project's line: what was saved with it, else (older ones) what the vehicle had right then. */
export const doneReadingOf = (j: Job, miles: MileageEntry[], isWork: (m: MileageEntry) => boolean) =>
  j.doneReading !== undefined ? j.doneReading ?? undefined : readingWhen(miles, j.doneAt ?? j.updatedAt, isWork)

/** The reading that counts, of a list by date and in one unit: the newest, but a lower number that was written down with a piece of work is left out. */
const newestReading = (miles: MileageEntry[], isWork: (m: MileageEntry) => boolean) =>
  miles.reduce<MileageEntry | undefined>((was, m) => (was && m.reading < was.reading && isWork(m) ? was : m), undefined)
/** Which readings came with a piece of work. Older ones aren't marked: they have the moment of a project, or a reminder's record points to them. */
export function workReadings(jobs: Job[], reminders: Reminder[]) {
  const known = new Set([...jobs.map((j) => j.doneAt), ...reminders.flatMap((r) => (r.history ?? []).map((h) => h.mileageId))].filter(Boolean))
  return (m: MileageEntry) => !!m.work || known.has(m.id) || known.has(m.at)
}

const finished = (j: Job) => j.status === 'Done' || (j.status === 'Sent to a shop' && !!j.doneAt)

export async function loadHistory(vehicleId: string) {
  const [v, jobs, due, raw, spends, flags] = await Promise.all([
    db.vehicles.get(vehicleId), db.jobs.where('vehicleId').equals(vehicleId).filter(finished).toArray(), loadDue(vehicleId),
    db.mileage.where('vehicleId').equals(vehicleId).sortBy('at'), db.spends.where('vehicleId').equals(vehicleId).toArray(),
    db.flags.where('vehicleId').equals(vehicleId).filter((f) => !!f.sortedAt).toArray(),
  ])
  // Every reading in the vehicle's own unit, whatever it was typed in.
  const miles = v ? raw.map((m) => ({ ...m, reading: convertReading(m.reading, m.unit, v.unit), unit: v.unit })) : raw
  const isWork = workReadings(jobs, due.map((x) => x.r)), readingAt = (when: string) => readingWhen(miles, when, isWork)
  const rows: HistoryRow[] = [], jobDay = (j: Job) => dayOf((j.doneAt ?? j.updatedAt))
  for (const j of jobs) rows.push({ key: j.id, kind: 'job', day: jobDay(j), title: j.title, reading: doneReadingOf(j, miles, isWork), cost: jobSpent(j, spends) || undefined, job: j, added: isRecord(j) ? j.createdAt : j.doneAt ?? j.updatedAt })
  const doneBy = new Set(jobs.map((j) => j.id))
  for (const { r } of due) for (const [i, h] of (r.history ?? []).entries()) {
    if (h.jobId && doneBy.has(h.jobId)) continue // the project that did it is already a line
    const title = h.title ? h.title : r.kind === 'service' || r.kind === 'other' ? r.title : r.kind === 'mot' ? tr('MOT passed') : tr('{x} renewed', { x: kindLabel[r.kind] })
    rows.push({ key: `${r.id}-${i}`, kind: 'done', day: dayOf(h.at), title, reading: h.reading, cost: h.cost, service: r.kind === 'service' || !!h.title, reminderId: r.id, index: i, entry: h, added: h.at.length > 10 ? h.at : (i === r.history!.length - 1 ? r.updatedAt : raw.find((m) => m.id === h.mileageId)?.at) ?? h.at })
  }
  // An issue that became a project is on that project's line.
  for (const f of flags) if (!f.jobId || !doneBy.has(f.jobId)) rows.push({ key: f.id, kind: 'fixed', day: dayOf(f.sortedAt!), title: fixedTitle(f), reading: f.fixedReading ?? readingAt(f.sortedAt!), flag: f, added: f.sortedAt! })
  for (const s of v?.engines ?? []) rows.push({ key: s.id, kind: 'engine', day: s.day, title: tr('Engine changed'), reading: s.display, cost: s.cost, swap: s, added: s.day })
  // Miles typed in with a piece of work are on that line already; the Miles filter still shows them by themselves.
  const onWork = new Set(rows.map((r) => `${r.day} ${r.reading}`))
  for (const m of miles) rows.push({ key: m.id, kind: 'miles', day: dayOf(m.at), title: v?.unit === 'km' ? tr('Km added') : tr('Miles added'), reading: m.reading, entry: m, added: m.at, onWork: onWork.has(`${dayOf(m.at)} ${m.reading}`) })
  // What was bought for a project is on that project's line, which comes once it is completed.
  const onProject = new Set((await db.jobs.toArray()).map((j) => j.id))
  for (const s of spends) if (!s.projectId || !onProject.has(s.projectId)) rows.push({ key: s.id, kind: 'cost', day: s.day, title: s.label, cost: s.amount, spend: s, added: s.createdAt })
  rows.sort((a, b) => b.day.localeCompare(a.day) || b.added.localeCompare(a.added) || (b.reading ?? 0) - (a.reading ?? 0))

  const again: LastDone[] = due.filter(({ r }) => r.kind !== 'mileage' && !r.once && !r.off).map(({ r, due: d }) => {
    const last = lastTime(r)
    return { key: r.id, title: r.title, day: last?.at, reading: last ? last.reading : r.counted ? undefined : r.lastDoneReading, r, due: d }
  }).filter((x) => (x.day ? dayOf(x.day) <= today() : x.reading != null)) // only what has been done; what is coming is under Upcoming
  // Jobs that no reminder covers, newest first, each name once.
  const once: LastDone[] = [], seen = new Set<string>()
  for (const j of [...jobs].sort((a, b) => jobDay(b).localeCompare(jobDay(a)))) {
    const name = j.title.trim().toLowerCase()
    if (seen.has(name) || (await remindersForJob(j)).length) continue
    seen.add(name); once.push({ key: j.id, title: j.title, day: jobDay(j), reading: doneReadingOf(j, miles, isWork), job: j })
  }
  return { v, rows, miles, again, once }
}

/** The newest line of each thing that was done, so "when did I last do this" is one short list. One that was only typed in on its reminder gets a line too. */
export function lastOfEach({ rows, again, once }: Pick<Awaited<ReturnType<typeof loadHistory>>, 'rows' | 'again' | 'once'>): HistoryRow[] {
  return [...again, ...once].flatMap((x) => {
    const day = dayOf(x.day ?? ''), r = x.r
    const row = rows.find((y) => (x.job ? y.kind === 'job' && y.job.id === x.job.id : y.day === day && (y.kind === 'done' ? y.reminderId === r!.id : y.kind === 'job' && !!r!.history?.some((h) => h.jobId === y.job.id))))
    return row ? [row] : r ? [{ key: `last-${r.id}`, kind: 'typed' as const, day, title: x.title, reading: x.reading, reminderId: r.id, added: '' }] : []
  })
}

/** "Fixed: rear light" */
export const fixedTitle = (f: Flag) => tr('Fixed: {x}', { x: flagTitle(f) })

/** The last time this was done, from Service history: a completed project, or a reminder that was marked done. 'oil' = any oil change. */
export async function lastWork(vehicleId: string, what: string) {
  const match = (title: string) => (what === 'oil' ? /\b(oil|ulei\w*)\b/i.test(title) && !/(chain|lanț|fork|furc)/i.test(title) : similarName(title, what))
  const row = (await loadHistory(vehicleId)).rows.find((r) => (r.kind === 'job' || r.kind === 'done') && match(r.title))
  return row && { day: row.day, reading: row.reading, jobId: row.kind === 'job' ? row.job.id : undefined }
}

/**
 * After a reading changes or goes, the vehicle's miles are the newest reading left (so they can go down).
 * A lower number written down with a piece of work stays on that work only: a record never lowers the vehicle's miles.
 */
export async function syncVehicleMileage(vehicleId: string) {
  const [all, jobs, reminders, v] = await Promise.all([db.mileage.where('vehicleId').equals(vehicleId).sortBy('at'), db.jobs.where('vehicleId').equals(vehicleId).toArray(), db.reminders.where('vehicleId').equals(vehicleId).toArray(), db.vehicles.get(vehicleId)])
  const last = newestReading(all.map((m) => ({ ...m, reading: convertReading(m.reading, m.unit, v?.unit ?? m.unit) })), workReadings(jobs, reminders))
  await db.vehicles.update(vehicleId, { mileage: last?.reading, mileageAt: last?.at, updatedAt: now() } satisfies Partial<Vehicle>)
}
