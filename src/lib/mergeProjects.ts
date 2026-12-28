import { db, now, type Job, type JobStatus, type Project, dayOf } from '../db'

/**
 * Mark v9: projects become one job with stages (user approved 17 Dec).
 * The new job keeps the project's id, so spending and links that point at the project still work.
 * Each old job in it becomes a stage; its steps, parts, tools, photos and shop costs move over.
 * Safe to run on every start: it only touches projects that still exist.
 */
const fromProject: Record<Project['status'], JobStatus> = { Active: 'Planned', Paused: 'Paused', Done: 'Done' }

export async function mergeProjects() {
  const projects = await db.projects.toArray()
  if (!projects.length) return 0
  await db.transaction('rw', db.projects, db.jobs, db.photos, async () => {
    for (const p of projects) {
      const kids = (await db.jobs.where('projectId').equals(p.id).toArray())
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt))
      const allDone = kids.length > 0 && kids.every((k) => k.status === 'Done')
      const anyDoing = kids.some((k) => k.status === 'In progress')
      const job: Job = {
        id: p.id, title: p.title, vehicleId: p.vehicleId ?? kids.find((k) => k.vehicleId)?.vehicleId,
        status: p.status === 'Done' || allDone ? 'Done' : p.status === 'Paused' ? 'Paused' : anyDoing ? 'In progress' : kids.length ? 'Planned' : fromProject[p.status],
        notes: [p.notes, ...kids.filter((k) => k.notes).map((k) => `${k.title}: ${k.notes}`)].filter(Boolean).join('\n\n') || undefined,
        // One old job inside = a plain job (no stage heading needed).
        stages: kids.length > 1 ? kids.map((k) => ({ id: k.id, name: k.title })) : undefined,
        steps: kids.flatMap((k) => (k.steps.length ? k.steps : [{ id: `${k.id}-s`, text: k.title, done: k.status === 'Done' }]).map((st) => (kids.length > 1 ? { ...st, stageId: k.id } : st))),
        toolIds: [...new Set([...p.toolIds, ...kids.flatMap((k) => k.toolIds)])],
        // Keep each part's spending month: undated bought parts take their old job's finish (or last edit) date.
        parts: kids.flatMap((k) => k.parts.map((pt) => (pt.bought && !pt.boughtAt ? { ...pt, boughtAt: dayOf((k.doneAt ?? k.updatedAt)) } : pt))),
        shopCost: kids.some((k) => k.shopCost != null) ? kids.reduce((s, k) => s + (k.shopCost ?? 0), 0) : undefined,
        doneBy: kids.map((k) => k.doneBy).find(Boolean),
        doneAt: allDone ? kids.map((k) => k.doneAt).filter(Boolean).sort().pop() : undefined,
        createdAt: p.createdAt, updatedAt: now(),
      }
      await db.jobs.put(job)
      for (const k of kids) {
        await db.photos.toCollection().filter((ph) => ph.jobId === k.id).modify({ jobId: p.id })
        await db.jobs.delete(k.id)
      }
      await db.projects.delete(p.id)
    }
  })
  return projects.length
}
