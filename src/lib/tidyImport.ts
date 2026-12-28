import { db, newId, now, type Job, type Tool } from '../db'

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** "Vito: cooling, exhaust…" was one grab-bag of 33 things. Split it into separate Ideas by what each tool is for (QA U3). */
const vitoSplit: { title: string; test: (t: Tool, cat: string) => boolean }[] = [
  { title: 'Cooling', test: (t, c) => /cooling/i.test(c) || /coolant/i.test(t.name) },
  { title: 'Exhaust manifold studs', test: (_t, c) => /stuck|broken bolts/i.test(c) },
  { title: 'Suspension', test: (_t, c) => /suspension|lifting/i.test(c) },
  { title: 'Rust', test: (t, c) => /rust|paint/i.test(c) || /flap disc|wire wheel|rust|cavity wax/i.test(t.name) },
]

/**
 * Tidy what the old notes import made (QA U2, U3). Called every start-up but runs once per device:
 * two projects with the same name made later by hand must both stay.
 * 1. Job and stage titles don't repeat the vehicle ("Vito: Vito: camper build" → "Camper build").
 * 2. Two jobs on one vehicle with the same title become one (Polo had two oil jobs); the one with steps is kept.
 * 3. The Vito fixes grab-bag becomes separate Ideas; leftovers go to Maybe later.
 * 4. Once: old wish-list items no job uses go to Maybe later, not Shopping.
 */
export async function tidyImport() {
  if (localStorage.getItem('garage.tidy.done') === '1') return
  const [vehicles, cats] = await Promise.all([db.vehicles.toArray(), db.categories.toArray()])
  const catName = (id: string) => cats.find((c) => c.id === id)?.name ?? ''
  await db.transaction('rw', db.jobs, db.tools, async () => {
    const jobs = await db.jobs.toArray()
    // 1. Titles.
    for (const j of jobs) {
      const v = vehicles.find((x) => x.id === j.vehicleId)
      if (!v) continue
      const re = new RegExp(`^(${v.nickname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*)+`, 'i')
      const title = j.title.replace(re, '').replace(/^./, (c) => c.toUpperCase())
      const stages = j.stages?.map((s) => ({ ...s, name: s.name.replace(re, '').replace(/^./, (c) => c.toUpperCase()) }))
      if (title !== j.title || JSON.stringify(stages) !== JSON.stringify(j.stages)) {
        j.title = title; j.stages = stages
        await db.jobs.update(j.id, { title, stages, updatedAt: now() })
      }
    }
    // 2. Same title on one vehicle: keep the one with more steps, move the rest over.
    const seen = new Map<string, Job>()
    for (const j of [...jobs].sort((a, b) => b.steps.length - a.steps.length)) {
      if (j.status === 'Done') continue
      const k = `${j.vehicleId ?? ''}|${flat(j.title)}`
      const keep = seen.get(k)
      if (!keep) { seen.set(k, j); continue }
      keep.toolIds = [...new Set([...keep.toolIds, ...j.toolIds])]
      keep.parts = [...keep.parts, ...j.parts.filter((p) => !keep.parts.some((q) => flat(q.name) === flat(p.name)))]
      await db.jobs.update(keep.id, { toolIds: keep.toolIds, parts: keep.parts, updatedAt: now() })
      await db.jobs.delete(j.id)
    }
    // 3. The Vito grab-bag.
    const bag = (await db.jobs.toArray()).find((j) => flat(j.title) === flat('cooling, exhaust, suspension and rust') && j.status !== 'Done' && !j.steps.some((s) => s.done))
    if (bag) {
      const tools = (await db.tools.bulkGet(bag.toolIds)).filter((t): t is Tool => !!t)
      const left = new Set(tools.map((t) => t.id))
      let order = (await db.jobs.where('vehicleId').equals(bag.vehicleId ?? '').count())
      for (const g of vitoSplit) {
        const ids = tools.filter((t) => left.has(t.id) && g.test(t, catName(t.categoryId))).map((t) => t.id)
        if (!ids.length) continue
        ids.forEach((id) => left.delete(id))
        await db.jobs.add({ id: newId(), title: g.title, vehicleId: bag.vehicleId, status: 'Idea', steps: [], toolIds: ids, parts: [], order: order++, createdAt: now(), updatedAt: now() })
      }
      for (const id of left) await db.tools.update(id, { later: true })
      await db.jobs.delete(bag.id)
    }
  })
  // 4. Once: unused old wish-list items wait in Maybe later.
  if (localStorage.getItem('garage.tidy.later') !== '1') {
    const used = new Set((await db.jobs.toArray()).flatMap((j) => [...j.toolIds, ...j.parts.map((p) => p.itemId)]))
    const ids = (await db.tools.toArray()).filter((t) => t.seedId && t.state === 'wishlist' && t.later === undefined && !used.has(t.id)).map((t) => t.id)
    await Promise.all(ids.map((id) => db.tools.update(id, { later: true })))
    localStorage.setItem('garage.tidy.later', '1')
  }
  localStorage.setItem('garage.tidy.done', '1')
}
