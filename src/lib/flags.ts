import { lastSection } from './jobStages'
import { keepDeleted } from './bin'
import { db, newId, now, today, type Flag, type Job, type Photo } from '../db'
import { showToast } from '../components/inplace'
import { tr } from '../i18n'
import { photoIdsOf } from './photoIds'

const rank: Record<Flag['when'], number> = { soon: 0, next: 1, someday: 2 }
const closed = (j: Job) => j.status === 'Done' || j.status === 'Dropped' || (j.status === 'Sent to a shop' && !!j.doneAt)
/**
 * Is it a project now, or a step of one? Then it isn't in Issues. Worked out from the project each time, so the issue comes
 * back by itself when that project is deleted, or completed with the step not ticked.
 */
export const flagIsAway = (f: Flag, job: Job | undefined) => !!job && !closed(job) && (!f.stepId || job.steps.some((s) => s.id === f.stepId))
/** Issues not fixed yet: Fix soon, Next service, Later, oldest first in each. Leave out the vehicle for all of them. */
export async function openFlags(vehicleId?: string): Promise<Flag[]> {
  const list = (vehicleId ? await db.flags.where('vehicleId').equals(vehicleId).toArray() : await db.flags.toArray()).filter((f) => !f.sortedAt)
  const jobs = new Map((await db.jobs.bulkGet([...new Set(list.flatMap((f) => (f.jobId ? [f.jobId] : [])))])).flatMap((j) => (j ? [[j.id, j] as const] : [])))
  return list.filter((f) => !flagIsAway(f, jobs.get(f.jobId ?? ''))).sort((a, b) => rank[a.when] - rank[b.when] || a.createdAt.localeCompare(b.createdAt))
}
export const flagTitle = (f: Pick<Flag, 'text'>) => f.text || tr('See the picture')

/** Marks an issue as fixed on that day and reading (today and the vehicle's last one if left out), with the step it became. Returns the undo. */
export async function fixFlag(f: Flag, done: { at?: string; reading?: number } = {}): Promise<() => Promise<void>> {
  const reading = done.reading ?? (f.vehicleId ? (await db.vehicles.get(f.vehicleId))?.mileage : undefined)
  const t = now(), job = f.jobId ? await db.jobs.get(f.jobId) : undefined
  // Back in Issues after its project closed or went: it was fixed by itself, so history shows it on its own line.
  const free = f.jobId && !flagIsAway(f, job) ? { jobId: undefined, stepId: undefined } : {}
  await db.flags.update(f.id, { sortedAt: done.at && done.at !== today() ? `${done.at}T12:00:00.000Z` : t, fixedReading: reading, updatedAt: t, ...free })
  const ticked = !('jobId' in free) && f.stepId && job?.steps.some((s) => s.id === f.stepId && !s.done)
  const setStep = async (on: boolean) => { const j = await db.jobs.get(job!.id); if (j) await db.jobs.update(j.id, { steps: j.steps.map((s) => (s.id === f.stepId ? { ...s, done: on } : s)) }) }
  if (ticked) await setStep(true)
  return async () => { await db.flags.put(f); if (ticked) await setStep(false) }
}
/** Not fixed after all: back in Issues (or in its project). Returns the undo. */
export async function reopenFlag(f: Flag): Promise<() => Promise<unknown>> {
  await db.flags.update(f.id, { sortedAt: undefined, fixedReading: undefined, updatedAt: now() })
  return () => db.flags.put(f)
}
/** A project closes on that day: the issue it was started from is fixed too. Steps not ticked leave theirs open. Returns the undo. */
export async function settleFlags(jobId: string, done: { at?: string; reading?: number }): Promise<() => Promise<void>> {
  const mine = await db.flags.filter((f) => f.jobId === jobId && !f.stepId && !f.sortedAt).toArray(), t = now()
  for (const f of mine) await db.flags.update(f.id, { sortedAt: done.at && done.at !== today() ? `${done.at}T12:00:00.000Z` : t, fixedReading: done.reading, updatedAt: t })
  return async () => { await db.flags.bulkPut(mine) }
}
/** The project is reopened, so is that issue. Returns the undo. */
export async function unsettleFlags(jobId: string): Promise<() => Promise<void>> {
  const mine = await db.flags.filter((f) => f.jobId === jobId && !f.stepId && !!f.sortedAt).toArray()
  for (const f of mine) await db.flags.update(f.id, { sortedAt: undefined, fixedReading: undefined, updatedAt: now() })
  return async () => { await db.flags.bulkPut(mine) }
}
export async function fixFlags(ids: string[], done: { at?: string; reading?: number } = {}) {
  const undo: (() => Promise<void>)[] = []
  for (const f of await db.flags.bulkGet(ids)) if (f && !f.sortedAt) undo.push(await fixFlag(f, done))
  return async () => { for (const u of undo) await u() }
}
/** Fixed, with a message and Undo. */
export async function sortFlag(f: Flag) { showToast(tr('Sorted'), await fixFlag(f)) }

