import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, type Vehicle } from '../db'
import { isOpen, projectsInOrder, statusOf } from '../lib/order'
import { isEngineOilName, type PartRow } from '../lib/parts'
import { keeper, priceOf, type Undo } from '../lib/stuff'
import { Sheet } from './inplace'
import { AddButton } from './note'
import { StatusBadge } from './StatusTag'
import { NewProjectSheet } from './VehicleForms'
import { tr } from '../i18n'

/**
 * Puts parts from a vehicle's list on a project, each with the amount this vehicle takes (PAGE-RULES 15).
 * One that is already on it is left out. Returns how many went on. A part stays "not owned": the project's need
 * is what puts it on the wishlist.
 */
export async function addPartsTo(jobId: string, rows: PartRow[]): Promise<number> {
  const j = await db.jobs.get(jobId)
  if (!j) return 0
  const fresh = rows.filter((r) => !j.toolIds.includes(r.item.id) && !j.parts.some((p) => p.itemId === r.item.id))
  if (!fresh.length) return 0
  const ts = now()
  for (const { item: t, need } of fresh) {
    // Engine oil that nobody gave a unit: the amount from Quick figures is litres.
    if (!t.unit && need != null && isEngineOilName(t.name)) await db.tools.update(t.id, { unit: 'L', updatedAt: ts })
  }
  await db.jobs.update(j.id, { parts: [...j.parts, ...fresh.map(({ item: t, need }) => ({ id: newId(), itemId: t.id, name: t.name, url: t.url, price: priceOf(t), qty: need || 1, bought: false }))], updatedAt: ts })
  return fresh.length
}

/** "Add to a project", from Select on the Parts tab: the vehicle's open projects and + Project. */
export function AddToProject({ v, items, open, onClose, onDone }: { v: Vehicle; items: PartRow[]; open: boolean; onClose: () => void; /** `undo` is unset when everything was on it already */ onDone: (undo: Undo | undefined, text: string) => void }) {
  const [adding, setAdding] = useState(false)
  const jobs = useLiveQuery(async () => projectsInOrder((await db.jobs.where('vehicleId').equals(v.id).toArray()).filter(isOpen), [v]), [v.id])

  async function add(jobId: string) {
    // Taken after a new project is made: Undo takes the parts off, the project stays.
    const undo = await keeper()
    const title = (await db.jobs.get(jobId))?.title ?? ''
    const n = await addPartsTo(jobId, items)
    onClose()
    if (n) onDone(undo, tr('Added to {x}', { x: title }))
    else onDone(undefined, tr('Already on {x}', { x: title }))
  }

  return (
    <>
      <Sheet open={open && !adding} title={tr('Add to a project')} onClose={onClose}>
        {jobs && jobs.length > 0 && <ul>{jobs.map((j) => <li key={j.id} className="note-line">
          <button type="button" className="note-row" onClick={() => void add(j.id)}>
            <span className="flex-1 min-w-0 py-1.5 leading-snug break-words font-semibold">{j.title}</span>
            <StatusBadge s={statusOf(j)} />
          </button>
        </li>)}</ul>}
        <div className="pt-2"><AddButton label={tr('New project')} onClick={() => setAdding(true)}>{tr('Project')}</AddButton></div>
      </Sheet>
      <NewProjectSheet vehicleId={v.id} open={open && adding} onClose={() => setAdding(false)} onAdded={(id) => void add(id)} />
    </>
  )
}
