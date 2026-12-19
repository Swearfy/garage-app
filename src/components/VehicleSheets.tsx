import { usePhotoUrl } from '../lib/usePhoto'
import { PhotoCrop } from './PhotoCrop'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { db, newId, now, today, type Fact, type Vehicle, type VehicleKind } from '../db'
import { syncNotifications } from '../lib/remindersNotify'
import { similarName } from '../lib/dupes'
import { Sheet, saveWithUndo, showToast } from './inplace'
import { Icon } from './Icon'
import { distance, roadStatus } from '../lib/vehicles'
import { tr } from '../i18n'

/**
 * Mark (Anya's edit-in-place spec, 18 Dec): the sheets that replace the vehicle Edit page.
 * Photo (take, choose, remove) · one Quick look figure · On the road / laid up / SORN · New vehicle (5 fields).
 */

export function PhotoSheet({ v, open, onClose }: { v: Vehicle; open: boolean; onClose: () => void }) {
  // Mark (K's feedback): a picked photo goes through a crop step first.
  const [file, setFile] = useState<File | null>(null)
  const close = () => { setFile(null); onClose() }
  async function pick(blob: Blob) {
    const id = newId()
    await db.photos.add({ id, blob, createdAt: now() })
    const old = v.photoId
    await db.vehicles.update(v.id, { photoId: id, updatedAt: now() })
    if (old) await db.photos.delete(old)
    showToast(tr('Photo saved'))
    close()
  }
  async function remove() {
    if (!v.photoId) return
    const photo = await db.photos.get(v.photoId)
    await db.vehicles.update(v.id, { photoId: undefined, updatedAt: now() })
    await db.photos.delete(v.photoId)
    showToast(tr('Photo removed'), photo ? async () => { await db.photos.put(photo); await db.vehicles.update(v.id, { photoId: photo.id }) } : undefined)
    close()
  }
  const row = 'flex items-center gap-3 w-full min-h-14 font-bold cursor-pointer'
  return (
    <Sheet open={open} title={v.photoId ? tr('Change photo') : tr('Add a photo')} onClose={close}>
      {file ? <PhotoCrop file={file} onDone={(b) => void pick(b)} onCancel={() => setFile(null)} /> : <ul className="divide-y divide-neutral mb-2">
        <li><label className={row}><Icon name="camera" />{tr('Take a photo')}<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label></li>
        <li><label className={row}><Icon name="image" />{tr('Choose a photo')}<input type="file" accept="image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label></li>
        {v.photoId && <li><button type="button" className={`${row} text-error`} onClick={() => void remove()}><Icon name="trash" />{tr('Remove photo')}</button></li>}
      </ul>}
    </Sheet>
  )
}

/** One Quick look figure: value, where it came from, confirmed. Clearing the value removes it (Undo). */
export function FigureSheet({ v, k, label, placeholder, onClose }: { v: Vehicle; k: string | null; label: string; placeholder: string; onClose: () => void }) {
  const f: Fact | undefined = k ? v.specs?.[k as keyof NonNullable<Vehicle['specs']>] : undefined
  const [value, setValue] = useState(''), [source, setSource] = useState(''), [confirmed, setConfirmed] = useState(false)
  useEffect(() => { setValue(f?.value ?? ''); setSource(f?.source ?? ''); setConfirmed(!!f?.confirmed) }, [k, f?.value, f?.source, f?.confirmed])
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!k) return
    const specs = { ...(v.specs ?? {}) } as Record<string, Fact>
    if (value.trim()) specs[k] = { value: value.trim(), source: source.trim() || undefined, confirmed }
    else delete specs[k]
    await saveWithUndo(db.vehicles, v.id, { specs } as Partial<Vehicle>, value.trim() ? tr('Saved') : tr('Removed'))
    onClose()
  }
  return (
    <Sheet open={!!k} title={label} onClose={onClose}>
      <form onSubmit={save}>
        <label className="block mb-3"><span className="block text-sm font-bold mb-1">{label}</span>
          <input autoFocus className="input w-full" placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} /></label>
        <label className="block mb-3"><span className="block text-sm font-bold mb-1">{tr('Where it came from')}</span>
          <input className="input w-full" placeholder={tr('Source: link or where you read it')} value={source} onChange={(e) => setSource(e.target.value)} /></label>
        <label className="flex items-center gap-3 min-h-12 mb-3"><input type="checkbox" className="checkbox checkbox-primary" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{tr("Confirmed by the maker's manual or sheet")}</label>
        <p className="text-sm text-muted mb-3">{tr('Leave empty to remove it.')}</p>
        <button className="btn btn-primary w-full min-h-12">{tr('Save')}</button>
      </form>
    </Sheet>
  )
}

