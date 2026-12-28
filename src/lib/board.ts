import { db, newId, now, type Job, type JobStatus } from '../db'
import { showToast } from '../components/inplace'
import { money, tr } from '../i18n'

/** Mark v9: the vehicle board. Lanes come from the job's status, so the rest of the app stays in step. */
export type Lane = 'ideas' | 'next' | 'doing' | 'paused' | 'done' | 'dropped'
export const lanes: { value: Exclude<Lane, 'done'>; label: string }[] = [
  { value: 'ideas', label: tr('Ideas') }, { value: 'next', label: tr('Next') }, { value: 'doing', label: tr('Doing') }, { value: 'paused', label: tr('Paused') },
]
export function laneOf(s: JobStatus): Lane {
  if (s === 'Idea') return 'ideas'
  if (s === 'In progress') return 'doing'
  if (s === 'Paused') return 'paused'
  if (s === 'Dropped') return 'dropped'
  if (s === 'Done' || s === 'Sent to a shop') return 'done'
  return 'next' // Planned, Waiting for tools or parts
}
export const laneStatus: Record<Exclude<Lane, 'done' | 'dropped'>, JobStatus> = { ideas: 'Idea', next: 'Planned', doing: 'In progress', paused: 'Paused' }

/** Next lane order: by `order`, then oldest first. */
export const byOrder = (a: Job, b: Job) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.createdAt.localeCompare(b.createdAt)

/** Move a job up or down within its lane on this vehicle (rewrites order 0..n). */
/** The board for things not tied to a vehicle (Anya 22:12: "General"). */
/** On the board (not finished, not dropped). */
export const isOpenLane = (s: JobStatus) => { const l = laneOf(s); return l !== 'done' && l !== 'dropped' }
export const GENERAL = 'general'
export const jobsFor = (vehicleId: string) =>
  vehicleId === GENERAL ? db.jobs.filter((j) => !j.vehicleId).toArray() : db.jobs.where('vehicleId').equals(vehicleId).toArray()

/** "2 doing · 1 paused · next: Rust · 3 ideas" */
export async function boardSummary(vehicleId: string) {
  const jobs = await jobsFor(vehicleId)
  const n = (l: string) => jobs.filter((j) => laneOf(j.status) === l).length
  const next = jobs.filter((j) => laneOf(j.status) === 'next').sort(byOrder)[0]
  return [n('doing') && tr('{n} doing', { n: n('doing') }), n('paused') && tr('{n} paused', { n: n('paused') }), next && tr('next: {x}', { x: next.title }), n('ideas') && tr('{n} idea', { n: n('ideas') })].filter(Boolean).join(' · ')
}

export async function moveInLane(job: Job, dir: -1 | 1) {
  const lane = laneOf(job.status)
  const list = (await jobsFor(job.vehicleId ?? GENERAL)).filter((j) => laneOf(j.status) === lane).sort(byOrder)
  const i = list.findIndex((j) => j.id === job.id), k = i + dir
  if (i < 0 || k < 0 || k >= list.length) return
  ;[list[i], list[k]] = [list[k], list[i]]
  await setOrder(list.map((j) => j.id))
}

/** Write a lane's new order (0..n) from a list of ids; Undo puts the old order back. */
export async function setOrder(ids: string[]) {
  const before = (await db.jobs.bulkGet(ids)).map((j) => [j!.id, j!.order] as const)
  await db.transaction('rw', db.jobs, async () => { for (const [n, id] of ids.entries()) await db.jobs.update(id, { order: n }) })
  showToast(tr('Order saved'), () => db.transaction('rw', db.jobs, async () => { for (const [id, o] of before) await db.jobs.update(id, { order: o }) }))
}

export async function setLane(job: Job, lane: Exclude<Lane, 'done' | 'dropped'>, pausedReason?: string) {
  await db.jobs.update(job.id, { status: laneStatus[lane], pausedReason: lane === 'paused' ? pausedReason ?? job.pausedReason : undefined, updatedAt: now() })
}

/** Quick capture: a one-line idea on a vehicle's board (or no vehicle). */
export async function jotIdea(title: string, vehicleId?: string) {
  const id = newId()
  await db.jobs.add({ id, title: title.trim(), vehicleId, status: 'Idea', quick: true, steps: [], toolIds: [], parts: [], createdAt: now(), updatedAt: now() })
  return id
}

/** One calm line under a job on the board. Never a countdown. */
export function jobLine(j: Job, _all: Job[]): string {
  if (j.status === 'Paused') return j.pausedReason ? tr('Paused: {x}', { x: j.pausedReason }) : tr('Paused')
  const bits: string[] = []
  if (j.stages?.length) {
    const doneStages = j.stages.filter((s) => { const st = j.steps.filter((x) => x.stageId === s.id); return st.length > 0 && st.every((x) => x.done) }).length
    bits.push(tr('{done} of {n} stages', { done: doneStages, n: j.stages.length }))
  } else if (j.steps.length) bits.push(tr('{done} of {n} steps', { done: j.steps.filter((s) => s.done).length, n: j.steps.length }))
  const toBuy = j.parts.filter((p) => !p.bought)
  if (toBuy.length) { const t = toBuy.reduce((s, p) => s + (p.price ?? 0), 0); bits.push(tr('{n} to buy', { n: toBuy.length }) + (t ? ` · ${money(t)}` : '')) }
  // The status chip beside this line already says Idea / Waiting for kit.
  return bits.join(' · ') || (j.status === 'Idea' || j.status === 'Waiting for tools or parts' ? '' : tr('Not started'))
}
