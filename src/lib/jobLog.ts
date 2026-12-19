import { db, newId, now, type Job, type LogEntry } from '../db'
import { shrinkImageSized } from './image'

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

/** A blank page to draw on: dark grey with a faint 40 px grid, so measurements line up. */
async function blankPage(w = 1200, h = 900): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#2B2834'; g.fillRect(0, 0, w, h)
  g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1
  for (let x = 40; x < w; x += 40) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke() }
  for (let y = 40; y < h; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke() }
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'))
}

export async function addSketch(job: Job, stepId?: string) {
  const id = newId()
  await db.photos.add({ id, blob: await blankPage(), width: 1200, height: 900, jobId: job.id, marks: [], sketch: true, createdAt: now() })
  await append(job.id, { id: newId(), at: now(), stepId, photoId: id })
  return id
}

export const addLogNote = (job: Job, text: string, stepId?: string) => append(job.id, { id: newId(), at: now(), stepId, text })

/** Entries under one step (or with no step: the end of the log), oldest first. */
export const entriesFor = (j: Job, stepId?: string) => (j.log ?? []).filter((e) => (e.stepId ?? '') === (stepId ?? '')).sort((a, b) => a.at.localeCompare(b.at))
