import { db, newId, now, type Category, type Job, type Tool, type Vehicle } from '../db'
import { addDays, addMonths, todayDay, type Reminder } from './reminders'
import { tr } from '../i18n'

/**
 * Mao: demo data. Made-up vehicles, jobs, Kit and reminders so anyone can try the app.
 * Only ever loaded into the separate demo database (see demoMode.ts), never into real data.
 * Nothing here comes from the owner's own notes (those live only in the gitignored src/personal/).
 */
const D = 'demo-'

export async function hasDemo(): Promise<boolean> {
  return (await db.vehicles.where('id').startsWith(D).count()) > 0
}

export async function loadDemo(): Promise<void> {
  if (await hasDemo()) return
  const t = now(), day = todayDay()
  const cat = async (name: string) => {
    const found = (await db.categories.toArray()).find((c) => c.name === name)
    if (found) return found.id
    const c: Category = { id: D + 'cat-' + name, name, order: 99 }
    await db.categories.add(c); return c.id
  }
  const [hand, fluids, lifting] = [await cat('Hand tools'), await cat('Servicing and fluids'), await cat('Lifting and holding')]

  const vehicles: Vehicle[] = [
    { id: D + 'fiesta', kind: 'car', nickname: 'Daily Fiesta', reg: 'AB12 CDE', make: 'Ford', model: 'Fiesta', year: 2012, fuel: 'Petrol', unit: 'mi', mileage: 78200, mileageAt: day, archived: false, createdAt: t, updatedAt: t,
      specs: { oilGrade: { value: '5W-20', source: 'Demo figure', confirmed: false }, tyreFront: { value: '32 psi', source: 'Demo figure', confirmed: false } } },
    { id: D + 'transit', kind: 'van', nickname: 'Work van', reg: 'XY34 ZZZ', make: 'Ford', model: 'Transit', year: 2016, fuel: 'Diesel', unit: 'mi', mileage: 112400, mileageAt: day, archived: false, createdAt: t, updatedAt: t },
    { id: D + 'bike', kind: 'motorbike', nickname: 'Weekend bike', reg: 'MN56 OPQ', make: 'Honda', model: 'CB500', year: 2019, unit: 'mi', mileage: 9300, mileageAt: day, archived: false, createdAt: t, updatedAt: t },
  ]

  const tool = (id: string, name: string, categoryId: string, extra: Partial<Tool> = {}): Tool =>
    ({ id: D + id, name, categoryId, state: 'owned', kind: 'tool', createdAt: t, updatedAt: t, ...extra })
  const kit: Tool[] = [
    tool('socket', 'Socket set (1/2 inch)', hand, { where: 'Toolbox', paid: 45 }),
    tool('torque', 'Torque wrench', hand, { where: 'Toolbox', paid: 38 }),
    tool('jack', 'Trolley jack', lifting, { where: 'Garage', paid: 60 }),
    tool('stands', 'Axle stands (pair)', lifting, { state: 'wishlist', wishStatus: 'Need now', price: 32, shop: 'Halfords' }),
    tool('oilfilter', 'Oil filter wrench', fluids, { state: 'wishlist', wishStatus: 'Nice to have', price: 9 }),
    tool('oil', '5W-20 engine oil', fluids, { kind: 'material', amount: 2, unit: 'L', trackAmount: true, keepStocked: true, vehicleId: D + 'fiesta' }),
    tool('brakefluid', 'Brake fluid DOT 4', fluids, { kind: 'material', state: 'wishlist', price: 8, amount: 0, unit: 'L', trackAmount: true }),
    tool('chainlube', 'Chain lube', fluids, { kind: 'material', low: true, keepStocked: true, trackAmount: false, vehicleId: D + 'bike' }),
  ]

  const job = (id: string, title: string, vehicleId: string | undefined, status: Job['status'], extra: Partial<Job> = {}): Job =>
    ({ id: D + id, title, vehicleId, status, steps: [], toolIds: [], parts: [], createdAt: t, updatedAt: t, ...extra })
  const steps = (...items: [string, boolean][]) => items.map(([text, done]) => ({ id: newId(), text, done }))
  const jobs: Job[] = [
    job('oil', 'Oil and filter change', D + 'fiesta', 'In progress', {
      order: 0, toolIds: [D + 'socket', D + 'jack'], steps: steps(['Warm the engine', true], ['Drain the old oil', true], ['Fit new filter', false], ['Refill and check level', false]),
      parts: [{ id: newId(), name: 'Oil filter', price: 7.5, bought: true, boughtAt: day }, { id: newId(), name: '5W-20 oil, 4 L', price: 24, bought: false }] }),
    job('pads', 'Front brake pads', D + 'fiesta', 'Planned', { order: 1, notes: 'Check discs while the wheels are off.' }),
    job('lights', 'Replace worn wiper blades', D + 'fiesta', 'Idea'),
    job('shelves', 'Fit van shelving', D + 'transit', 'Paused', { pausedReason: 'Waiting for the plywood', order: 0 }),
    job('chain', 'Clean and lube the chain', D + 'bike', 'Done', { doneAt: addDays(day, -6), updatedAt: addDays(day, -6) }),
  ]

  const rem = (id: string, vehicleId: string, kind: Reminder['kind'], title: string, extra: Partial<Reminder> = {}): Reminder =>
    ({ id: D + id, vehicleId, kind, title, remindDays: 28, createdAt: t, updatedAt: t, ...extra })
  const reminders: Reminder[] = [
    rem('mot', D + 'fiesta', 'mot', 'MOT', { dueDate: addDays(day, 12) }),
    rem('tax', D + 'transit', 'tax', 'Vehicle tax', { dueDate: addMonths(day, 4), payment: 'one-off', amount: 195 }),
    rem('service', D + 'fiesta', 'service', 'Oil service', { every: 6000, everyMonths: 12, lastDoneAt: addMonths(day, -9), lastDoneReading: 74500 }),
    rem('ins', D + 'bike', 'insurance', 'Insurance', { dueDate: addMonths(day, 7), payment: 'monthly', amount: 24 }),
  ]

  await db.transaction('rw', [db.vehicles, db.tools, db.jobs, db.reminders, db.categories, db.spends], async () => {
    await db.vehicles.bulkAdd(vehicles)
    await db.tools.bulkAdd(kit)
    await db.jobs.bulkAdd(jobs)
    await db.reminders.bulkAdd(reminders)
    await db.spends.add({ id: D + 'spend', day, amount: 18, kind: 'Parts', label: tr('Wiper blades (demo)'), vehicleId: D + 'fiesta', createdAt: t, updatedAt: t })
  })
}

/**
 * Mark: PR 1 briefly put demo rows (ids "demo-") into the REAL database. Remove them once, outside demo mode.
 * Only demo ever made "demo-" ids, so this never touches the user's own rows.
 */
export async function cleanOldDemoRows(): Promise<void> {
  if (localStorage.getItem('garage.demoCleaned') === '1') return
  const isDemo = (id?: string) => !!id && id.startsWith(D)
  await db.transaction('rw', [db.vehicles, db.tools, db.jobs, db.reminders, db.categories, db.spends, db.mileage, db.specRows, db.photos], async () => {
    for (const table of [db.vehicles, db.tools, db.jobs, db.reminders, db.categories, db.spends, db.mileage, db.specRows, db.photos] as const) {
      await (table as typeof db.tools).where('id').startsWith(D).delete()
    }
    await db.jobs.filter((j) => isDemo(j.vehicleId)).delete()
    await db.reminders.filter((r) => isDemo(r.vehicleId)).delete()
    await db.spends.filter((s) => isDemo(s.vehicleId)).delete()
    await db.tools.filter((x) => isDemo(x.vehicleId)).delete()
  })
  localStorage.setItem('garage.demoCleaned', '1')
}
