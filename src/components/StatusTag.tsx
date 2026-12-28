import { useState } from 'react'
import type { Job } from '../db'
import { reopenProject } from '../lib/jobEnd'
import { setWhen, statusName, statusOf, type Status } from '../lib/order'
import { FinishJob } from './FinishJob'
import { showToast } from './inplace'
import { MenuButton, type MenuOption } from './MenuButton'
import { PauseSheet } from './ProjectSheets'
import { tr } from '../i18n'

/** In the order things usually go (P5-Status). */
const options = (): MenuOption<Status>[] => [
  { value: 'next', label: statusName.next, hint: tr('Not started'), icon: 'schedule', tint: 'text-primary' },
  { value: 'now', label: statusName.now, hint: tr('Starts with your first tick'), icon: 'build', tint: 'text-primary' },
  { value: 'paused', label: statusName.paused, hint: tr('Asks why and when to remind you'), icon: 'pause', tint: 'text-primary' },
  { value: 'later', label: statusName.later, hint: tr('One day'), icon: 'calendar' },
  { value: 'done', label: statusName.done, hint: tr('Only when you say so'), icon: 'check', tint: 'text-success' },
]
/** The look alone: always the word, never only a colour. */
export const StatusBadge = ({ s }: { s: Status }) => <span className={`ptag ptag-${s}`}>{statusName[s]}</span>

/** A project's status: tap it to change it. Paused asks why, Completed opens Complete project, the rest save at once with Undo. */
export function StatusTag({ job, big }: { job: Job; /** on the project's own page */ big?: boolean }) {
  const [open, setOpen] = useState<'pause' | 'finish' | null>(null)
  const now = statusOf(job)
  async function pick(s: Status) {
    // The closing menu drops its own history entry first.
    if (s === 'paused' || s === 'done') { setTimeout(() => setOpen(s === 'paused' ? 'pause' : 'finish'), 150); return }
    if (now !== 'done') { showToast(statusName[s], await setWhen(job, s)); return }
    const back = await reopenProject(job), undo = await setWhen(job, s)
    showToast(statusName[s], async () => { await undo(); await back() })
  }
  return (
    <>
      {/* A quick note has no status yet, so nothing is ticked. */}
      {big ? <MenuButton label={tr('Status')} value={job.quick ? undefined : now} options={options()} onPick={(s) => void pick(s)} />
        : <MenuButton label={tr('Status of {x}: {s}', { x: job.title, s: statusName[now] })} value={job.quick ? undefined : now} options={options()} onPick={(s) => void pick(s)} className="shrink-0 min-h-11 min-w-11 flex items-center justify-center"><StatusBadge s={now} /></MenuButton>}
      <PauseSheet j={job} open={open === 'pause'} onClose={() => setOpen(null)} />
      {open === 'finish' && <FinishJob job={job} open onClose={() => setOpen(null)} />}
    </>
  )
}
