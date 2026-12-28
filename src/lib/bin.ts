import { db, newId, now, type BinEntry, type BinRow, type Job, type JobPart, type LogEntry, type EngineSwap, type Fit, type MileageEntry, type Step, type Tool, type Vehicle } from '../db'
import { lastSwap } from './engines'
import { withoutLater } from './convert13'
import { withParts } from './fits'
import { photoIdsOf, photoPatch } from './photoIds'
import { fitsPatch } from './fits'
import { cartFields, usesOf } from './stuff'
import { dropCounted, putBackRecord, type DoneEntry, type Reminder } from './reminders'

/** Recently deleted (Settings): what was deleted is kept 30 days, so a missed Undo isn't the end of it. */
export const KEEP_DAYS = 30
export type BinKind = 'project' | 'step' | 'item' | 'vehicle' | 'reminder' | 'issue' | 'expense' | 'photo' | 'sketch' | 'link' | 'record' | 'mileage'

const keyOf = ({ table, value }: BinRow) => {
  const x = value as { id?: string; step?: Step; reminderId?: string; entry?: { id?: string; at: string } }
  return [table, x.id ?? x.step?.id ?? x.entry?.id ?? `${x.reminderId} ${x.entry?.at}`].join(' ')
}
/** Keep a copy just before deleting. Pass the rows as they were; `links` = projects that lose their vehicle. */
export async function keepDeleted(kind: BinKind, title: string, rows: BinRow[], links?: BinEntry['links']): Promise<string> {
  // Deleted, undone and deleted again: one line, the latest.
  const same = keyOf(rows[0])
  await db.bin.filter((b) => keyOf(b.rows[0]) === same).delete()
  const id = newId()
  await db.bin.add({ id, kind, title, at: now(), rows, links })
  return id
}
export const keepProject = async (j: Job) => keepDeleted('project', j.title, [{ table: 'jobs', value: j }, ...(await db.photos.filter((p) => p.jobId === j.id).toArray()).map((value) => ({ table: 'photos', value }))])
export const keepStep = (j: Job, s: Step) => keepDeleted('step', s.text, [{ table: 'step', value: { jobId: j.id, step: s, at: j.steps.findIndex((x) => x.id === s.id), log: (j.log ?? []).filter((e) => e.stepId === s.id).map((e) => e.id) } }])
/** The lines of open projects that need this item. Ask before they are taken off; they go with the item, so Restore puts them back. */
export async function needsOf(itemId: string): Promise<BinRow[]> {
  return (await db.jobs.toArray()).flatMap((j) => [
    ...j.parts.flatMap((part, at) => (part.itemId === itemId && !part.bought ? [{ table: 'need', value: { jobId: j.id, part, at } }] : [])),
    ...(j.toolIds.includes(itemId) ? [{ table: 'need', value: { jobId: j.id, toolId: itemId } }] : []),
  ])
}
/** Runs a refund and notes what it took away: spending lines, and project lines it changed or removed. */
export async function refunded(itemId: string, refund: () => Promise<void>): Promise<BinRow[]> {
  const spends = await db.spends.toArray(), jobs = await db.jobs.toArray()
  await refund()
  const left = new Set((await db.spends.toCollection().primaryKeys()) as string[])
  const now_ = new Map((await db.jobs.toArray()).map((j) => [j.id, j]))
  return [
    ...spends.filter((x) => !left.has(x.id)).map((value) => ({ table: 'spends', value })),
    ...jobs.flatMap((j) => j.parts.flatMap((part, at) => (part.itemId === itemId && JSON.stringify(now_.get(j.id)?.parts.find((p) => p.id === part.id)) !== JSON.stringify(part)
      ? [{ table: 'line', value: { jobId: j.id, part, at } }] : []))),
  ]
}
/** A photo of an item or an issue. Restore puts it back on it. */
export const keepPictureOf = async (table: 'tools' | 'flags', id: string, photoId: string, title: string) => {
  const p = await db.photos.get(photoId)
  if (p) await keepDeleted('photo', title, [{ table: 'photos', value: p }, { table: 'picture', value: { table, id, photoId } }])
}
/** With its place under a step, when it had one. */
export async function keepPhoto(j: Job | undefined, photoId: string, title: string) {
  const p = await db.photos.get(photoId), entry = j?.log?.find((e) => e.photoId === photoId)
  if (p) await keepDeleted(p.sketch ? 'sketch' : 'photo', title, [{ table: 'photos', value: p }, ...(j && entry ? [{ table: 'log', value: { jobId: j.id, entry } }] : [])])
}

export const keepLink = (j: Job, entry: LogEntry) => keepDeleted('link', entry.text || entry.url || '', [{ table: 'log', value: { jobId: j.id, entry } }])
/** A service record: a line of a reminder's history, with the reading it brought along. */
/** An engine swap: a line of the vehicle's own list, with the number it put on the vehicle and the reading it brought along. */
export const keepSwap = (v: Vehicle, title: string, swap: EngineSwap, mileage?: MileageEntry) => keepDeleted('record', title, [{ table: 'engine', value: { id: swap.id, vehicleId: v.id, swap, engineNumber: v.engineNumber, mileage } }])
export const keepRecord = (r: Reminder, title: string, entry: DoneEntry, mileage?: MileageEntry) => keepDeleted('record', title, [{ table: 'record', value: { reminderId: r.id, vehicleId: r.vehicleId, entry, mileage } }])

