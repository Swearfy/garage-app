import { lastSection } from './jobStages'
import { db, newId, now, type Job, type JobPart, type LogEntry, type Photo, type Tool } from '../db'
import { kindOf, measured, priceOf, tracked } from './stuff'
import { shrinkImageSized } from './image'
import { defaultGrid } from './marks'

/**
 * Mark (sketch log, research/sketch-board-files.md, user chose the simple route 18 Dec 22:59):
 * photos, sketches and notes filed under a step, in order. A sketch is a Photo on a blank page with marks drawn
 * by the same tool as marked photos, so there is one system. The original photo is never changed.
 */
const append = async (jobId: string, e: LogEntry) => {
  const j = await db.jobs.get(jobId)
  if (!j) return
  await db.jobs.update(jobId, { log: [...(j.log ?? []), e], updatedAt: now() })
}

export async function addLogPhoto(job: Job, file: File, stepId?: string) {
  const { blob, width, height } = await shrinkImageSized(file)
  const id = newId()
  await db.photos.add({ id, blob, width, height, jobId: job.id, marks: [], createdAt: now() })
  await append(job.id, { id: newId(), at: now(), stepId, photoId: id })
  return id
}

/** A blank page to draw on: dark grey. With baked = true it also gets a faint 40 px grid (old sketches; new ones draw the grid live). */
export async function blankPage(w = 1200, h = 900, baked = true): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#1E1C26'; g.fillRect(0, 0, w, h)
  if (baked) {
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1
    for (let x = 40; x < w; x += 40) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke() }
    for (let y = 40; y < h; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke() }
  }
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'))
}

/** Several photos at once (multi-pick). Filed under the step, or at the end of the log when there is none. Returns their ids, in order. */
export async function addPhotos(job: Job, files: FileList | File[], stepId?: string): Promise<string[]> {
  const ids: string[] = []
  for (const f of Array.from(files)) {
    ids.push(await addLogPhoto(job, f, stepId))
  }
  return ids
}

/** Where the editor lives: the first photo, the others in ?more=, and where to come back to. */
export const editorPath = (jobId: string, ids: string[], from?: string) =>
  `/jobs/${jobId}/photos/${ids[0]}${ids.length > 1 || from ? '?' : ''}${ids.length > 1 ? `more=${ids.slice(1).join(',')}` : ''}${from ? `${ids.length > 1 ? '&' : ''}from=${encodeURIComponent(from)}` : ''}`

export async function addSketch(job: Job, stepId?: string) {
  const id = newId()
  await db.photos.add({ id, blob: await blankPage(900, 1200, false), width: 900, height: 1200, jobId: job.id, marks: [], sketch: true, grid: defaultGrid(), createdAt: now() })
  await append(job.id, { id: newId(), at: now(), stepId, photoId: id })
  return id
}

export const addLogNote = (job: Job, text: string, stepId?: string) => append(job.id, { id: newId(), at: now(), stepId, text })

/** Entries under one step (or with no step: the end of the log), in log order: new ones go last, dragging changes it. */
export const entriesFor = (j: Job, stepId?: string) => (j.log ?? []).filter((e) => (e.stepId ?? '') === (stepId ?? ''))

/** Puts these log entries in this order, in the places they already take up, so notes and other steps stay put. */
export async function reorderLog(jobId: string, ids: string[]) {
  await db.transaction('rw', db.jobs, async () => {
    const log = (await db.jobs.get(jobId))?.log ?? []
    const byId = new Map(log.map((e) => [e.id, e]))
    const next = ids.map((id) => byId.get(id)).filter((e): e is LogEntry => !!e)
    const moving = new Set(next.map((e) => e.id))
    await db.jobs.update(jobId, { log: log.map((e) => (moving.has(e.id) ? next.shift()! : e)), updatedAt: now() })
  })
}

