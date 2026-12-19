import { useEffect, useState } from 'react'
import { db, now, type MileageEntry } from '../db'
import { Field } from './ui'
import { Sheet, showToast } from './inplace'
import { tr } from '../i18n'
import type { DoneEntry } from '../lib/reminders'
import { DateField, backChips } from './DatePicker'

/** Fran: what a row of Service history or Mileage readings can edit. */
export type HistoryTarget =
  | { kind: 'reading'; entry: MileageEntry }
  | { kind: 'done'; reminderId: string; index: number; entry: DoneEntry }

/** After a reading changes or goes, the vehicle's current mileage is the newest reading left (so it can go down). */
async function syncVehicleMileage(vehicleId: string) {
  const last = (await db.mileage.where('vehicleId').equals(vehicleId).sortBy('at')).at(-1)
  await db.vehicles.update(vehicleId, { mileage: last?.reading, mileageAt: last?.at, updatedAt: now() })
}

const day = (s: string) => s.slice(0, 10)

/** Edit or delete one mileage reading or one "marked done" entry. Delete has an Undo. */
export function HistoryEditSheet({ target, onClose }: { target: HistoryTarget | null; onClose: () => void }) {
  const [date, setDate] = useState('')
  const [reading, setReading] = useState('')
  const [cost, setCost] = useState('')
  useEffect(() => {
    if (!target) return
    const e = target.entry
    setDate(day(e.at)); setReading(e.reading != null ? String(e.reading) : '')
    setCost(target.kind === 'done' && target.entry.cost != null ? String(target.entry.cost) : '')
  }, [target])

  async function save() {
    if (!target || !date) return
    const n = reading.trim() === '' ? undefined : Number(reading)
    if (n != null && (!Number.isFinite(n) || n < 0)) return
    if (target.kind === 'reading') {
      if (n == null) return
      const m = target.entry
      await db.mileage.update(m.id, { at: date === day(m.at) ? m.at : `${date}T12:00:00.000Z`, reading: n })
      await syncVehicleMileage(m.vehicleId)
    } else {
      const r = await db.reminders.get(target.reminderId)
      if (!r?.history) return
      const c = cost.trim() === '' ? undefined : Number(cost)
      const history = r.history.map((h, i) => (i === target.index ? { ...h, at: date, reading: n, cost: c } : h))
      await db.reminders.update(r.id, { history, updatedAt: now() })
    }
    showToast(tr('Saved'))
    onClose()
  }

  async function remove() {
    if (!target) return
    if (target.kind === 'reading') {
      const m = target.entry
      await db.mileage.delete(m.id)
      await syncVehicleMileage(m.vehicleId)
      showToast(tr('Deleted'), async () => { await db.mileage.put(m); await syncVehicleMileage(m.vehicleId) })
    } else {
      const r = await db.reminders.get(target.reminderId)
      if (!r?.history) return
      const before = r
      await db.reminders.update(r.id, { history: r.history.filter((_, i) => i !== target.index), updatedAt: now() })
      showToast(tr('Deleted'), async () => { await db.reminders.put(before) })
    }
    onClose()
  }

  const title = target?.kind === 'reading' ? tr('Edit mileage reading') : tr('Edit history entry')
  return (
    <Sheet open={!!target} title={title} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save() }}>
        <DateField label={tr('Date')} value={date || undefined} onChange={(d) => { if (d) setDate(d) }} quick={backChips()} />
        <Field label={tr('Mileage')}><input type="number" inputMode="numeric" min="0" className="input w-full" required={target?.kind === 'reading'} value={reading} onChange={(e) => setReading(e.target.value)} /></Field>
        {target?.kind === 'done' && <Field label={tr('Cost')}><input type="number" inputMode="decimal" min="0" step="0.01" className="input w-full" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>}
        <div className="flex flex-wrap gap-3 justify-between mt-2">
          <button type="button" className="btn btn-outline min-h-12" onClick={() => void remove()}>{tr('Delete')}</button>
          <button type="submit" className="btn btn-primary min-h-12">{tr('Save')}</button>
        </div>
      </form>
    </Sheet>
  )
}