/** Header chip: On the road · Laid up · SORN. Changing it re-plans phone reminders. */
export function RoadStatus({ v }: { v: Vehicle }) {
  const [open, setOpen] = useState(false)
  const state = !v.laidUp ? 'road' : v.laidUp.sorn ? 'sorn' : 'laid'
  const label = { road: tr('On the road'), laid: tr('Laid up'), sorn: tr('Declared SORN') }
  const pick = async (s: 'road' | 'laid' | 'sorn') => {
    setOpen(false)
    if (s === state) return
    await saveWithUndo(db.vehicles, v.id, { laidUp: s === 'road' ? undefined : { since: v.laidUp?.since ?? today(), sorn: s === 'sorn' || undefined } }, label[s])
    void syncNotifications()
  }
  const hint = { road: tr('Reminders run as normal.'), laid: tr('Service reminders pause. MOT, tax and insurance still remind you.'), sorn: tr('All reminders pause.') }
  return (
    <>
      <button type="button" className="inline-flex items-center min-h-11" onClick={() => setOpen(true)} aria-label={tr('Status: {x}. Tap to change', { x: label[state] })}>
        <span className={`rounded-md px-2 py-0.5 text-sm font-bold ${state === 'road' ? 'bg-base-300' : 'bg-primary/20 text-primary'}`}>{label[state]} ▾</span>
      </button>
      <Sheet open={open} title={tr('Off the road')} onClose={() => setOpen(false)}>
        <ul className="divide-y divide-neutral mb-2">
          {(['road', 'laid', 'sorn'] as const).map((s) => (
            <li key={s}><button type="button" className="w-full text-left min-h-14 py-2" aria-pressed={s === state} onClick={() => void pick(s)}>
              <span className="block font-bold">{s === state ? '✓ ' : ''}{label[s]}</span><span className="block text-sm text-muted">{hint[s]}</span>
            </button></li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}

/** New vehicle: type, name, reg, unit, mileage. Everything else is added in place afterwards. */
export function NewVehicleSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate()
  const [kind, setKind] = useState<VehicleKind>('car')
  const [name, setName] = useState(''), [reg, setReg] = useState(''), [unit, setUnit] = useState<'mi' | 'km'>('mi'), [mileage, setMileage] = useState('')
  const [twin, setTwin] = useState<Vehicle | null>(null)
  useEffect(() => {
    if (!name.trim()) { setTwin(null); return }
    void db.vehicles.toArray().then((vs) => setTwin(vs.find((x) => !x.archived && similarName(x.nickname, name)) ?? null))
  }, [name])
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const id = newId(), t = now(), m = Number(mileage)
    await db.vehicles.add({ id, kind, nickname: name.trim(), reg: reg.trim().toUpperCase() || undefined, unit, mileage: mileage ? m : undefined, mileageAt: mileage ? today() : undefined, archived: false, createdAt: t, updatedAt: t })
    if (mileage) await db.mileage.add({ id: newId(), vehicleId: id, at: t, reading: m, unit })
    setName(''); setReg(''); setMileage('')
    onClose()
    nav(`/garage/${id}`)
  }
  const seg = (on: boolean) => `flex-1 flex items-center justify-center min-h-11 px-3 rounded-xl font-bold cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${on ? 'bg-base-300 text-base-content' : 'text-muted'}`
  return (
    <Sheet open={open} title={tr('Add a vehicle')} onClose={onClose}>
      <form onSubmit={save}>
        <fieldset className="mb-3"><legend className="text-sm font-bold mb-1">{tr('Type')}</legend>
          <div className="flex gap-1 p-1 rounded-2xl bg-base-300/50">
            {(['car', 'van', 'motorbike'] as const).map((k) => (
              <label key={k} className={seg(kind === k)}><input type="radio" name="kind" className="sr-only" checked={kind === k} onChange={() => setKind(k)} />{k === 'car' ? tr('Car') : k === 'van' ? tr('Van') : tr('Motorbike')}</label>
            ))}
          </div>
        </fieldset>
        <label className="block mb-1"><span className="block text-sm font-bold mb-1">{tr('Vehicle name')}</span>
          <input autoFocus required className="input w-full" placeholder={tr('What you call it, e.g. The van.')} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {twin && <p className="text-sm text-muted mb-2">{tr('You already have {x}.', { x: twin.nickname })} <button type="button" className="link min-h-11" onClick={() => { onClose(); nav(`/garage/${twin.id}`) }}>{tr('Open that one')}</button></p>}
        <label className="block mb-3 mt-2"><span className="block text-sm font-bold mb-1">{tr('Registration')} {tr('(optional)')}</span>
          <input className="input w-full font-mono uppercase" value={reg} onChange={(e) => setReg(e.target.value)} /></label>
        <div className="grid grid-cols-[1fr_auto] gap-3 items-end mb-4">
          <label className="block"><span className="block text-sm font-bold mb-1">{tr('Current mileage')} {tr('(optional)')}</span>
            <input className="input w-full" inputMode="numeric" value={mileage} onChange={(e) => setMileage(e.target.value.replace(/[^\d]/g, ''))} /></label>
          <fieldset><legend className="sr-only">{tr('Unit')}</legend>
            <div className="flex gap-1 p-1 rounded-2xl bg-base-300/50">
              {(['mi', 'km'] as const).map((u) => <label key={u} className={seg(unit === u)}><input type="radio" name="unit" className="sr-only" checked={unit === u} onChange={() => setUnit(u)} />{u === 'mi' ? tr('Miles') : tr('Km')}</label>)}
            </div>
          </fieldset>
        </div>
        <button className="btn btn-primary w-full min-h-12">{twin ? tr('Add another') : tr('Add a vehicle')}</button>
        <p className="text-sm text-muted mt-2">{tr('Add a photo, make, model and figures on the vehicle page afterwards.')}</p>
      </form>
    </Sheet>
  )
}

/** The vehicle page's photo: tap to change it. Without one, a dashed "Add a photo" area in the same place. */
export function VehiclePhoto({ v, onOpen }: { v: Vehicle; onOpen: () => void }) {
  const url = usePhotoUrl(v.photoId)
  if (v.photoId && !url) return <div className="mx-4 mb-3 aspect-video rounded-lg bg-base-200" />
  return url
    ? <button type="button" onClick={onOpen} aria-label={tr('Change photo')} className="relative block mx-4 mb-3 w-[calc(100%-2rem)] aspect-video rounded-lg overflow-hidden bg-neutral">
        <img src={url} alt="" className="w-full h-full object-cover" />
        {/* Final look: status + mileage chips on the photo (the status itself changes from the line below). */}
        <span className="photo-chip absolute top-2 left-2"><span className="status-dot" style={{ background: roadStatus(v).color }} />{roadStatus(v).word}</span>
        {v.mileage != null && <span className="photo-chip absolute bottom-2 left-2 tabular">{distance(v.mileage, v.unit)}</span>}
      </button>
    : <button type="button" onClick={onOpen} className="mx-4 mb-3 w-[calc(100%-2rem)] min-h-24 flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-neutral text-muted font-bold">
        <Icon name="camera" />{tr('Add a photo')}
      </button>
}
