import { dayOf, db, newId, now, today, type EngineSwap, type Vehicle } from '../db'
import { tr } from '../i18n'
import { keepSwap } from './bin'
import { swapsOf } from './engines'
import { syncVehicleMileage } from './history'
import { afterDone, byEngine, dropCounted } from './reminders'
import { syncNotifications } from './remindersNotify'

export type SwapFields = Pick<EngineSwap, 'day' | 'display' | 'engineHad' | 'number' | 'cost'>

/** Each engine's number is said once: the one that comes out is the one that went in before it, and the last one in is the vehicle's. */
function linked(list: EngineSwap[], first: string | undefined): Pick<Vehicle, 'engines' | 'engineNumber'> {
  const engines = swapsOf({ engines: list }).map((s, i, all) => ({ ...s, oldNumber: i ? all[i - 1].number : first }))
  return { engines: engines.length ? engines : undefined, engineNumber: engines.length ? engines.at(-1)!.number : first }
}
const firstNumber = (v: Vehicle) => { const s = swapsOf(v)[0]; return s ? s.oldNumber : v.engineNumber }

/** Everything a swap touches, to put it all back. */
async function snapshot(vehicleId: string) {
  const [v, miles, reminders] = await Promise.all([db.vehicles.get(vehicleId), db.mileage.where('vehicleId').equals(vehicleId).toArray(), db.reminders.where('vehicleId').equals(vehicleId).toArray()])
  return { v: v!, miles, back: async () => {
    await db.transaction('rw', db.vehicles, db.mileage, db.reminders, async () => {
      await db.vehicles.put(v!)
      await db.mileage.where('vehicleId').equals(vehicleId).delete(); await db.mileage.bulkPut(miles)
      await db.reminders.bulkPut(reminders)
    })
    void syncNotifications()
  } }
}

/** A new swap, or `id` to correct one. The display's reading goes with it when there is none like it yet. Returns the undo. */
export async function saveSwap(vehicleId: string, f: SwapFields, id?: string): Promise<() => Promise<void>> {
  const { v, miles, back } = await snapshot(vehicleId)
  const old = v.engines?.find((s) => s.id === id), swap: EngineSwap = { ...old, ...f, id: id ?? newId() }
  await db.transaction('rw', db.vehicles, db.mileage, db.reminders, db.jobs, async () => {
    const others = miles.filter((m) => m.id !== old?.mileageId)
    const known = others.some((m) => dayOf(m.at) === f.day && m.reading === f.display) || (!old && f.day === today() && v.mileage === f.display)
    if (known) {
      if (old?.mileageId) await db.mileage.delete(old.mileageId)
      swap.mileageId = undefined
    } else {
      swap.mileageId = old?.mileageId ?? newId()
      await db.mileage.put({ id: swap.mileageId, vehicleId, at: f.day === today() ? now() : `${f.day}T12:00:00.000Z`, reading: f.display, unit: v.unit })
    }
    const next = { ...v, ...linked([...(v.engines ?? []).filter((s) => s.id !== swap.id), swap], firstNumber(v)) }
    await db.vehicles.update(vehicleId, { engines: next.engines, engineNumber: next.engineNumber, updatedAt: now() })
    // A date moved by hand, or a count that only started when the reminder was made, was for the old engine.
    if (!old) await db.reminders.where('vehicleId').equals(vehicleId).modify((r) => {
      if (!byEngine(r, next)) return
      delete r.only
      dropCounted(r, next)
    })
    await syncVehicleMileage(vehicleId)
  })
  void syncNotifications()
  return back
}

export async function deleteSwap(vehicleId: string, id: string): Promise<() => Promise<void>> {
  const { v, miles, back } = await snapshot(vehicleId), swap = v.engines?.find((s) => s.id === id)
  if (!swap) return async () => {}
  const reading = miles.find((m) => m.id === swap.mileageId)
  const kept = await keepSwap(v, tr('Engine changed'), swap, reading)
  await db.transaction('rw', db.vehicles, db.mileage, db.reminders, db.jobs, async () => {
    if (reading) await db.mileage.delete(reading.id)
    const next = linked(v.engines!.filter((s) => s.id !== id), firstNumber(v))
    // What counted from this engine has nothing left to count from: the display on that day it is.
    if (!next.engines) await db.reminders.where('vehicleId').equals(vehicleId).modify((r) => { if (byEngine(r, v) && afterDone(r) && !r.lastDoneAt && r.lastDoneReading == null) Object.assign(r, { lastDoneAt: swap.day, lastDoneReading: swap.display, counted: true }) })
    await db.vehicles.update(vehicleId, { ...next, updatedAt: now() })
    if (reading) await syncVehicleMileage(vehicleId)
  })
  void syncNotifications()
  return async () => { await back(); await db.bin.delete(kept) }
}

/** The number typed on Details is the engine that is in it now, so the last swap says the same. */
export const withEngineNumber = (v: Vehicle, number: string | undefined): Pick<Vehicle, 'engines' | 'engineNumber'> => {
  const last = swapsOf(v).at(-1)
  return { engineNumber: number, ...(last ? { engines: v.engines!.map((s) => (s.id === last.id ? { ...s, number } : s)) } : {}) }
}
