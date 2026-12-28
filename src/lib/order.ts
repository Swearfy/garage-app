import { useRemembered } from '../components/ui'
import { db, now, type Job, type JobStatus } from '../db'
import { tr } from '../i18n'

/** A project's status as the user sees it. Stored values stay: Now = In progress, Next = Planned, Later = Idea. */
export type When = 'now' | 'next' | 'later'
export type Status = When | 'paused' | 'done'
export const whenStatus: Record<When, JobStatus> = { now: 'In progress', next: 'Planned', later: 'Idea' }
export const statusOf = (j: Pick<Job, 'status' | 'doneAt'>): Status =>
  j.status === 'In progress' ? 'now' : j.status === 'Planned' ? 'next' : j.status === 'Idea' ? 'later'
    : j.status === 'Done' || j.status === 'Dropped' || (j.status === 'Sent to a shop' && j.doneAt) ? 'done' : 'paused'
/** The one name per status, everywhere. */
export const statusName: Record<Status, string> = { now: tr('In progress'), next: tr('Next'), later: tr('Later'), paused: tr('Paused'), done: tr('Completed') }
/** Undefined while paused, at a garage or completed. */
export const whenOf = (j: Job): When | undefined => { const s = statusOf(j); return s === 'paused' || s === 'done' ? undefined : s }
export const isOpen = (j: Job) => statusOf(j) !== 'done'

// ---------- Order ----------
export type ProjectSort = 'status' | 'changed' | 'added' | 'mine'
/** Remembered, and the same for every vehicle. */
export const useProjectSort = () => useRemembered<ProjectSort>('projects.sort', 'status')

const rank: Record<Status, number> = { now: 0, next: 1, later: 2, paused: 3, done: 4 }
const changed = (a: Job, b: Job) => b.updatedAt.localeCompare(a.updatedAt)
const added = (a: Job, b: Job) => b.createdAt.localeCompare(a.createdAt)
const byStatus = (a: Job, b: Job) => rank[statusOf(a)] - rank[statusOf(b)] || changed(a, b)
/** One without a place yet is new, and goes on top. */
const mine = (a: Job, b: Job) => (a.order ?? -1) - (b.order ?? -1) || added(a, b)

/** Open projects in the picked order. A new one is the last changed, so it tops its status by itself. */
export const sortProjects = (jobs: Job[], sort: ProjectSort) => jobs.filter(isOpen).sort({ status: byStatus, changed, added, mine }[sort])
/** In progress, Next, Later: the order used outside the vehicle page. */
export const inPageOrder = (jobs: Job[]) => sortProjects(jobs, 'status').filter(whenOf)

const siblings = (j: Job) => (j.vehicleId ? db.jobs.where('vehicleId').equals(j.vehicleId) : db.jobs.filter((x) => !x.vehicleId)).toArray()
const write = (ids: string[]) => db.transaction('rw', db.jobs, async () => { for (const [order, id] of ids.entries()) await db.jobs.update(id, { order }) })

/** Before My order existed, places were counted inside each status or missing. So the first time, it starts as the list looks by status. */
export async function startMyOrder() {
  if (await db.settings.get('projects.mine')) return
  const jobs = (await db.jobs.toArray()).filter(isOpen)
  for (const v of new Set(jobs.map((j) => j.vehicleId))) await write(sortProjects(jobs.filter((j) => j.vehicleId === v), 'status').map((j) => j.id))
  await db.settings.put({ key: 'projects.mine', value: true })
}
/** Saves My order from a list of ids. Returns the undo. Status and "last changed" stay as they are. */
export async function saveMyOrder(ids: string[]): Promise<() => Promise<void>> {
  const before = (await db.jobs.bulkGet(ids)).flatMap((j) => (j ? [[j.id, j.order] as const] : []))
  await write(ids)
  return () => db.transaction('rw', db.jobs, async () => { for (const [id, order] of before) await db.jobs.update(id, { order }) })
}
/** One place up or down in My order. Undefined when it is already at that end. */
export async function moveJob(job: Job, dir: 'up' | 'down') {
  const ids = sortProjects(await siblings(job), 'mine').map((j) => j.id)
  const from = ids.indexOf(job.id), to = from + (dir === 'up' ? -1 : 1)
  if (from < 0 || to < 0 || to >= ids.length) return undefined
  ;[ids[from], ids[to]] = [ids[to], ids[from]]
  return saveMyOrder(ids)
}

/** Sets In progress, Next or Later, also on a paused or completed project. Returns the undo. */
export async function setWhen(job: Job, when: When): Promise<() => Promise<unknown>> {
  const before = (await db.jobs.get(job.id))!
  await db.jobs.update(job.id, { status: whenStatus[when], quick: undefined, pausedReason: undefined, askAt: undefined, doneAt: undefined, doneReading: undefined, updatedAt: now() })
  return () => db.jobs.put(before)
}

/** Every open project as one list: by status, vehicles in the order added, no vehicle last. */
export function projectsInOrder(jobs: Job[], vehicles: { id: string; createdAt?: string }[]): Job[] {
  const cars = [...vehicles].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')).map((v) => v.id)
  const car = (j: Job) => { const i = cars.indexOf(j.vehicleId ?? ''); return i < 0 ? 1e6 : i }
  return jobs.filter(isOpen).sort((a, b) => rank[statusOf(a)] - rank[statusOf(b)] || car(a) - car(b) || changed(a, b))
}
