import { useState } from 'react'
import { db, type Job, type JobStatus } from '../db'
import { PickerList, Sheet, saveWithUndo } from './inplace'
import { tr } from '../i18n'

/** Board words for job statuses (Anya: Idea · Next · Doing · Paused · Done). */
export const statusWord = (s: JobStatus) =>
  tr(s === 'Planned' ? 'Next' : s === 'In progress' ? 'Doing' : s === 'Waiting for tools or parts' ? 'Waiting for kit' : s)

/** Anya's status squares (all themes): Idea grey, Next blue, Doing amber, Paused lavender, Done green. */
export const statusColour = (s: JobStatus) =>
  s === 'Planned' || s === 'Waiting for tools or parts' ? '#8FB4E8' : s === 'In progress' ? '#DDB36E' : s === 'Paused' ? '#B3A8E8' : s === 'Done' || s === 'Sent to a shop' ? '#86C98F' : '#9D99AB'

const options: { value: JobStatus; label: string; hint?: string }[] = [
  { value: 'Idea', label: tr('Idea'), hint: tr('Not planned yet') },
  { value: 'Planned', label: tr('Next'), hint: tr('In the plan, in your order') },
  { value: 'In progress', label: tr('Doing') },
  { value: 'Paused', label: tr('Paused'), hint: tr('Add a reason if you like') },
  { value: 'Dropped', label: tr('Dropped'), hint: tr('Gave up for now. Kept in History, bring it back any time.') },
  { value: 'Done', label: tr('Done'), hint: tr('Opens Finish job: mileage, what you paid') },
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
  const opts = (job.status === 'Dropped' ? options.map((o) => (o.value === 'Idea' ? { ...o, label: tr('Bring back to Ideas'), hint: undefined } : o)) : options).some((o) => o.value === job.status) ? options : [{ value: job.status, label: statusWord(job.status) }, ...options]
  const close = () => { setOpen(false); setPausing(false) }
  async function pick(s: JobStatus) {
    if (s === job.status && s !== 'Paused') return close()
    if (s === 'Paused') { setWhy(job.pausedReason ?? ''); setPausing(true); return }
    if (s === 'Done' && onFinish) { close(); onFinish(); return }
    close()
    await saveWithUndo(db.jobs, job.id, { status: s, pausedReason: undefined, ...(s === 'Done' ? { doneAt: new Date().toISOString() } : {}) }, tr('Moved to {x}', { x: statusWord(s) }))
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={tr('Status: {x}. Tap to change', { x: statusWord(job.status) })} className="inline-flex items-center gap-2 min-h-11 px-3 rounded-md bg-base-300 font-bold text-strong">
        <span aria-hidden className="w-3 h-3 rounded-[3px]" style={job.status === 'Dropped' ? { border: '2px solid #9D99AB' } : { background: statusColour(job.status) }} />{statusWord(job.status)} <span aria-hidden className="text-muted">▾</span>{extra}
      </button>
      <Sheet open={open} title={pausing ? tr("Pause this job") : tr("Status")} onClose={close}>
        {pausing ? (
          <form onSubmit={async (e) => {
            e.preventDefault(); close()
            await saveWithUndo(db.jobs, job.id, { status: 'Paused', pausedReason: why.trim() || undefined }, 'Paused')
          }}>
            <label className="block mb-3"><span className="block font-bold mb-1">{tr('Why?')}{' '}<span className="font-normal text-muted">{tr('(optional)')}</span></span>
              <input autoFocus className="input w-full" value={why} onChange={(e) => setWhy(e.target.value)} placeholder={tr('e.g. Waiting for the sill panel')} /></label>
            <button className="btn btn-primary w-full">{tr('Pause')}</button>
          </form>
        ) : (
          <>
            <PickerList options={opts} value={job.status} onPick={pick} />
            {moves && (moves.up || moves.down) && (
              <div className="flex gap-[10px] mt-3 pt-3 border-t border-neutral">
                <button type="button" className="btn btn-tonal flex-1" disabled={!moves.up} onClick={() => { close(); moves.up?.() }}>{tr('Move up')}</button>
                <button type="button" className="btn btn-tonal flex-1" disabled={!moves.down} onClick={() => { close(); moves.down?.() }}>{tr('Move down')}</button>
              </div>
            )}
          </>
        )}
      </Sheet>
    </>
  )
}
