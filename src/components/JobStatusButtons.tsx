import { useEffect, useState } from 'react'
import { Sheet } from './inplace'
import type { Job } from '../db'
import { tr } from '../i18n'

/**
 * QA U8: change a job's state in one tap instead of the Edit form.
 * Start (Idea / Planned / Waiting) · Pause with a reason (asks in a small sheet) · Resume (Paused).
 * "Done" is Mark's Finish job sheet: pass onFinish to show it here.
 */
export function JobStatusButtons({ j, update, onFinish }: { j: Job; update: (patch: Partial<Job>) => Promise<void>; onFinish?: () => void }) {
  const [asking, setAsking] = useState(false)
  if (j.status === 'Done' || j.status === 'Sent to a shop' || j.status === 'Dropped') return null
  const notStarted = j.status === 'Idea' || j.status === 'Planned' || j.status === 'Waiting for tools or parts'
  return (
    // QA AN4/CH18: one row; Start / Carry on is the accent button (same as the vehicle page); Pause and Finish are tonal, no icons.
    <div className="flex flex-wrap items-center gap-2 mb-2">
      {notStarted && <button className="btn btn-primary min-h-12" onClick={() => update({ status: 'In progress' })}>{tr('Start')}</button>}
      {j.status === 'Paused' && <button className="btn btn-primary min-h-12" onClick={() => update({ status: 'In progress', pausedReason: undefined })}>{tr('Carry on')}</button>}
      {j.status !== 'Paused' && <button className="btn btn-tonal min-h-12" onClick={() => setAsking(true)}>{tr('Pause')}</button>}
      {onFinish && <button className="btn btn-tonal min-h-12" onClick={onFinish}>{tr('Finish job')}</button>}
      <PauseSheet open={asking} onClose={() => setAsking(false)} onSave={async (reason) => { await update({ status: 'Paused', pausedReason: reason || undefined }); setAsking(false) }} />
    </div>
  )
}

function PauseSheet({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  useEffect(() => { if (open) setReason('') }, [open])
  return (
    <Sheet open={open} title={tr('Pause this job')} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onSave(reason.trim()) }}>
        <label className="block mb-2">
          <span className="block text-sm font-bold mb-1">{tr('Why? (optional)')}</span>
          <input className="input w-full" placeholder={tr('e.g. Waiting for warmer weather')} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" className="btn btn-text" onClick={onClose}>{tr('Cancel')}</button>
          <button type="submit" className="btn btn-primary">{tr('Pause')}</button>
        </div>
      </form>
    </Sheet>
  )
}