/** What it belonged to: a project for a step, photo or link, a vehicle for the rest. `gone` = that has to come back first. */
export async function parentOf(b: BinEntry): Promise<{ name?: string; gone?: boolean }> {
  const x = b.rows[0].value as { jobId?: string; vehicleId?: string }
  const inJob = ['step', 'photo', 'sketch', 'link'].includes(b.kind)
  const id = inJob ? (x.jobId ?? (b.rows[1]?.value as { jobId?: string } | undefined)?.jobId) : b.kind === 'vehicle' ? undefined : x.vehicleId
  if (!id) return {}
  const here = inJob ? (await db.jobs.get(id))?.title : (await db.vehicles.get(id))?.nickname
  if (here != null) return { name: here }
  const kept = await db.bin.filter((o) => o.kind === (inJob ? 'project' : 'vehicle') && (o.rows[0].value as { id: string }).id === id).first()
  // A project or an item can stand on its own; the rest needs its owner back.
  return { name: kept?.title, gone: b.kind !== 'project' && b.kind !== 'item' && b.kind !== 'expense' }
}

/** Newest first. One that is back already (Undo) isn't listed. */
export async function listDeleted(): Promise<BinEntry[]> {
  const all = await db.bin.orderBy('at').reverse().toArray(), out: BinEntry[] = []
  for (const b of all) {
    const { table, value } = b.rows[0]
    const there = table === 'engine' ? await (async () => { const x = value as { vehicleId: string; swap: EngineSwap }; return (await db.vehicles.get(x.vehicleId))?.engines?.some((s) => s.id === x.swap.id) })()
      : table === 'record' ? await (async () => { const x = value as { reminderId: string; entry: DoneEntry }; return (await db.reminders.get(x.reminderId))?.history?.some((h) => h.at === x.entry.at && h.title === x.entry.title && h.reading === x.entry.reading) })()
      : table === 'log' ? await (async () => { const x = value as { jobId: string; entry: LogEntry }; return (await db.jobs.get(x.jobId))?.log?.some((e) => e.id === x.entry.id) })()
      : table === 'step' ? await (async () => { const x = value as { jobId: string; step: Step }; return (await db.jobs.get(x.jobId))?.steps.some((s) => s.id === x.step.id) })() : await db.table(table).get((value as { id: string }).id)
    if (!there) out.push(b)
  }
  return out
}

