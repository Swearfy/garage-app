import { useEffect, useState } from 'react'
import { db, type Vehicle } from '../db'
import type { Reminder } from '../lib/reminders'
import { convertInterval, convertReading } from '../lib/units'
import { syncNotifications } from '../lib/remindersNotify'
import { Sheet, showToast } from './inplace'
import { num, tr } from '../i18n'

/**
 * Mark (Jerry's spec step 1): switch a vehicle between miles and km. Shows the converted reading and
 * every distance reminder first; intervals are rounded and can be changed before applying.
 * Past mileage readings keep their own unit (they are converted when used).
 */
export function UnitChangeSheet({ v, open, onClose }: { v: Vehicle; open: boolean; onClose: () => void }) {
  const to = v.unit === 'mi' ? 'km' : 'mi'
  const word = (u: Vehicle['unit']) => (u === 'km' ? 'km' : tr('miles'))
  const [rems, setRems] = useState<Reminder[]>([])
  const [every, setEvery] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!open) return
    void db.reminders.where('vehicleId').equals(v.id).toArray().then((rs) => {
      const withDist = rs.filter((r) => r.every || r.lastDoneReading != null || r.remindDistance)
      setRems(withDist)
      setEvery(Object.fromEntries(withDist.filter((r) => r.every).map((r) => [r.id, String(convertInterval(r.every!, v.unit, to))])))
    })
  }, [open, v.id, v.unit, to])

  async function apply() {
    await db.transaction('rw', [db.vehicles, db.reminders], async () => {
      await db.vehicles.update(v.id, { unit: to, mileage: v.mileage != null ? convertReading(v.mileage, v.unit, to) : undefined, updatedAt: new Date().toISOString() })
      for (const r of rems) {
        const n = Number(every[r.id])
        await db.reminders.update(r.id, {
          every: r.every ? (n > 0 ? n : convertInterval(r.every, v.unit, to)) : undefined,
          lastDoneReading: r.lastDoneReading != null ? convertReading(r.lastDoneReading, v.unit, to) : undefined,
          remindDistance: r.remindDistance ? convertInterval(r.remindDistance, v.unit, to) : undefined,
          history: r.history?.map((d) => (d.reading != null ? { ...d, reading: convertReading(d.reading, v.unit, to) } : d)),
          updatedAt: new Date().toISOString(),
        })
      }
    })
    void syncNotifications()
    showToast(tr('Now in {x}', { x: word(to) }))
    onClose()
  }

  return (
    <Sheet open={open} title={to === 'km' ? tr('Change to km') : tr('Change to miles')} onClose={onClose}>
      <p className="mb-3">{tr('Check the new numbers. Intervals are rounded; change any before you apply.')}</p>
      <dl className="mb-4 divide-y divide-neutral border-y border-neutral">
        {v.mileage != null && (
          <div className="flex justify-between gap-3 py-3">
            <dt>{tr('Current mileage')}</dt>
            <dd className="tabular text-right">{num(v.mileage)} {word(v.unit)} → <b>{num(convertReading(v.mileage, v.unit, to))} {word(to)}</b></dd>
          </div>
        )}
        {rems.map((r) => (
          <div key={r.id} className="py-3">
            <dt className="font-bold mb-1">{r.title}</dt>
            {r.every ? (
              <dd className="flex items-center gap-2 flex-wrap">
                <span className="tabular">{tr('Every')} {num(r.every)} {word(v.unit)} →</span>
                <label className="flex items-center gap-2">
                  <input className="input w-28 tabular" inputMode="numeric" value={every[r.id] ?? ''} aria-label={tr('Every')}
                    onChange={(e) => setEvery((x) => ({ ...x, [r.id]: e.target.value.replace(/[^\d]/g, '') }))} />
                  {word(to)}
                </label>
              </dd>
            ) : null}
            {r.lastDoneReading != null && <dd className="text-sm text-muted tabular">{tr('Last done at')} {num(r.lastDoneReading)} → {num(convertReading(r.lastDoneReading, v.unit, to))} {word(to)}</dd>}
          </div>
        ))}
      </dl>
      <button type="button" className="btn btn-primary w-full min-h-12" onClick={() => void apply()}>{to === 'km' ? tr('Change to km') : tr('Change to miles')}</button>
    </Sheet>
  )
}
