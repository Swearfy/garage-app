import { useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { daysBetween, kindLabel, loadDue, markDone, snooze, type Due, type Reminder } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { openReminder } from './ReminderSheet'
import { laneOf, byOrder } from '../lib/board'
import { nextStepInfo } from '../lib/jobStages'
import { ReminderIcon } from './ReminderIcon'
import { DoneDialog } from './ReminderRow'
import { IconTile } from './IconTile'
import { NextCard } from './ui'
import { tr } from '../i18n'

/** How far through its interval a reminder is, 0..1 (undefined when we can't tell). */
function progressOf(r: Reminder, due: Due): number | undefined {
  if (due.state === 'overdue') return 1
  if (r.every && due.distanceLeft != null) return 1 - due.distanceLeft / r.every
  if (due.daysLeft != null && due.date) {
    const total = r.lastDoneAt ? daysBetween(r.lastDoneAt, due.date) : r.everyMonths ? r.everyMonths * 30.4 : 365
    if (total > 0) return 1 - due.daysLeft / total
  }
  return undefined
}

/**
 * Mark (final look, D's Now card): the one thing to do now. The most urgent reminder due within 2 weeks
 * (or overdue) first; otherwise the next step of a job you're doing. One card, never a list.
 */
export function NowCard() {
  const [doneOpen, setDoneOpen] = useState(false)
  const now = useLiveQuery(async () => {
    const all = await loadDue()
    const dueAll = all.filter((x) => x.due.state === 'overdue' || x.due.state === 'soon')
    const due = all.find((x) => x.due.state === 'overdue' || (x.due.state === 'soon' && (x.due.daysLeft ?? x.due.estDays ?? 0) <= 14))
    if (due) return { kind: 'reminder' as const, ...due, more: dueAll.length - 1 }
    const vehicles = new Map((await db.vehicles.toArray()).map((v) => [v.id, v]))
    const doing = (await db.jobs.toArray())
      .filter((j) => laneOf(j.status) === 'doing' && (!j.vehicleId || !vehicles.get(j.vehicleId)?.archived))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byOrder(a, b))[0]
    if (doing) return { kind: 'job' as const, job: doing, v: doing.vehicleId ? vehicles.get(doing.vehicleId) : undefined }
    return { kind: 'none' as const }
  }, [])
  if (!now) return null
  if (now.kind === 'none') return <NextCard label={tr('Now')} title={tr('Nothing due soon')} detail={tr('Tap + to add an idea, or pick something from a vehicle\'s board.')} />

  if (now.kind === 'job') {
    const info = nextStepInfo(now.job)
    return (
      <section aria-labelledby="now-h" className="card bg-base-200 mx-4 mb-3 p-4">
        <Link to={`/jobs/${now.job.id}`} className="flex items-start gap-3">
          <IconTile name="build" tint="blue" size={36} />
          <span className="flex-1 min-w-0">
            <span className="block text-xs font-bold uppercase tracking-wider text-muted">{tr('Now')} · {now.v?.nickname ?? tr('General')}</span>
            <span id="now-h" className="block font-display text-xl text-strong">{info ? info.step.text : now.job.title}</span>
            {info && <span className="block text-muted">{now.job.title}</span>}
          </span>
        </Link>
        {info && <>
          <p className="mt-3"><span className="font-display text-4xl text-strong tabular">{info.stepNo}</span> <span className="text-muted">{tr('of {n} steps', { n: info.stepCount })}</span></p>
          <div className="now-bar mt-2" role="progressbar" aria-label={tr('Progress')} aria-valuemin={0} aria-valuemax={info.stepCount} aria-valuenow={info.stepNo - 1}>
            <span style={{ width: `${((info.stepNo - 1) / info.stepCount) * 100}%` }} />
          </div>
        </>}
      </section>
    )
  }

  const { r, v, due, more } = now
  const m = due.short.match(/^(-?[\d.,]+)\s*(.*)$/)
  const p = progressOf(r, due)
  const act = async (f: () => Promise<unknown>) => { await f(); void syncNotifications() }
  return (
    <section aria-labelledby="now-h" className="card bg-base-200 mx-4 mb-3 p-4">
      <div className="flex items-start gap-3">
        <ReminderIcon r={r} due={due} size={36} />
        <button type="button" onClick={() => openReminder(r.id)} className="flex-1 min-w-0 text-left">
          <span className="block text-xs font-bold uppercase tracking-wider text-muted">{tr('Now')} · {v?.nickname ?? tr('General')}</span>
          <span id="now-h" className="block font-display text-xl text-strong">{r.title || kindLabel[r.kind]}</span>
        </button>
        {more > 0 && <Link to="/reminders" className="text-accent font-bold text-sm min-h-11 flex items-center shrink-0">{tr('+{n} more due', { n: more })}</Link>}
      </div>
      <p className="mt-3">
        {m ? <><span className={`font-display text-4xl tabular ${due.state === 'overdue' ? 'text-warning' : 'text-strong'}`}>{m[1]}</span> <span className="text-muted">{m[2]}</span></>
          : <span className="font-display text-2xl text-strong">{due.short}</span>}
      </p>
      <p className="text-sm text-muted">{due.text}</p>
      {p != null && (
        <div className="now-bar mt-3" role="progressbar" aria-label={tr('Progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, Math.max(0, p)) * 100)}>
          <span style={{ width: `${Math.min(1, Math.max(0, p)) * 100}%` }} />
        </div>
      )}
      <div className="flex gap-2 mt-4">
        <button type="button" className="btn btn-primary flex-1" onClick={() => setDoneOpen(true)}>{tr('Mark done')}</button>
        <button type="button" className="btn btn-tonal flex-1" onClick={() => act(() => snooze(r, 7))}>{tr('Snooze')}</button>
      </div>
      <DoneDialog open={doneOpen} r={r} onClose={() => setDoneOpen(false)} onSave={(o) => act(() => markDone(r, v, o)).then(() => setDoneOpen(false))} />
    </section>
  )
}