/** Puts it back, unless something with the same id is there again. False = its project is gone too. */
export async function restoreDeleted(id: string): Promise<boolean> {
  const b = await db.bin.get(id)
  if (!b) return false
  const { syncVehicleMileage } = await import('./history')
  return db.transaction('rw', db.tables, async () => {
    for (const { table, value } of b.rows) {
      if (table === 'step') {
        const { jobId, step, at, log } = value as { jobId: string; step: Step; at: number; log: string[] }
        const j = await db.jobs.get(jobId)
        if (!j) return false
        if (!j.steps.some((s) => s.id === step.id)) await db.jobs.update(jobId, { steps: [...j.steps.slice(0, at), step, ...j.steps.slice(at)], log: j.log?.map((e) => (log.includes(e.id) ? { ...e, stepId: step.id } : e)), updatedAt: now() })
      } else if (table === 'record') {
        const { reminderId, entry, mileage } = value as { reminderId: string; entry: DoneEntry; mileage?: MileageEntry }
        const r = await db.reminders.get(reminderId)
        if (!r) return false
        await db.reminders.update(r.id, putBackRecord(r, entry))
        for (const x of entry.items ?? []) { const t = await db.tools.get(x.id); if (t?.amount != null) await db.tools.update(x.id, { amount: Math.max(0, t.amount - x.amount), updatedAt: now() }) }
        if (mileage && !(await db.mileage.get(mileage.id))) { await db.mileage.add(mileage); await syncVehicleMileage(mileage.vehicleId) }
      } else if (table === 'engine') {
        const { vehicleId, swap, engineNumber, mileage } = value as { vehicleId: string; swap: EngineSwap; engineNumber?: string; mileage?: MileageEntry }
        const v = await db.vehicles.get(vehicleId)
        if (!v) return false
        if (!v.engines?.some((s) => s.id === swap.id)) {
          const engines = [...(v.engines ?? []), swap]
          await db.vehicles.update(v.id, { engines, ...(lastSwap({ engines })?.id === swap.id ? { engineNumber } : {}), updatedAt: now() })
          await db.reminders.where('vehicleId').equals(v.id).modify((r) => dropCounted(r, { ...v, engines }))
        }
        if (mileage && !(await db.mileage.get(mileage.id))) { await db.mileage.add(mileage); await syncVehicleMileage(vehicleId) }
      } else if (table === 'remove') {
        // Made when it was deleted, such as the money that stayed in Spending: gone again once it is back. With a stamp: only if nobody changed it since.
        const x = value as { table: string; id: string; stamp?: string; jobId?: string; partId?: string }
        const kept = x.stamp ? await db.table(x.table).get(x.id) : undefined
        if (!kept || kept.updatedAt === x.stamp) await db.table(x.table).delete(x.id)
        else if (x.jobId && x.partId) {
          // Bought in the meantime: the project's line points to it, so it isn't asked for again.
          const j = await db.jobs.get(x.jobId)
          if (j) await db.jobs.update(j.id, { parts: j.parts.map((q) => (q.id === x.partId ? { ...q, itemId: x.id } : q)) })
        }
      } else if (table === 'need') {
        const { jobId, part, at, toolId } = value as { jobId: string; part?: JobPart; at?: number; toolId?: string }
        const j = await db.jobs.get(jobId)
        if (j && part && !j.parts.some((x) => x.id === part.id)) await db.jobs.update(jobId, { parts: [...j.parts.slice(0, at), part, ...j.parts.slice(at)], updatedAt: now() })
        if (j && toolId && !j.toolIds.includes(toolId)) await db.jobs.update(jobId, { toolIds: [...j.toolIds, toolId], updatedAt: now() })
      } else if (table === 'line') {
        // A project's line as it was before the refund.
        const { jobId, part, at } = value as { jobId: string; part: JobPart; at: number }
        const j = await db.jobs.get(jobId)
        if (j) await db.jobs.update(jobId, { parts: j.parts.some((x) => x.id === part.id) ? j.parts.map((x) => (x.id === part.id ? part : x)) : [...j.parts.slice(0, at), part, ...j.parts.slice(at)], updatedAt: now() })
      } else if (table === 'fit') {
        // The vehicle is back: so is its line on this item, in its old place.
        const x = value as { id: string; fit: Fit; at: number; listed?: boolean; cart?: { was: Partial<Tool>; left: Partial<Tool> } }, t = await db.tools.get(x.id), fits = t?.fits ?? []
        if (t && !fits.some((f) => f.vehicleId === x.fit.vehicleId)) await db.tools.update(t.id, { ...fitsPatch([...fits.slice(0, x.at), x.fit, ...fits.slice(x.at)]), ...(x.listed && t.state === 'wishlist' ? { state: 'listed' as const } : {}), /* Its cart too, unless the wishlist changed since. */ ...(x.cart && JSON.stringify(cartFields(t)) === JSON.stringify(cartFields(x.cart.left)) ? { ...cartFields(x.cart.was) } : {}), updatedAt: now() })
      } else if (table === 'picture') {
        const x = value as { table: 'tools' | 'flags'; id: string; photoId: string }
        const owner = await db.table(x.table).get(x.id) as { photoId?: string; photoIds?: string[] } | undefined
        if (owner && !photoIdsOf(owner).includes(x.photoId)) await db.table(x.table).update(x.id, { ...photoPatch([...photoIdsOf(owner), x.photoId]), updatedAt: now() })
      } else if (table === 'log') {
        const { jobId, entry } = value as { jobId: string; entry: LogEntry }
        const j = await db.jobs.get(jobId)
        if (j && !j.log?.some((e) => e.id === entry.id)) await db.jobs.update(jobId, { log: [...(j.log ?? []), entry], updatedAt: now() })
      } else if (!(await db.table(table).get((value as { id: string }).id))) {
        await db.table(table).add(table === 'tools' ? withParts(withoutLater(value as Tool)) : value)
        if (table === 'mileage' && (b.kind === 'mileage' || b.kind === 'project')) await syncVehicleMileage((value as MileageEntry).vehicleId)
      }
    }
    // A part that isn't owned shows on its vehicle or in a project. With neither here any more, the wishlist keeps it in sight.
    for (const { table, value } of b.rows) if (table === 'tools') {
      const t = await db.tools.get((value as Tool).id)
      if (t?.state !== 'listed' || usesOf(t, await db.jobs.toArray()).some((u) => !u.fixed)) continue
      const ids = (t.fits ?? []).map((f) => f.vehicleId), gone = await db.bin.filter((o) => o.kind === 'vehicle' && ids.includes((o.rows[0].value as Vehicle).id)).count()
      if (!gone && !(await db.vehicles.bulkGet(ids)).some(Boolean)) await db.tools.update(t.id, { state: 'wishlist' })
    }
    if (b.links) for (const jobId of b.links.jobIds) { const j = await db.jobs.get(jobId); if (j && !j.vehicleId) await db.jobs.update(jobId, { vehicleId: b.links.vehicleId }) }
    await db.bin.delete(id)
    return true
  })
}
/** Older than 30 days goes for good. Runs when the app opens. */
export const emptyOldBin = () => db.bin.where('at').below(new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString()).delete()
