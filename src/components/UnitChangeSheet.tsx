import { useEffect, useState } from 'react'
import { db, now, type DistanceUnit, type Flag, type MileageEntry, type Vehicle } from '../db'
import type { DoneEntry, Reminder } from '../lib/reminders'
import { convertEngines } from '../lib/engines'
import { convertInterval, convertReading } from '../lib/units'
import { syncNotifications } from '../lib/remindersNotify'
import { Sheet, showToast } from './inplace'
import { num, tr } from '../i18n'

type Way = 'convert' | 'keep'

/** Everything with a distance in it goes along, so a vehicle never has two units. Returns the undo. */
async function changeUnit(v: Vehicle, to: DistanceUnit, way: Way): Promise<() => Promise<void>> {
  const [miles, rems, flags, jobs] = await Promise.all([
    db.mileage.where('vehicleId').equals(v.id).toArray(), db.reminders.where('vehicleId').equals(v.id).toArray(), db.flags.where('vehicleId').equals(v.id).toArray(),
    db.jobs.where('vehicleId').equals(v.id).filter((j) => j.doneReading != null).toArray(),
  ])
  const from = v.unit, reading = (n?: number) => (n == null || way === 'keep' ? n : convertReading(n, from, to)), every = (n?: number) => (n == null || way === 'keep' ? n : convertInterval(n, from, to))
  const only = (o: Reminder['only']) => o && { ...o, at: reading(o.at) }
  const entry = (h: DoneEntry): DoneEntry => ({ ...h, reading: reading(h.reading), ...(h.was ? { was: { ...h.was, lastDoneReading: reading(h.was.lastDoneReading), dueAt: reading(h.was.dueAt), only: only(h.was.only) } } : {}) })
  // An old reading may still be in the other unit: first what it showed, then the change.
  const row = (m: MileageEntry): MileageEntry => ({ ...m, unit: to, reading: way === 'keep' ? convertReading(m.reading, m.unit, from) : convertReading(m.reading, m.unit, to) })
  await db.transaction('rw', [db.vehicles, db.reminders, db.mileage, db.flags, db.jobs], async () => {
    await db.vehicles.update(v.id, { unit: to, mileage: reading(v.mileage), ...(v.engines && way === 'convert' ? { engines: convertEngines(v.engines, from, to) } : {}), updatedAt: now() })
    await db.mileage.bulkPut(miles.map(row))
    await db.reminders.bulkPut(rems.map((r) => ({ ...r, every: every(r.every), remindDistance: every(r.remindDistance), lastDoneReading: reading(r.lastDoneReading), dueAt: reading(r.dueAt), only: only(r.only), history: r.history?.map(entry), updatedAt: now() })))
    await db.flags.bulkPut(flags.map((f): Flag => ({ ...f, fixedReading: reading(f.fixedReading) })))
    for (const j of jobs) await db.jobs.update(j.id, { doneReading: reading(j.doneReading!) })
  })
  return () => db.transaction('rw', [db.vehicles, db.reminders, db.mileage, db.flags, db.jobs], async () => {
    await db.vehicles.put(v); await db.mileage.bulkPut(miles); await db.reminders.bulkPut(rems); await db.flags.bulkPut(flags)
    for (const j of jobs) await db.jobs.update(j.id, { doneReading: j.doneReading })
  })
}

/** Miles to km or back: convert the numbers, or keep them when they were in the other unit all along. */
export function UnitChangeSheet({ v, open, onClose }: { v: Vehicle; open: boolean; onClose: () => void }) {
  const to = v.unit === 'mi' ? 'km' : 'mi'
  const word = (u: DistanceUnit) => (u === 'km' ? 'km' : tr('miles'))
  const [way, setWay] = useState<Way>('convert')
  useEffect(() => { if (open) setWay('convert') }, [open])
  const m = v.mileage, now_ = m != null ? `${num(m)} ${word(v.unit)}` : ''
  const ways: { value: Way; title: string; sub: string }[] = [
    { value: 'convert', title: tr('Convert the numbers'), sub: m != null ? tr('{a} becomes {b}', { a: now_, b: `${num(convertReading(m, v.unit, to))} ${word(to)}` }) : tr('Converts every reading, record and reminder') },
    { value: 'keep', title: tr('Keep the numbers'), sub: m != null ? tr('They were {u} all along: {x}', { u: word(to), x: `${num(m)} ${word(to)}` }) : tr('They were {u} all along', { u: word(to) }) },
  ]
  async function apply() {
    onClose()
    const undo = await changeUnit(v, to, way); void syncNotifications()
    showToast(tr('Now in {x}', { x: word(to) }), async () => { await undo(); void syncNotifications() })
  }
  return (
    <Sheet open={open} title={to === 'km' ? tr('Change to km') : tr('Change to miles')} onClose={onClose}>
      {m != null && <p className="mb-2">{tr('{name} says {x} now.', { name: v.nickname, x: now_ })}</p>}
      {ways.map((w) => (
        <label key={w.value} className="note-line flex items-center gap-3 min-h-14 py-2 cursor-pointer">
          <input type="radio" name="unit-way" className="radio radio-primary !rounded-full" checked={way === w.value} onChange={() => setWay(w.value)} />
          <span className="flex-1 min-w-0"><span className="block font-semibold">{w.title}</span><span className="block text-sm text-muted tabular">{w.sub}</span></span>
        </label>
      ))}
      <p className="text-sm text-muted my-3">{tr('Changes every reading, record and reminder of this vehicle.')}</p>
      <button type="button" className="btn btn-primary w-full min-h-12" onClick={() => void apply()}>{to === 'km' ? tr('Change to km') : tr('Change to miles')}</button>
    </Sheet>
  )
}
