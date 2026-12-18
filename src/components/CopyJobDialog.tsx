import { useEffect, useState } from 'react'
import { Dialog, DialogContent } from './shadcn/dialog'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, type Job } from '../db'
import { tr } from '../i18n'

/** Copy a job, optionally for another vehicle: same steps, tools and parts, progress reset. */
export function CopyJobDialog({ open, job, onClose, onCopied }: { open: boolean; job: Job; onClose: () => void; onCopied: (id: string) => void }) {
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).toArray(), [])
  const [vehicleId, setVehicleId] = useState(job.vehicleId ?? '')
  const [title, setTitle] = useState(job.title)
  useEffect(() => {
    if (open) { setVehicleId(job.vehicleId ?? ''); setTitle(job.title) }
  }, [open, job])

  async function copy() {
    const id = newId()
    await db.jobs.add({
      id, title: title.trim() || job.title, vehicleId: vehicleId || undefined,
      // Keep the project only when it stays on the same vehicle.
      projectId: vehicleId === job.vehicleId ? job.projectId : undefined,
      status: 'Planned', notes: job.notes,
      steps: job.steps.map((s) => ({ ...s, id: newId(), done: false })),
      toolIds: [...job.toolIds],
      parts: job.parts.map((p) => ({ ...p, id: newId(), bought: false, boughtAt: undefined, used: undefined }) /* Mao: used resets */),
      createdAt: now(), updatedAt: now(),
    })
    onCopied(id)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent title={tr('Copy this job')}>
        <p className="mb-4">{tr('Steps, tools and parts are copied. Ticks and bought marks start empty. Check the parts: a different vehicle may need different oil or filters.')}</p>
        <label className="block mb-4">
          <span className="block text-sm font-bold mb-1">{tr('Name')}</span>
          <input className="input w-full" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block mb-2">
          <span className="block text-sm font-bold mb-1">{tr('For which vehicle?')}</span>
          <select className="select w-full" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
            <option value="">{tr('Not for a vehicle')}</option>
            {vehicles?.map((v) => <option key={v.id} value={v.id}>{v.nickname}</option>)}
          </select>
        </label>
        <div className="flex justify-end gap-2 mt-6">
          <button className="btn btn-ghost" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-primary" onClick={copy}>{tr('Copy job')}</button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
