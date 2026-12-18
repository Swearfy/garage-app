import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, gbp, type Job } from '../db'
import { kindLabel, markRemindersDoneFromJob, remindersForJob, todayDay, type Reminder } from '../lib/reminders'
import { Icon } from './Icon'
import { locale } from '../i18n'
import { tr } from '../i18n'

/**
 * Mark (Anya 22:20, VISION step 5 "Log it"): the Finish job sheet.
 * Mileage now, what you paid, which reminders reset; then the job is Done and lands in History.
 */
export function FinishJob({ job, open, onClose, onFinished }: { job: Job; open: boolean; onClose: () => void; onFinished?: (addPhoto: boolean) => void }) {
  const v = useLiveQuery(() => (job.vehicleId ? db.vehicles.get(job.vehicleId) : undefined), [job.vehicleId])
  const reminders = useLiveQuery(() => (job.vehicleId ? db.reminders.where('vehicleId').equals(job.vehicleId).toArray() : []), [job.vehicleId])
  const [reading, setReading] = useState('')
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [bought, setBought] = useState<Record<string, boolean>>({})
  const [shop, setShop] = useState(job.shopCost != null ? String(job.shopCost) : '')
  const [reset, setReset] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  // Fran's matcher (oil, filter, brake, chain, tyre, MOT…): suggested reminders start ticked.
  const suggested = useLiveQuery(async () => new Set((await remindersForJob(job)).map((r) => r.id)), [job.id, job.title, job.vehicleId])
  if (!open) return null

  const isBought = (id: string, d: boolean) => bought[id] ?? d
  const priceOf = (id: string, d?: number) => prices[id] ?? (d != null ? String(d) : '')
  const resetOn = (r: Reminder) => reset[r.id] ?? !!suggested?.has(r.id)
  const live = (reminders ?? []).filter((r) => !r.off && r.kind !== 'mileage')
  const paid = job.parts.reduce((s, p) => s + (isBought(p.id, p.bought) ? Number(priceOf(p.id, p.price)) || 0 : 0), 0) + (Number(shop) || 0)
  const resets = live.filter(resetOn)
  const n = Number(reading)
  const readingOk = reading === '' || (Number.isFinite(n) && n >= 0)

  async function finish(e: FormEvent | null, addPhoto = false) {
    e?.preventDefault()
    if (!readingOk || busy) return
    setBusy(true)
    const day = todayDay()
    if (v && reading !== '' && n !== v.mileage) {
      await db.mileage.add({ id: newId(), vehicleId: v.id, at: now(), reading: n, unit: v.unit })
      await db.vehicles.update(v.id, { mileage: n, mileageAt: now(), updatedAt: now() })
    }
    const parts = job.parts.map((p) => {
      const b = isBought(p.id, p.bought)
      const price = priceOf(p.id, p.price) === '' ? undefined : Number(priceOf(p.id, p.price))
      return { ...p, bought: b, price, boughtAt: b ? p.boughtAt ?? day : p.boughtAt }
    })
    await db.jobs.update(job.id, {
      parts, status: 'Done', doneAt: now(), updatedAt: now(),
      shopCost: shop === '' ? undefined : Number(shop),
    })
    if (resets.length) await markRemindersDoneFromJob(resets.map((r) => r.id), { reading: reading !== '' ? n : v?.mileage, at: day, jobId: job.id })
    setBusy(false)
    onClose()
    onFinished?.(addPhoto)
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60" onClick={onClose}>
      <form role="dialog" aria-modal="true" aria-labelledby="fin-h" onSubmit={(e) => finish(e)} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto bg-base-200 rounded-t-[20px] p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3 mb-3">
          <Icon name="check" />
          <h2 id="fin-h" className="flex-1 text-xl font-bold">{tr('Finish job')}</h2>
          <button type="button" className="btn btn-ghost btn-circle" aria-label={tr('Close')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <p className="mb-4 font-bold">{job.title}</p>

        {v && (
          <label className="block mb-4">
            <span className="block font-bold mb-1">{tr('Mileage now')}{' '}<span className="font-normal text-muted">{tr('(optional)')}</span></span>
            <input className="input w-full" inputMode="numeric" placeholder={v.mileage != null ? `Last: ${v.mileage.toLocaleString(locale())} ${v.unit}` : `In ${v.unit}`}
              value={reading} onChange={(e) => setReading(e.target.value.replace(/[^\d]/g, ''))} aria-invalid={!readingOk} />
          </label>
        )}

        {job.parts.length > 0 && (
          <fieldset className="mb-4">
            <legend className="font-bold mb-1">{tr('What you paid')}</legend>
            <ul>
              {job.parts.map((p) => (
                <li key={p.id} className="flex items-center gap-3 min-h-12">
                  <label className="flex items-center gap-3 flex-1 min-w-0">
                    <input type="checkbox" className="checkbox" checked={isBought(p.id, p.bought)} onChange={(e) => setBought({ ...bought, [p.id]: e.target.checked })} />
                    <span className="min-w-0 break-words">{p.name}</span>
                  </label>
                  <label className="flex items-center gap-1 shrink-0"><span className="text-muted">£</span>
                    <input className="input w-24" inputMode="decimal" aria-label={`Price of ${p.name}`} value={priceOf(p.id, p.price)}
                      onChange={(e) => setPrices({ ...prices, [p.id]: e.target.value.replace(/[^\d.]/g, '') })} />
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <label className="flex items-center gap-3 mb-4">
          <span className="flex-1"><span className="block font-bold">{tr('Garage bill')}</span><span className="text-sm text-muted">{tr('Only if a shop did some of it.')}</span></span>
          <span className="text-muted">£</span>
          <input className="input w-24" inputMode="decimal" value={shop} onChange={(e) => setShop(e.target.value.replace(/[^\d.]/g, ''))} />
        </label>

        <div className="rounded-[14px] bg-base-300 p-3 mb-4">
          <p className="font-bold mb-1">{tr('This will also')}</p>
          <ul className="space-y-1">
            {live.filter((r) => suggested?.has(r.id)).map((r) => (
              <li key={r.id}>
                <label className="flex items-center gap-3 min-h-11">
                  <input type="checkbox" className="checkbox" checked={resetOn(r)} onChange={(e) => setReset({ ...reset, [r.id]: e.target.checked })} />
                  <span>{tr('Reset reminder:')}{' '}{r.title || kindLabel[r.kind]}</span>
                </label>
              </li>
            ))}
            {live.some((r) => !suggested?.has(r.id)) && (
              <li>
                <details>
                  <summary className="min-h-11 flex items-center cursor-pointer text-muted">{tr('Reset another reminder')}</summary>
                  <ul>{live.filter((r) => !suggested?.has(r.id)).map((r) => (
              <li key={r.id}>
                <label className="flex items-center gap-3 min-h-11">
                  <input type="checkbox" className="checkbox" checked={resetOn(r)} onChange={(e) => setReset({ ...reset, [r.id]: e.target.checked })} />
                  <span>{tr('Reset reminder:')}{' '}{r.title || kindLabel[r.kind]}</span>
                </label>
              </li>
            ))}</ul>
                </details>
              </li>
            )}
            <li className="min-h-8">{tr('Add')}{' '}{paid > 0 ? gbp(paid) : 'nothing'}{' '}{tr('to spending')}</li>
            <li className="min-h-8">{tr('Move the job to History')}</li>
          </ul>
        </div>

        <button className="btn btn-primary w-full mb-2" disabled={busy || !readingOk}>{tr('Finish job')}</button>
        <button type="button" className="btn btn-ghost w-full" disabled={busy || !readingOk} onClick={() => finish(null, true)}>
          <Icon name="camera" />{tr('Finish and add a photo')}
        </button>
      </form>
    </div>
  )
}