/** Puts pictures in this order. An older picture with no log line gets one first, so it can be moved too. */
export async function reorderPictures(jobId: string, photoIds: string[]) {
  await db.transaction('rw', db.jobs, async () => {
    const log = [...((await db.jobs.get(jobId))?.log ?? [])]
    const ids = photoIds.map((photoId) => {
      let e = log.find((x) => x.photoId === photoId)
      if (!e) { e = { id: newId(), at: now(), photoId }; log.push(e) }
      return e.id
    })
    await db.jobs.update(jobId, { log })
    await reorderLog(jobId, ids)
  })
}

/** Leaving the editor with nothing drawn: drop the empty sketch, so blank pages don't pile up under the step. */
export async function dropEmptySketches(jobId: string, ids: string[]) {
  await db.transaction('rw', db.photos, db.jobs, async () => {
    const empty = (await db.photos.bulkGet(ids)).filter((p) => p?.sketch && !p.marks?.length && !p.name && !p.caption).map((p) => p!.id)
    if (!empty.length) return
    await db.photos.bulkDelete(empty)
    const j = await db.jobs.get(jobId)
    if (j) await db.jobs.update(jobId, { log: (j.log ?? []).filter((e) => !e.photoId || !empty.includes(e.photoId)), updatedAt: now() })
  })
}

