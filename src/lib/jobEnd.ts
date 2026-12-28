import { db, newId, now, dayOf, type ExtraSpend, type Job, type JobPart, type Tool } from '../db'
import { keepProject } from './bin'
import { fitsPatch } from './fits'
import { settleFlags, unsettleFlags } from './flags'
import { setWhen, statusOf } from './order'
import { takeBackFromJob } from './reminders'
import { tr } from '../i18n'
import { amountPlain, jobSpent, kindOf, measured, priceOf, stockPlan, tracked, wantedCount } from './stuff'

/** What happens to a project's things when it closes: completed or deleted. */

const openElsewhere = async (itemId: string, jobId: string) => !!(await db.jobs.filter((x) => x.id !== jobId && x.status !== 'Done' && x.status !== 'Dropped' && x.parts.some((q) => q.itemId === itemId && !q.bought && q.used === undefined)).count())
export const wantedElsewhere = openElsewhere

/** The lines still waiting to be bought. Counted stock keeps bought=false after a tick, so there the shortage decides. */
export function unboughtParts(job: Job, tools: Tool[], jobs: Job[], vehicles: Parameters<typeof stockPlan>[2]): JobPart[] {
  const stock = stockPlan(jobs, tools, vehicles)
  return job.parts.filter((p) => {
    const t = tools.find((x) => x.id === p.itemId)
    if (p.used !== undefined) return false
    if (t && tracked(t)) return (stock.byPart.get(p.id)?.short ?? 0) >= (p.qty ?? 1)
    return !p.bought && t?.state !== 'owned'
  })
}

/**
 * The project closes, so its line no longer puts this on the wishlist: the item itself has to hold it.
 * It costs there what it cost here: a counted material keeps its price for one and says how many, a measured one has one
 * price for all of it.
 * `was` gets the items as they were, `made` the ids of new ones, for Undo.
 */
export async function keepWanted(job: Job, p: JobPart, was: Tool[], made: string[]): Promise<JobPart> {
  const t = p.itemId ? await db.tools.get(p.itemId) : undefined
  // Counted stock with some left is still Owned: nothing to change on it.
  if (t && ((await openElsewhere(t.id, job.id)) || (t.state === 'owned' && tracked(t) && t.amount! > 0))) return p
  const qty = p.qty ?? 1, price = p.price ?? (t && priceOf(t))
  const kind = t ? kindOf(t) : (p as { kind?: string }).kind === 'tool' ? 'tool' : 'material'
  const tool = kind === 'tool'
  // On a parts list only: the project was what put it on the wishlist, so now it goes there itself.
  const listed = t?.state === 'listed'
  const much = !tool && (qty > 1 || (listed && measured(t))) ? (t?.unit && t.unit !== 'pcs' ? amountPlain(qty, t.unit) : String(qty)) : undefined
  const stock = !!t && tracked(t), counted = tool || !measured(t)
  // A count of its own, or none yet: it can say how many. Words like "Half a can" stay, with the price of all of it.
  const says = counted && (tool || !t?.ownedDetail || wantedCount({ ...t, state: 'wishlist' }) > 0)
  const all = price == null ? undefined : measured(t) ? price : stock && !t.priceEach ? price * (t.packSize ? Math.ceil(qty / t.packSize) : 1) : price * qty
  const cost = all == null ? undefined : Number((says ? all / qty : all).toFixed(2))
  if (t) {
    was.push(t)
    // Counted stock that ran out goes back on the wishlist.
    const ranOut = t.state === 'owned' && tracked(t)
    const more = much && (!t.ownedDetail || (says && wantedCount({ ...t, state: 'wishlist' }) < qty)) ? { ownedDetail: much } : tool && qty > (t.amount ?? 1) ? { amount: qty } : {}
    if (qty > 1 || ranOut || listed || p.price != null) await db.tools.update(t.id, { ...(ranOut || listed ? { state: 'wishlist' as const } : {}), ...(cost != null ? { price: cost, ...(says && !tool ? { priceEach: true } : {}) } : {}), ...more, updatedAt: now() })
    return p
  }
  const id = newId(); made.push(id)
  await db.tools.add({ id, name: p.name, categoryId: '', state: 'wishlist', kind, part: (p as { kind?: string }).kind === 'part' || undefined, price: cost, url: p.url, ownedDetail: much, amount: tool && qty > 1 ? qty : undefined, vehicleId: kind === 'tool' ? undefined : job.vehicleId, ...((p as { kind?: string }).kind === 'part' && job.vehicleId ? fitsPatch([{ vehicleId: job.vehicleId }]) : {}), createdAt: now(), updatedAt: now() })
  return { ...p, itemId: id }
}

