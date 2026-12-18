import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, type Job } from '../db'
import { distance } from '../lib/vehicles'
import { kindLabel, longDate } from '../lib/reminders'
import { useState } from 'react'
import { tr } from '../i18n'
import { HistoryEditSheet, type HistoryTarget } from './HistoryEditSheet'
import { Icon } from './Icon'

type Row = { key: string; at: string; title: string; who?: string; reading?: number; approx?: boolean; cost?: number; to?: string; kind: 'job' | 'reminder' | 'mileage'; edit?: HistoryTarget }

/** Service history: finished jobs and reminders marked done, newest first. Mileage readings have their own section. */
export function ServiceHistory({ vehicleId }: { vehicleId: string }) {
  const [all, setAll] = useState(false)
  const [editing, setEditing] = useState<HistoryTarget | null>(null)
  const data = useLiveQuery(async () => {
    const [v, jobs, rems, miles] = await Promise.all([
      db.vehicles.get(vehicleId),
      db.jobs.where('vehicleId').equals(vehicleId).filter((j) => j.status === 'Done' || j.status === 'Sent to a shop').toArray(),
      db.reminders.where('vehicleId').equals(vehicleId).toArray(),
      db.mileage.where('vehicleId').equals(vehicleId).sortBy('at'),
    ])
    // Mileage nearest on or before a date, shown as "about".
    const readingAt = (at: string) => [...miles].reverse().find((m) => m.at.slice(0, 10) <= at.slice(0, 10))?.reading
    const rows: Row[] = []
    for (const j of jobs as Job[]) {
      const at = j.doneAt ?? j.updatedAt
      const parts = j.parts.filter((p) => p.bought && p.price != null).reduce((n, p) => n + (p.price ?? 0), 0)
      const cost = parts + (j.shopCost ?? 0)
      rows.push({ key: j.id, kind: 'job', at, title: j.title, who: j.doneBy, reading: readingAt(at), approx: true, cost: cost || undefined, to: `/jobs/${j.id}` })
    }
    for (const r of rems) for (const [i, h] of (r.history ?? []).entries()) {
      const title = r.kind === 'service' || r.kind === 'other' ? r.title : `${kindLabel[r.kind]} ${r.kind === 'mot' ? 'passed' : 'renewed'}${h.newDate ? `, next ${longDate(h.newDate)}` : ''}`
      rows.push({ key: `${r.id}-${i}`, kind: 'reminder', at: h.at, title, reading: h.reading, cost: h.cost, to: `/reminders/${r.id}`, edit: { kind: 'done', reminderId: r.id, index: i, entry: h } })
    }
    rows.sort((a, b) => b.at.localeCompare(a.at))
    return { v, rows }
  }, [vehicleId])
  if (!data?.v) return null
  const { v, rows } = data
  const work = rows.filter((r) => r.kind !== 'mileage').length

  return (
    <section aria-labelledby={`hist-${vehicleId}`} className="mx-4 mb-4">
      <h2 id={`hist-${vehicleId}`} className="section-label mb-2">{tr('Service history')}{work ? ` · ${work} done` : ''}</h2>
      <div className="card bg-base-200 px-4">
        {rows.length === 0 && <p className="text-muted py-3">{tr('Nothing yet. Finished jobs and reminders you mark done show here.')}</p>}
        <ol>
          {(all ? rows : rows.slice(0, 6)).map((r) => {
            const meta = [
              longDate(r.at),
              r.reading != null && `${r.approx ? 'about ' : ''}${distance(r.reading, v.unit)}`,
              r.kind !== 'mileage' && (r.who ? `by ${r.who}` : r.kind === 'job' ? 'by me' : undefined),
              r.cost != null && gbp(r.cost),
            ].filter(Boolean).join(' · ')
            const body = (
              <span className="flex-1">
                <span className={`block ${r.kind === 'mileage' ? 'text-muted' : ''}`}>{r.title}</span>
                <span className="block text-sm text-muted tabular">{meta}</span>
              </span>
            )
            const cls = 'flex items-center gap-3 min-h-14 py-2'
            return (
              <li key={r.key} className="border-b border-neutral last:border-b-0 flex items-center gap-2">
                <div className="flex-1 min-w-0">{r.to ? <Link to={r.to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>}</div>
                {r.edit && <button type="button" className="btn btn-ghost btn-circle" aria-label={`${tr('Edit')}: ${r.title}`} onClick={() => setEditing(r.edit!)}><Icon name="edit" /></button>}
              </li>
            )
          })}
        </ol>
        {rows.length > 6 && !all && <button className="btn btn-text min-h-12 px-0" onClick={() => setAll(true)}>{tr('Show all')}{' '}{rows.length}</button>}
      </div>
      <HistoryEditSheet target={editing} onClose={() => setEditing(null)} />
    </section>
  )
}