/** Adds the https:// people leave out. Anything that isn't a web address comes back empty. */
export function webAddress(text: string): string {
  const t = text.trim()
  if (!t || /\s/.test(t)) return ''
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`)
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.') ? u.href : ''
  } catch { return '' }
}

export const addLogLink = (job: Job, url: string, name: string, stepId?: string) => append(job.id, { id: newId(), at: now(), stepId, url, text: name.trim() || undefined })

/** What shows under one step, or (no step) under "Not tied to a step". Photos that never got a log line count as not tied. */
export interface Saved { entry?: LogEntry; photo?: Photo }
export function savedFor(j: Job, photos: Photo[], stepId?: string): Saved[] {
  const steps = new Set(j.steps.map((s) => s.id))
  const byId = new Map(photos.map((p) => [p.id, p]))
  const log = j.log ?? []
  const mine = log.filter((e) => (stepId ? e.stepId === stepId : !e.stepId || !steps.has(e.stepId)))
    .flatMap((entry): Saved[] => (entry.photoId ? (byId.has(entry.photoId) ? [{ entry, photo: byId.get(entry.photoId) }] : []) : [{ entry }]))
  if (stepId) return mine
  const logged = new Set(log.map((e) => e.photoId))
  return [...mine, ...photos.filter((p) => !logged.has(p.id)).map((photo) => ({ photo }))]
}

/** Puts a picture under another step (none = Attachments), keeping its drawing and caption. Returns the undo. */
export async function movePhoto(jobId: string, photoId: string, stepId?: string): Promise<() => Promise<unknown>> {
  const before = (await db.jobs.get(jobId))!
  const log = [...(before.log ?? [])]
  const i = log.findIndex((e) => e.photoId === photoId)
  // To the end of where it goes.
  const e: LogEntry = i < 0 ? { id: newId(), at: now(), photoId } : log.splice(i, 1)[0]
  await db.jobs.update(jobId, { log: [...log, { ...e, stepId }], updatedAt: now() })
  return () => db.jobs.put(before)
}

/** What two projects need as one list: the same item is one line with both amounts. What was bought or used keeps its own line. */
function mergeNeeds(to: Job, from: Job, items: Map<string, Tool>): Pick<Job, 'parts' | 'toolIds'> {
  const open = (p: JobPart) => !p.bought && p.used === undefined && !p.unpaid
  const parts = [...to.parts]
  for (const p of from.parts) {
    const t = p.itemId ? items.get(p.itemId) : undefined, tool = !!t && kindOf(t) === 'tool'
    const same = t ? parts.findIndex((x) => x.itemId === t.id && (open(x) || (tool && open(p)))) : -1
    if (same < 0) { parts.push(p); continue }
    const x = parts[same]
    // One tool does for both. If one of them bought it, that line stays.
    if (tool) { if (!open(p)) parts[same] = p; else if (open(x)) parts[same] = { ...x, price: x.price ?? p.price, qty: Math.max(x.qty ?? 1, p.qty ?? 1) }; continue }
    if (!open(p)) { parts.push(p); continue }
    const a = x.qty ?? 1, b = p.qty ?? 1, pa = x.price ?? priceOf(t!), pb = p.price ?? priceOf(t!)
    // A measured thing has one price for all of it, a counted one for each.
    const price = x.price == null && p.price == null ? undefined : pa == null || pb == null ? pa ?? pb : tracked(t) ? pa : measured(t) ? pa + pb : Number(((pa * a + pb * b) / (a + b)).toFixed(2))
    parts[same] = { ...x, qty: a + b, price }
  }
  const lines = new Set(parts.map((p) => p.itemId))
  return { parts, toolIds: [...new Set([...to.toolIds, ...from.toolIds])].filter((id) => !lines.has(id)) }
}

/**
 * Moves a project into another. One with steps arrives as a section with its name; a note or bare one becomes a step.
 * Items, photos, links, notes, costs and issues go along. Nothing is left behind. Returns the undo.
 */
export async function moveIntoProject(fromId: string, toId: string): Promise<() => Promise<void>> {
  return db.transaction('rw', db.jobs, db.photos, db.flags, db.tools, async () => {
    const items = new Map((await db.tools.toArray()).map((t) => [t.id, t]))
    const from = (await db.jobs.get(fromId))!, to = (await db.jobs.get(toId))!
    const photos = await db.photos.filter((p) => p.jobId === fromId).toArray()
    const flags = await db.flags.filter((f) => f.jobId === fromId).toArray()
    const bare = !from.steps.length
    // Its own headings arrive as they are; loose steps go under a heading with the project's name.
    const heading = { id: newId(), name: from.title }
    const known = new Set((from.stages ?? []).map((x) => x.id))
    const loose = from.steps.filter((s) => !s.stageId || !known.has(s.stageId))
    // With no loose steps the name would be lost, so it goes in front of each heading.
    const sections = [...(loose.length ? [heading] : []), ...(from.stages ?? []).filter((x) => from.steps.some((s) => s.stageId === x.id))
      .map((x) => (loose.length ? x : { ...x, name: `${from.title}: ${x.name}` }))]
    const steps = bare ? [{ id: newId(), done: false, text: from.title, notes: from.notes, stageId: lastSection(to) }]
      : from.steps.map((s, i) => ({ ...s, stageId: loose.includes(s) ? heading.id : s.stageId, notes: i === 0 && from.notes ? [from.notes, s.notes].filter(Boolean).join('\n') : s.notes }))
    const own = new Set(steps.map((s) => s.id))
    // What wasn't under a step stays loose, except a note's own things, which belong to the step it became.
    const log = savedFor(from, photos).map(({ entry, photo }): LogEntry => {
      const e = entry ?? { id: newId(), at: photo!.createdAt!, photoId: photo!.id }
      return { ...e, stepId: bare ? steps[0].id : e.stepId && own.has(e.stepId) ? e.stepId : undefined }
    })
    const rest = (from.log ?? []).filter((e) => !log.some((x) => x.id === e.id))
    const cost = (to.shopCost ?? 0) + (from.shopCost ?? 0)
    await db.jobs.update(toId, {
      steps: [...to.steps, ...steps], stages: bare ? to.stages : [...(to.stages ?? []), ...sections],
      ...mergeNeeds(to, from, items),
      log: [...(to.log ?? []), ...log, ...rest], shopCost: cost || undefined, updatedAt: now(),
    })
    for (const p of photos) await db.photos.update(p.id, { jobId: toId })
    for (const f of flags) await db.flags.update(f.id, { jobId: toId, stepId: f.stepId && own.has(f.stepId) ? f.stepId : steps[0].id })
    await db.jobs.delete(fromId)
    return () => db.transaction('rw', db.jobs, db.photos, db.flags, async () => {
      await db.jobs.bulkPut([from, to])
      await db.photos.bulkPut(photos)
      await db.flags.bulkPut(flags)
    })
  })
}