/**
 * Deletes a project into Recently deleted. What it still wanted stays on the wishlist with its quantity, and money
 * already spent stays in Spending as expenses. Undo and Restore take both back.
 */
export async function deleteProject(job: Job): Promise<{ spent: number; undo: () => Promise<void> }> {
  const photos = await db.photos.filter((p) => p.jobId === job.id).toArray()
  const costs = await db.spends.toArray()
  const was: Tool[] = [], made: string[] = [], expenses: ExtraSpend[] = [], partOf = new Map<string, string>()
  const binId = await keepProject(job)
  await db.transaction('rw', db.jobs, db.photos, db.tools, db.spends, db.vehicles, async () => {
    const tools = await db.tools.toArray()
    if (job.status !== 'Done' && job.status !== 'Dropped') {
      for (const p of unboughtParts(job, tools, await db.jobs.toArray(), await db.vehicles.toArray())) {
        const kept = await keepWanted(job, p, was, made)
        if (kept.itemId && !p.itemId) partOf.set(kept.itemId, p.id)
      }
    }
    const add = async (x: Pick<ExtraSpend, 'amount' | 'kind' | 'label' | 'day' | 'itemId' | 'buyId'>) => {
      const e: ExtraSpend = { ...x, id: newId(), vehicleId: job.vehicleId, createdAt: now(), updatedAt: now() }
      expenses.push(e); await db.spends.add(e)
    }
    // The same day, amount and type that Spending showed them with.
    const day = dayOf(job.doneAt ?? job.createdAt)
    for (const p of job.parts) {
      if (!p.bought || p.price == null) continue
      const t = tools.find((x) => x.id === p.itemId)
      const tool = t ? kindOf(t) === 'tool' && !t.part : (p as { kind?: string }).kind === 'tool'
      await add({ amount: p.price, kind: tool ? 'Tools' : 'Parts', label: p.name, day: p.boughtAt ?? day, itemId: p.itemId, buyId: p.buyId })
    }
    if (job.shopCost != null) await add({ amount: job.shopCost, kind: 'Garage work', label: `${tr('Garage work')}, ${job.title}`, day })
    await db.jobs.delete(job.id)
    await db.photos.bulkDelete(photos.map((p) => p.id))
  })
  // Restore undoes these too: after the project's own rows.
  const bin = await db.bin.get(binId)
  // As they are now: one that is bought or changed later is left alone by Restore.
  const left = (await db.tools.bulkGet([...made, ...was.map((t) => t.id)])).filter((t) => t != null)
  if (bin) await db.bin.update(binId, { rows: [...bin.rows,
    ...expenses.map((e) => ({ table: 'remove', value: { table: 'spends', id: e.id } })),
    ...left.map((t) => ({ table: 'remove', value: { table: 'tools', id: t.id, stamp: t.updatedAt, jobId: job.id, partId: partOf.get(t.id) } })),
    ...was.map((t) => ({ table: 'tools', value: t })),
  ] })
  const undo = () => db.transaction('rw', db.jobs, db.photos, db.tools, db.spends, async () => {
    await db.jobs.put(job)
    await db.photos.bulkPut(photos)
    await db.spends.bulkDelete(expenses.map((e) => e.id))
    await db.tools.bulkDelete(made)
    await db.tools.bulkPut(was)
  })
  return { spent: jobSpent(job, costs), undo }
}

