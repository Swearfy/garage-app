import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, type Job } from '../db'

/** Copy a job, optionally for another vehicle: same steps, tools and parts, progress reset. */
export function CopyJobDialog({ open, job, onClose, onCopied }: { open: boolean; job: Job; onClose: () => void; onCopied: (id: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).toArray(), [])
  const [vehicleId, setVehicleId] = useState(job.vehicleId ?? '')
  const [title, setTitle] = useState(job.title)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) { setVehicleId(job.vehicleId ?? ''); setTitle(job.title); d.showModal() }
    if (!open && d.open) d.close()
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
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="copy-title">
      <div className="modal-box rounded-[28px] bg-base-200">
        <h2 id="copy-title" className="text-xl font-bold mb-2">Copy this job</h2>
        <p className="mb-4">Steps, tools and parts are copied. Ticks and bought marks start empty. Check the parts: a different vehicle may need different oil or filters.</p>
        <label className="block mb-4">
          <span className="block text-sm font-bold mb-1">Name</span>
          <input className="input w-full" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block mb-2">
          <span className="block text-sm font-bold mb-1">For which vehicle?</span>
          <select className="select w-full" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
            <option value="">Not for a vehicle</option>
            {vehicles?.map((v) => <option key={v.id} value={v.id}>{v.nickname}</option>)}
          </select>
        </label>
        <div className="modal-action">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={copy}>Copy job</button>
        </div>
      </div>
    </dialog>
  )
}
