import { useEffect, useRef, useState } from 'react'
import type { Job } from '../db'
import { Icon } from './Icon'

/**
 * QA U8: change a job's state in one tap instead of the Edit form.
 * Start (Idea / Planned / Waiting) · Pause with a reason (asks in a small sheet) · Resume (Paused).
 * "Done" is Mark's Finish job sheet: pass onFinish to show it here.
 */
export function JobStatusButtons({ j, update, onFinish }: { j: Job; update: (patch: Partial<Job>) => Promise<void>; onFinish?: () => void }) {
  const [asking, setAsking] = useState(false)
  if (j.status === 'Done' || j.status === 'Sent to a shop') return null
  const notStarted = j.status === 'Idea' || j.status === 'Planned' || j.status === 'Waiting for tools or parts'
  return (
    <div className="flex flex-wrap gap-2 mb-2">
      {notStarted && <button className="btn btn-tonal min-h-12" onClick={() => update({ status: 'In progress' })}><Icon name="build" />Start</button>}
      {j.status === 'Paused' && <button className="btn btn-tonal min-h-12" onClick={() => update({ status: 'In progress', pausedReason: undefined })}><Icon name="build" />Carry on</button>}
      {j.status !== 'Paused' && <button className="btn btn-text min-h-12" onClick={() => setAsking(true)}><Icon name="pause" />Pause</button>}
      {onFinish && <button className="btn btn-text min-h-12" onClick={onFinish}><Icon name="check" />Finish job</button>}
      <PauseSheet open={asking} onClose={() => setAsking(false)} onSave={async (reason) => { await update({ status: 'Paused', pausedReason: reason || undefined }); setAsking(false) }} />
    </div>
  )
}

function PauseSheet({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (reason: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [reason, setReason] = useState('')
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) { setReason(''); d.showModal() }
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className="modal modal-bottom sm:modal-middle" onClose={onClose} aria-labelledby="pause-h">
      <form className="modal-box rounded-t-[28px] sm:rounded-[28px] bg-base-200" onSubmit={(e) => { e.preventDefault(); onSave(reason.trim()) }}>
        <h2 id="pause-h" className="text-xl font-bold mb-3">Pause this job</h2>
        <label className="block mb-2">
          <span className="block text-sm font-bold mb-1">Why? (optional)</span>
          <input className="input w-full" placeholder="e.g. Waiting for warmer weather" value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className="modal-action">
          <button type="button" className="btn btn-text" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">Pause</button>
        </div>
      </form>
    </dialog>
  )
}
