import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { loadDue, kindLabel } from '../lib/reminders'
import { laneOf, byOrder } from '../lib/board'
import { nextStepInfo } from '../lib/jobStages'
import { NextCard } from './ui'
import { tr } from '../i18n'

/**
 * Mark (VISION 22:20): the one thing to do now. The most urgent reminder due within 2 weeks
 * (or overdue) first; otherwise the next step of a job you're doing. One card, never a list.
 */
export function NowCard() {
  const now = useLiveQuery(async () => {
    const due = (await loadDue()).find((x) => x.due.state === 'overdue' || (x.due.state === 'soon' && (x.due.daysLeft ?? x.due.estDays ?? 0) <= 14))
    if (due) return { kind: 'reminder' as const, ...due }
    const vehicles = new Map((await db.vehicles.toArray()).map((v) => [v.id, v]))
    const doing = (await db.jobs.toArray())
      .filter((j) => laneOf(j.status) === 'doing' && (!j.vehicleId || !vehicles.get(j.vehicleId)?.archived))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byOrder(a, b))[0]
    if (doing) return { kind: 'job' as const, job: doing, v: doing.vehicleId ? vehicles.get(doing.vehicleId) : undefined }
    return { kind: 'none' as const }
  }, [])
  if (!now) return null
  if (now.kind === 'reminder') {
    const { r, v, due } = now
    return <NextCard label={tr('Now · reminder')} title={`${r.title || kindLabel[r.kind]}${v ? ` · ${v.nickname}` : ''}`} detail={due.text} to={`/reminders/${r.id}`} />
  }
  if (now.kind === 'job') {
    const step = nextStepInfo(now.job)?.step
    return <NextCard label={tr('Now · job')} title={step ? step.text : now.job.title} detail={[step && now.job.title, now.v?.nickname].filter(Boolean).join(' · ') || undefined} to={`/jobs/${now.job.id}`} />
  }
  return <NextCard label={tr('Now')} title={tr('Nothing due soon')} detail={tr('Jot down an idea, or pick something from a vehicle\'s board.')} />
}
