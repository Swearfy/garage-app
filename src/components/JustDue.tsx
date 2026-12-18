import { useEffect, useState } from 'react'
import { newlyDue } from '../lib/reminders'
import { ReminderCard } from './ReminderRow'
import { tr } from '../i18n'

/**
 * Show after a new mileage reading is saved: reminders that just became due soon or overdue.
 * Pass the reading from before the update; nothing shows when nothing changed.
 */
export function JustDue({ vehicleId, fromReading, savedAt }: { vehicleId: string; fromReading?: number; savedAt: string }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof newlyDue>>>([])
  useEffect(() => {
    let live = true
    if (savedAt) void newlyDue(vehicleId, fromReading).then((x) => { if (live) setItems(x) })
    return () => { live = false }
  }, [vehicleId, fromReading, savedAt])
  if (!items.length) return null
  return (
    <section aria-live="polite" aria-labelledby={`jd-${vehicleId}`} className="mt-3">
      <h3 id={`jd-${vehicleId}`} className="section-label mb-2">{tr('Now due after that reading')}</h3>
      <ul>{items.map((x) => <ReminderCard key={x.r.id} {...x} />)}</ul>
    </section>
  )
}
