import { useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, type Job, type MileageEntry, type Vehicle } from '../db'
import { distance } from '../lib/vehicles'
import { kindLabel, longDate, todayDay, type DoneEntry } from '../lib/reminders'
import { DatePickerSheet, backChips } from './DatePicker'
import { Sheet, showToast } from './inplace'
import { Icon } from './Icon'
import { fmtDate, locale, tr } from '../i18n'

/*
 * Mark (Anya's redesign 18 Dec 22:35, canvas "Service history, editable"): the History tab is one list.
 * Chips All · Mileage · Jobs · + Add. Every row is tappable: readings and "marked done" entries open an inline
 * editor (date via the calendar, value, Delete entry, ✕/✓); finished jobs open the job. A lower reading is allowed
 * with an amber note naming the one before it. Delete shows "Entry deleted · Undo".
 */
type Filter = 'all' | 'mileage' | 'jobs'
type Row =
  | { key: string; kind: 'job'; at: string; title: string; reading?: number; cost?: number; job: Job }
  | { key: string; kind: 'done'; at: string; title: string; reading?: number; cost?: number; reminderId: string; index: number; entry: DoneEntry }
  | { key: string; kind: 'reading'; at: string; title: string; reading: number; entry: MileageEntry }

/** After a reading changes or goes, the vehicle's mileage is the newest reading left (so it can go down). */
async function syncVehicleMileage(vehicleId: string) {
  const last = (await db.mileage.where('vehicleId').equals(vehicleId).sortBy('at')).at(-1)
  await db.vehicles.update(vehicleId, { mileage: last?.reading, mileageAt: last?.at, updatedAt: now() })
}

export function ServiceHistory({ vehicleId }: { vehicleId: string }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [all, setAll] = useState(false)
  const data = useLiveQuery(async () => {
    const [v, jobs, rems, miles] = await Promise.all([
      db.vehicles.get(vehicleId),
      db.jobs.where('vehicleId').equals(vehicleId).filter((j) => j.status === 'Done' || j.status === 'Sent to a shop' || j.status === 'Dropped').toArray(),
      db.reminders.where('vehicleId').equals(vehicleId).toArray(),
      db.mileage.where('vehicleId').equals(vehicleId).sortBy('at'),
    ])
    const readingAt = (at: string) => [...miles].reverse().find((m) => m.at.slice(0, 10) <= at.slice(0, 10))?.reading
    const rows: Row[] = []
    for (const j of jobs) {
      const at = j.doneAt ?? j.updatedAt
      const cost = j.parts.filter((p) => p.bought && p.price != null).reduce((n, p) => n + (p.price ?? 0) * (p.qty ?? 1), 0) + (j.shopCost ?? 0)
      rows.push({ key: j.id, kind: 'job', at, title: j.title, reading: readingAt(at), cost: cost || undefined, job: j })
    }
    for (const r of rems) for (const [i, h] of (r.history ?? []).entries()) {
      const title = r.kind === 'service' || r.kind === 'other' ? r.title : r.kind === 'mot' ? tr('MOT passed') : tr('{x} renewed', { x: kindLabel[r.kind] })
      rows.push({ key: `${r.id}-${i}`, kind: 'done', at: h.at, title, reading: h.reading, cost: h.cost, reminderId: r.id, index: i, entry: h })
    }
    for (const m of miles) rows.push({ key: m.id, kind: 'reading', at: m.at, title: distance(m.reading, m.unit), reading: m.reading, entry: m })
    rows.sort((a, b) => b.at.localeCompare(a.at))
    return { v, rows, miles }
  }, [vehicleId])
  if (!data?.v) return null
  const { v, rows, miles } = data
  const shown = rows.filter((r) => filter === 'all' || (filter === 'mileage' ? r.kind === 'reading' : r.kind !== 'reading'))
  const chip = (on: boolean) => `shrink-0 min-h-11 px-4 rounded-md ${on ? 'bg-[var(--nav-pill)] text-strong font-bold' : 'bg-base-300'}`

  return (
    <section aria-label={tr('History')} className="mx-4 mb-4">
      <div role="group" aria-label={tr('Show')} className="flex gap-2 overflow-x-auto mb-3">
        {([['all', tr('All')], ['mileage', tr('Mileage')], ['jobs', tr('Jobs')]] as [Filter, string][]).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={filter === k} className={chip(filter === k)} onClick={() => setFilter(k)}>{l}</button>
        ))}
        <button type="button" className="shrink-0 min-h-11 px-4 rounded-md text-accent" onClick={() => setAdding(true)}>+ {tr('Add')}</button>
      </div>
      <div className="rounded-lg bg-base-200 px-4">
        {shown.length === 0 && <p className="text-muted py-3">{tr('Nothing yet. Finished jobs, reminders you mark done and mileage readings show here.')}</p>}
        <ol>
          {(all ? shown : shown.slice(0, 12)).map((r) => (
            <li key={r.key} className="border-b border-neutral last:border-b-0">
              {open === r.key && r.kind !== 'job'
                ? <RowEditor r={r} v={v} miles={miles} onClose={() => setOpen(null)} />
                : <RowView r={r} v={v} onOpen={() => setOpen(r.key)} />}
            </li>
          ))}
        </ol>
        {shown.length > 12 && !all && <button type="button" className="btn btn-text min-h-12 px-0" onClick={() => setAll(true)}>{tr('Show all')} {shown.length}</button>}
      </div>
      {rows.length > 0 && <p className="text-sm text-muted mt-2">{tr('Tap any entry to change or delete it.')}</p>}
      <AddEntry open={adding} v={v} onClose={() => setAdding(false)} />
    </section>
  )
}

