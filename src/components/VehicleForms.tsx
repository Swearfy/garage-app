import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, type JobStatus, type Vehicle, dayOf } from '../db'
import { keepDeleted, restoreDeleted } from '../lib/bin'
import { removeFlagsFor } from '../lib/flags'
import { fitOn } from '../lib/fits'
import { dropVehicleParts } from '../lib/parts'
import { photoIdsOf } from '../lib/photoIds'
import { bigJump, removeRemindersFor } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { Icon } from './Icon'
import { Sheet, showToast } from './inplace'
import { MenuButton } from './MenuButton'
import { FormField, SaveButton } from './note'
import { ConfirmDialog } from './ui'
import { num, shortDayFmt, tr } from '../i18n'
import { milesOf, milesShown, typedMiles } from '../lib/typedMiles'

/** Picture garage: the small forms that open from the vehicle page. Each needs one thing at most. */

/** Miles today. A lower number than last time only says so; saving again keeps it. */
export function MilesSheet({ v, open, onClose, onSaved }: { v: Vehicle; open: boolean; onClose: () => void; onSaved?: () => void }) {
  const [text, setText] = useState('')
  const [lower, setLower] = useState(false)
  useEffect(() => { if (open) { setText(''); setLower(false) } }, [open])
  const km = v.unit === 'km'
  const n = milesOf(text) ?? 0, jump = text ? bigJump(v, n) : undefined
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!text) return
    if (!lower && v.mileage != null && n < v.mileage) { setLower(true); return }
    const id = newId(), at = now()
    await db.mileage.add({ id, vehicleId: v.id, at, reading: n, unit: v.unit })
    await db.vehicles.update(v.id, { mileage: n, mileageAt: at, updatedAt: at })
    void syncNotifications()
    onClose(); onSaved?.()
    showToast(tr('Saved'), async () => { await db.mileage.delete(id); await db.vehicles.update(v.id, { mileage: v.mileage, mileageAt: v.mileageAt }); void syncNotifications() })
  }
  return (
    <Sheet open={open} title={km ? tr('Km today') : tr('Miles today')} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <input autoFocus inputMode="numeric" aria-label={km ? tr('Km today') : tr('Miles today')} className="box !text-[26px] font-bold tabular" value={milesShown(text)}
          placeholder={v.mileage != null ? num(v.mileage) : '0'} onChange={(e) => { setText(typedMiles(e.target.value)); setLower(false) }} />
        {jump && <p role="status" className="text-[15px] text-warning">{tr('{x} more than last time. Is that right?', { x: num(jump) })}</p>}
        {lower ? <p role="status" className="text-[15px] text-warning">{tr('That is lower than last time ({x}). Save it anyway?', { x: num(v.mileage!) })}</p>
          : v.mileage != null && <p className="text-[15px] text-muted">{v.mileageAt ? tr('Last time: {x} on {date}', { x: num(v.mileage), date: shortDayFmt(dayOf(v.mileageAt)) }) : tr('Last time: {x}', { x: num(v.mileage) })}</p>}
        <SaveButton disabled={!text}>{lower ? tr('Save it anyway') : tr('Save')}</SaveButton>
      </form>
    </Sheet>
  )
}

/** A new project needs only a name. After saving, the list shows it. */
export function NewProjectSheet({ vehicleId, open, onClose, onAdded }: { vehicleId?: string; open: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState<JobStatus>('Planned')
  useEffect(() => { if (open) { setTitle(''); setWhen('Planned') } }, [open])
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    const id = newId(), t = now()
    await db.jobs.add({ id, title: title.trim(), vehicleId, status: when, steps: [], toolIds: [], parts: [], createdAt: t, updatedAt: t })
    onClose()
    onAdded(id)
  }
  return (
    <Sheet open={open} title={tr('New project')} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <FormField label={tr('Name')}><input autoFocus className="box" placeholder={tr('e.g. Fix the rust')} value={title} onChange={(e) => setTitle(e.target.value)} /></FormField>
        <div><span className="block text-sm text-muted mb-1">{tr('Status')}</span>
          <MenuButton<JobStatus> label={tr('Status')} value={when} onPick={setWhen} options={[{ value: 'In progress', label: tr('In progress') }, { value: 'Planned', label: tr('Next') }, { value: 'Idea', label: tr('Later') }]} /></div>
        <SaveButton disabled={!title.trim()} />
      </form>
    </Sheet>
  )
}

export const mileageText = (v: { mileage?: number; unit: string }) => (v.mileage == null ? undefined : `${num(v.mileage)} ${v.unit === 'km' ? 'km' : tr('miles')}`)

/** At the end of Details while editing. Asks first; it can be brought back for 30 days. */
export function DeleteVehicle({ v, onDeleted }: { v: Vehicle; onDeleted: () => void }) {
  const nav = useNavigate(), [del, setDel] = useState(false)
  const jobs = useLiveQuery(() => db.jobs.where('vehicleId').equals(v.id).count(), [v.id])
  const hasParts = useLiveQuery(async () => (await db.tools.filter((t) => !!fitOn(t, v.id)).count()) > 0, [v.id])
  async function remove() {
    const flags = await db.flags.where('vehicleId').equals(v.id).toArray(), pics = [v.photoId, ...flags.flatMap(photoIdsOf)].filter((x) => x != null)
    const jobIds = (await db.jobs.where('vehicleId').equals(v.id).toArray()).map((j) => j.id)
    const kept = await keepDeleted('vehicle', v.nickname, [{ table: 'vehicles', value: v }, ...[
      ['mileage', await db.mileage.where('vehicleId').equals(v.id).toArray()], ['reminders', await db.reminders.where('vehicleId').equals(v.id).toArray()],
      ['flags', flags], ['photos', (await db.photos.bulkGet(pics)).filter((p) => p != null)],
    ].flatMap(([table, rows]) => (rows as object[]).map((value) => ({ table: table as string, value }))), ...(await dropVehicleParts(v.id))], { vehicleId: v.id, jobIds })
    await db.mileage.where('vehicleId').equals(v.id).delete()
    if (v.photoId) await db.photos.delete(v.photoId)
    await removeFlagsFor(v.id)
    // Its projects stay, not tied to a vehicle.
    await db.jobs.where('vehicleId').equals(v.id).modify((j) => { j.vehicleId = undefined })
    await db.vehicles.delete(v.id)
    await removeRemindersFor(v.id)
    setDel(false); onDeleted()
    setTimeout(() => { nav('/', { replace: true }); showToast(tr('Deleted'), async () => { await restoreDeleted(kept); void syncNotifications() }) }, 150)
  }
  return (
    <>
      <button type="button" className="link-btn !text-error" onClick={() => setDel(true)}><Icon name="trash" size={20} />{tr('Delete vehicle')}</button>
      <ConfirmDialog open={del} title={tr('Delete this vehicle?')} confirm={tr('Delete')} onConfirm={() => void remove()} onCancel={() => setDel(false)}
        text={tr(hasParts ? '{name}, its parts list, mileage, reminders and issues are deleted. For 30 days you can get them back in Settings.' : '{name}, its mileage, reminders and issues are deleted. For 30 days you can get them back in Settings.', { name: v.nickname }) + (jobs ? ' ' + tr('Its projects stay, without a vehicle.') : '')} />
    </>
  )
}
