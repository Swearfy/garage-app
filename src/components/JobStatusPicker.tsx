import { useState } from 'react'
import { db, type Job, type JobStatus } from '../db'
import { PickerList, Sheet, saveWithUndo } from './inplace'
import { Chip } from './ProjectBits'

/** Board words for job statuses (Anya: Idea · Next · Doing · Paused · Done). */
export const statusWord = (s: JobStatus) =>
  s === 'Planned' ? 'Next' : s === 'In progress' ? 'Doing' : s === 'Waiting for tools or parts' ? 'Waiting for kit' : s

const options: { value: JobStatus; label: string; hint?: string }[] = [
  { value: 'Idea', label: 'Idea', hint: 'Not planned yet' },
  { value: 'Planned', label: 'Next', hint: 'In the plan, in your order' },
  { value: 'In progress', label: 'Doing' },
  { value: 'Paused', label: 'Paused', hint: 'Add a reason if you like' },
  { value: 'Done', label: 'Done', hint: 'Opens Finish job: mileage, what you paid' },
]

/**
 * Mark (Anya 22:45 #1): the status chip is the picker. Saves on pick, with Undo.
 * Paused asks for an optional reason in the same sheet. Done goes through Finish job.
 */
export function JobStatusPicker({ job, onFinish, extra, moves }: {
  job: Job; onFinish?: () => void; extra?: React.ReactNode
  /** Board rows (Anya 22:43): Move up / Move down live in the row's sheet. */
  moves?: { up?: () => void; down?: () => void }
}) {
  const [open, setOpen] = useState(false)
  const [pausing, setPausing] = useState(false)
  const [why, setWhy] = useState(job.pausedReason ?? '')
  const opts = options.some((o) => o.value === job.status) ? options : [{ value: job.status, label: statusWord(job.status) }, ...options]
  const close = () => { setOpen(false); setPausing(false) }
  async function pick(s: JobStatus) {
    if (s === job.status && s !== 'Paused') return close()
    if (s === 'Paused') { setWhy(job.pausedReason ?? ''); setPausing(true); return }
    if (s === 'Done' && onFinish) { close(); onFinish(); return }
    close()
    await saveWithUndo(db.jobs, job.id, { status: s, pausedReason: undefined, ...(s === 'Done' ? { doneAt: new Date().toISOString() } : {}) }, `Moved to ${statusWord(s)}`)
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Status: ${statusWord(job.status)}. Tap to change`} className="inline-flex items-center gap-1 min-h-11">
        <Chip>{statusWord(job.status)} ▾</Chip>{extra}
      </button>
      <Sheet open={open} title={pausing ? 'Pause this job' : 'Status'} onClose={close}>
        {pausing ? (
          <form onSubmit={async (e) => {
            e.preventDefault(); close()
            await saveWithUndo(db.jobs, job.id, { status: 'Paused', pausedReason: why.trim() || undefined }, 'Paused')
          }}>
            <label className="block mb-3"><span className="block font-bold mb-1">Why? <span className="font-normal text-muted">(optional)</span></span>
              <input autoFocus className="input w-full" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. Waiting for the sill panel" /></label>
            <button className="btn btn-primary w-full">Pause</button>
          </form>
        ) : (
          <>
            <PickerList options={opts} value={job.status} onPick={pick} />
            {moves && (moves.up || moves.down) && (
              <div className="flex gap-[10px] mt-3 pt-3 border-t border-neutral">
                <button type="button" className="btn btn-tonal flex-1" disabled={!moves.up} onClick={() => { close(); moves.up?.() }}>Move up</button>
                <button type="button" className="btn btn-tonal flex-1" disabled={!moves.down} onClick={() => { close(); moves.down?.() }}>Move down</button>
              </div>
            )}
          </>
        )}
      </Sheet>
    </>
  )
}