function RowView({ r, v, onOpen }: { r: Row; v: Vehicle; onOpen: () => void }) {
  const day = fmtDate(r.at.slice(0, 10), { day: 'numeric', month: 'short', year: r.at.slice(0, 4) === todayDay().slice(0, 4) ? undefined : 'numeric' })
  const meta = r.kind === 'reading' ? `${day} · ${tr('reading')}`
    : [day, r.reading != null && distance(r.reading, v.unit), r.kind === 'job' ? (r.job.status === 'Dropped' ? tr('dropped') : r.job.doneBy ? tr('by {x}', { x: r.job.doneBy }) : tr('job done')) : tr('reminder done')].filter(Boolean).join(' · ')
  const body = (
    <>
      <span aria-hidden className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center icon-tile`} style={{ '--tile': r.kind === 'reading' ? '#9FB8E0' : r.kind === 'job' ? '#86C98F' : '#DDB36E' } as React.CSSProperties}>
        <Icon name={r.kind === 'reading' ? 'speed' : r.kind === 'job' ? 'build' : 'taskAlt'} size={20} />
      </span>
      <span className="flex-1 min-w-0"><span className={`block ${r.kind === 'reading' ? 'tabular text-strong' : 'text-strong'}`}>{r.title}</span><span className="block text-sm text-muted tabular">{meta}</span></span>
      {r.kind !== 'reading' && r.cost != null && <span className="tabular">{gbp(r.cost)}</span>}
    </>
  )
  const cls = 'w-full flex items-center gap-3 min-h-14 py-2 text-left'
  return r.kind === 'job'
    ? <Link to={`/jobs/${r.job.id}`} className={cls}>{body}</Link>
    : <button type="button" className={cls} aria-label={`${r.title}, ${meta}. ${tr('Tap to change')}`} onClick={onOpen}>{body}</button>
}

function RowEditor({ r, v, miles, onClose }: { r: Exclude<Row, { kind: 'job' }>; v: Vehicle; miles: MileageEntry[]; onClose: () => void }) {
  const [date, setDate] = useState(r.at.slice(0, 10))
  const [reading, setReading] = useState(r.reading != null ? String(r.reading) : '')
  const [cost, setCost] = useState(r.kind === 'done' && r.cost != null ? String(r.cost) : '')
  const [picker, setPicker] = useState(false)
  const n = reading.trim() === '' ? undefined : Number(reading.replace(/[,\s]/g, ''))
  const du = v.unit === 'km' ? 'km' : 'mi'
  // The reading just before this one in time (not counting itself).
  const prev = [...miles].filter((m) => (r.kind !== 'reading' || m.id !== r.entry.id) && (m.at.slice(0, 10) < date || (m.at.slice(0, 10) === date && m.at < r.at))).at(-1)
  const lower = n != null && prev && n < prev.reading

  async function save() {
    if (n != null && (!Number.isFinite(n) || n < 0)) return
    if (r.kind === 'reading') {
      if (n == null) return
      await db.mileage.update(r.entry.id, { at: date === r.entry.at.slice(0, 10) ? r.entry.at : `${date}T12:00:00.000Z`, reading: n })
      await syncVehicleMileage(r.entry.vehicleId)
    } else {
      const rem = await db.reminders.get(r.reminderId)
      if (!rem?.history) return
      const c = cost.trim() === '' ? undefined : Number(cost)
      await db.reminders.update(rem.id, { history: rem.history.map((h, i) => (i === r.index ? { ...h, at: date, reading: n, cost: c } : h)), updatedAt: now() })
    }
    showToast(tr('Saved'))
    onClose()
  }
  async function remove() {
    onClose()
    if (r.kind === 'reading') {
      const m = r.entry
      await db.mileage.delete(m.id); await syncVehicleMileage(m.vehicleId)
      showToast(tr('Entry deleted'), async () => { await db.mileage.put(m); await syncVehicleMileage(m.vehicleId) })
    } else {
      const rem = await db.reminders.get(r.reminderId)
      if (!rem?.history) return
      const before = rem
      await db.reminders.update(rem.id, { history: rem.history.filter((_, i) => i !== r.index), updatedAt: now() })
      showToast(tr('Entry deleted'), async () => { await db.reminders.put(before) })
    }
  }

  return (
    <form className="py-3 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <p className="font-bold text-strong">{r.kind === 'reading' ? tr('Edit reading') : r.title}</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1"><span className="text-sm text-muted">{tr('Date')}</span>
          <button type="button" className="input w-full text-left" onClick={() => setPicker(true)}>{longDate(date)}</button></label>
        <label className="flex flex-col gap-1"><span className="text-sm text-muted">{tr('Mileage')} ({du})</span>
          <input className="input w-full tabular" inputMode="numeric" value={reading} required={r.kind === 'reading'} onChange={(e) => setReading(e.target.value)} /></label>
        {r.kind === 'done' && <label className="flex flex-col gap-1"><span className="text-sm text-muted">{tr('Cost')}</span>
          <input className="input w-full tabular" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, ''))} /></label>}
      </div>
      {lower && <p role="status" className="text-sm text-warning">{tr("That's lower than the reading before it ({x}). Fine if you're fixing a typo.", { x: prev!.reading.toLocaleString(locale()) })}</p>}
      <div className="flex items-center gap-2">
        <button type="button" className="btn btn-text px-0 me-auto" onClick={() => void remove()}><Icon name="trash" />{tr('Delete entry')}</button>
        <button type="button" className="btn btn-tonal btn-icon" aria-label={tr('Cancel')} onClick={onClose}><Icon name="close" /></button>
        <button type="submit" className="btn btn-primary btn-icon" aria-label={tr('Save')}><Icon name="check" /></button>
      </div>
      <DatePickerSheet open={picker} title={tr('Date')} value={date} clearable={false} max={todayDay()} quick={backChips()} onPick={(d) => { if (d) setDate(d) }} onClose={() => setPicker(false)} />
    </form>
  )
}

/** + Add: a mileage reading, or past work done (saved as a finished job so it sits in History and Spending). */
function AddEntry({ open, v, onClose }: { open: boolean; v: Vehicle; onClose: () => void }) {
  const [what, setWhat] = useState<'reading' | 'work' | null>(null)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayDay())
  const [reading, setReading] = useState('')
  const [cost, setCost] = useState('')
  const [picker, setPicker] = useState(false)
  const close = () => { setWhat(null); setTitle(''); setDate(todayDay()); setReading(''); setCost(''); onClose() }
  const n = reading.trim() === '' ? undefined : Number(reading.replace(/[,\s]/g, ''))
  async function save() {
    if (what === 'reading') {
      if (n == null || !(n >= 0)) return
      await db.mileage.add({ id: newId(), vehicleId: v.id, at: date === todayDay() ? now() : `${date}T12:00:00.000Z`, reading: n, unit: v.unit })
      await syncVehicleMileage(v.id)
    } else {
      if (!title.trim()) return
      const c = cost.trim() === '' ? undefined : Number(cost)
      await db.jobs.add({ id: newId(), title: title.trim(), vehicleId: v.id, status: 'Done', doneAt: `${date}T12:00:00.000Z`, shopCost: c, steps: [], toolIds: [], parts: [], createdAt: now(), updatedAt: now() })
      if (n != null && n >= 0) await db.mileage.add({ id: newId(), vehicleId: v.id, at: `${date}T12:00:00.000Z`, reading: n, unit: v.unit })
      if (n != null) await syncVehicleMileage(v.id)
    }
    showToast(tr('Added to History'))
    close()
  }
  return (
    <Sheet open={open} title={what === 'reading' ? tr('Add a reading') : what === 'work' ? tr('Add past work') : tr('Add to History')} onClose={close}>
      {what == null ? (
        <ul className="divide-y divide-neutral">
          <li><button type="button" className="w-full min-h-14 flex items-center gap-3 text-left" onClick={() => setWhat('reading')}><Icon name="speed" />{tr('A mileage reading')}</button></li>
          <li><button type="button" className="w-full min-h-14 flex items-center gap-3 text-left" onClick={() => setWhat('work')}><Icon name="build" />{tr('Work done before (a service, a repair)')}</button></li>
        </ul>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
          {what === 'work' && <input autoFocus className="input w-full" aria-label={tr('What was done')} placeholder={tr('What was done, e.g. Cambelt change')} value={title} onChange={(e) => setTitle(e.target.value)} />}
          <button type="button" className="input w-full text-left" aria-label={`${tr('Date')}: ${longDate(date)}`} onClick={() => setPicker(true)}>{longDate(date)}</button>
          <input autoFocus={what === 'reading'} className="input w-full tabular" inputMode="numeric" aria-label={tr('Mileage')} placeholder={`${tr('Mileage')} (${v.unit === 'km' ? 'km' : 'mi'})${what === 'work' ? ' ' + tr('(optional)') : ''}`} value={reading} onChange={(e) => setReading(e.target.value)} />
          {what === 'work' && <input className="input w-full tabular" inputMode="decimal" aria-label={tr('Cost')} placeholder={`${tr('Cost')} ${tr('(optional)')}`} value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, ''))} />}
          <button className="btn btn-primary">{tr('Add')}</button>
          <DatePickerSheet open={picker} title={tr('Date')} value={date} clearable={false} max={todayDay()} quick={backChips()} onPick={(d) => { if (d) setDate(d) }} onClose={() => setPicker(false)} />
        </form>
      )}
    </Sheet>
  )
}