/** The issue a step came from, if any. */
export const flagOfStep = (stepId: string) => db.flags.filter((f) => f.stepId === stepId).first()

const copiesOf = async (f: Flag, jobId: string): Promise<Photo[]> => (await photosOf(f)).map((p) => ({ ...p, id: newId(), jobId, createdAt: now() }))

/** Puts an issue into a project as a step, with a copy of its photos. The issue keeps its own, for when it comes back. Returns the undo. */
export async function flagToProject(f: Flag, to: Job): Promise<() => Promise<void>> {
  const t = now(), stepId = newId(), copies = await copiesOf(f, to.id), was = (await db.jobs.get(to.id))!
  await db.transaction('rw', db.jobs, db.flags, db.photos, async () => {
    await db.photos.bulkAdd(copies)
    await db.jobs.update(to.id, { steps: [...was.steps, { id: stepId, text: flagTitle(f), done: false, stageId: lastSection(was) }], updatedAt: t,
      ...(copies.length ? { log: [...(was.log ?? []), ...copies.map((p) => ({ id: newId(), at: t, stepId, photoId: p.id }))] } : {}) })
    await db.flags.update(f.id, { jobId: to.id, stepId, updatedAt: t })
  })
  return async () => { await db.flags.put(f); await db.photos.bulkDelete(copies.map((p) => p.id)); await db.jobs.put(was) }
}
/** The issue becomes a project of its own, in progress. Returns its id and the undo. */
export async function flagAsProject(f: Flag): Promise<{ jobId: string; undo: () => Promise<void> }> {
  const t = now(), id = newId(), copies = await copiesOf(f, id)
  await db.transaction('rw', db.jobs, db.flags, db.photos, async () => {
    await db.photos.bulkAdd(copies)
    await db.jobs.add({ id, title: f.text || tr('Issue'), vehicleId: f.vehicleId, status: 'In progress', steps: [], toolIds: [], parts: [], createdAt: t, updatedAt: t,
      log: copies.length ? copies.map((p) => ({ id: newId(), at: t, photoId: p.id })) : undefined })
    await db.flags.update(f.id, { jobId: id, stepId: undefined, updatedAt: t })
  })
  return { jobId: id, undo: async () => { await db.flags.put(f); await db.photos.bulkDelete(copies.map((p) => p.id)); await db.jobs.delete(id) } }
}
/** The same thing again: a new issue from today with the same words. The old one stays in history. */
export async function flagAgain(f: Flag): Promise<{ id: string; undo: () => Promise<void> }> {
  const id = newId(), t = now()
  await db.flags.add({ id, text: f.text, when: f.when, vehicleId: f.vehicleId, createdAt: t, updatedAt: t })
  return { id, undo: () => db.flags.delete(id) }
}
const photosOf = async (f: Flag) => (await db.photos.bulkGet(photoIdsOf(f))).filter((p) => p != null)
/** With its pictures, so nothing is left behind. */
export async function deleteFlag(f: Flag) {
  const photos = await photosOf(f)
  await keepDeleted('issue', flagTitle(f), [{ table: 'flags', value: f }, ...photos.map((value) => ({ table: 'photos', value }))])
  await db.transaction('rw', db.flags, db.photos, async () => { await db.flags.delete(f.id); await db.photos.bulkDelete(photoIdsOf(f)) })
  showToast(tr('Deleted'), async () => { await db.photos.bulkPut(photos); await db.flags.put(f) })
}
export async function removeFlagsFor(vehicleId: string) {
  const list = await db.flags.where('vehicleId').equals(vehicleId).toArray()
  await db.photos.bulkDelete(list.flatMap(photoIdsOf))
  await db.flags.bulkDelete(list.map((f) => f.id))
}