/** Completes a project that has nothing left to ask, today. The issue it was started from is fixed too. Returns the undo. */
export async function completeNow(job: Job): Promise<() => Promise<void>> {
  const was = (await db.jobs.get(job.id))!
  const reading = job.vehicleId ? (await db.vehicles.get(job.vehicleId))?.mileage : undefined
  await db.jobs.update(job.id, { status: 'Done', wasStatus: was.status, doneAt: now(), doneReading: reading, updatedAt: now() })
  const unfix = await settleFlags(job.id, { reading })
  return async () => { await unfix(); await db.jobs.put(was) }
}

/** Not completed after all: back to what it was before, or in progress when it was paused. Its reminders and the issue it came from go back too. Returns the undo. */
export async function reopenProject(j: Job): Promise<() => Promise<void>> {
  const was = j.wasStatus
  const undoRecords = await takeBackFromJob(j.id), undoFlags = await unsettleFlags(j.id)
  const undo = await setWhen(j, was === 'In progress' || was === 'Paused' ? 'now' : was === 'Idea' ? 'later' : 'next')
  if (was === 'Paused') await db.jobs.update(j.id, { pausedReason: undefined, askAt: undefined, pausedAt: undefined })
  return async () => { await undo(); await undoFlags(); await undoRecords() }
}

/**
 * The same work as a new project: its steps, sections, items, links and notes, nothing ticked. No photos, costs or dates.
 * What you still own counts as owned by itself. Returns the new id.
 */
export async function doAgain(j: Job): Promise<string> {
  const id = newId(), t = now(), tools = new Map((await db.tools.toArray()).map((x) => [x.id, x]))
  const stages = j.stages?.map((s) => ({ ...s, id: newId() })), stageOf = new Map(j.stages?.map((s, i) => [s.id, stages![i].id]))
  const steps = j.steps.map((s) => ({ ...s, id: newId(), done: false, stageId: s.stageId && stageOf.get(s.stageId) })), stepOf = new Map(j.steps.map((s, i) => [s.id, steps[i].id]))
  const parts = j.parts.map((p): JobPart => {
    const item = tools.get(p.itemId ?? '')
    // A bought line holds what was paid for all of it; the new one plans with the usual price, or that per piece.
    const price = !p.bought ? p.price : item && priceOf(item) != null ? undefined : p.price == null ? undefined : measured(item) ? p.price : Number((p.price / (p.qty || 1)).toFixed(2))
    return { ...(p as JobPart & { kind?: string }), id: newId(), itemId: item?.id, bought: false, boughtAt: undefined, price, used: undefined, unpaid: undefined, buyId: undefined, buyQty: undefined }
  })
  await db.jobs.add({
    id, title: j.title, vehicleId: j.vehicleId, status: 'Planned', notes: j.notes, steps, stages, parts, toolIds: j.toolIds.filter((x) => tools.has(x)), againOf: j.againOf ?? j.id,
    log: j.log?.filter((e) => !e.photoId).map((e) => ({ ...e, id: newId(), at: t, stepId: e.stepId && stepOf.get(e.stepId) })), createdAt: t, updatedAt: t,
  })
  return id
}
/** Every completed project that is the same work, this one too, newest first. */
export const timesDone = (j: Job, jobs: Job[]) => {
  const root = (x: Job) => x.againOf ?? x.id
  return jobs.filter((x) => root(x) === root(j) && x.status !== 'Dropped' && statusOf(x) === 'done').sort((a, b) => dayOf(b.doneAt ?? b.updatedAt).localeCompare(dayOf(a.doneAt ?? a.updatedAt)))
}
