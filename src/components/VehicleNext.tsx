import { useLiveQuery } from 'dexie-react-hooks'
import { db, now } from '../db'
import { byOrder, jobsFor, laneOf } from '../lib/board'
import { nextStepInfo } from '../lib/jobStages'
import { NextCard } from './ui'
import { tr } from '../i18n'

/** Anya 22:20: one Next card above the vehicle tabs. A job you're doing comes first; else the top of Next, with Start. */
export function VehicleNext({ vehicleId }: { vehicleId: string }) {
  const jobs = useLiveQuery(() => jobsFor(vehicleId), [vehicleId])
  if (!jobs) return null
  const doing = jobs.filter((j) => laneOf(j.status) === 'doing').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  if (doing) {
    const step = nextStepInfo(doing)?.step
    return <NextCard label={tr('Doing')} title={doing.title} detail={step ? `Next step: ${step.text}` : undefined} to={`/jobs/${doing.id}`} />
  }
  const next = jobs.filter((j) => laneOf(j.status) === 'next').sort(byOrder)[0]
  if (!next) return null
  return (
    <NextCard label={tr('Next')} title={next.title} to={`/jobs/${next.id}`}
      action={<button className="btn btn-primary" onClick={() => db.jobs.update(next.id, { status: 'In progress', updatedAt: now() })}>{tr('Start')}</button>} />
  )
}
