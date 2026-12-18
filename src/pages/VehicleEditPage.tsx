import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, today, quickLookKeys, type DistanceUnit, type Fact, type QuickLookKey, type Vehicle, type VehicleKind } from '../db'
import { shrinkImage } from '../lib/image'
import { removeRemindersFor } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { usePhotoUrl } from '../lib/usePhoto'
import { Icon } from '../components/Icon'
import { TopBar, Field, ConfirmDialog } from '../components/ui'
import { locale } from '../i18n'
import { tr } from '../i18n'
import { useDiscardGuard } from '../lib/discardGuard'

const kinds: { value: VehicleKind; label: string }[] = [
  { value: 'car', label: tr('Car') }, { value: 'van', label: tr('Van') }, { value: 'motorbike', label: tr('Motorbike') }, { value: 'other', label: tr('Other') },
]
const fuels = ['Petrol', 'Diesel', 'Hybrid', 'Electric', 'Other']

type Form = Record<'nickname' | 'reg' | 'make' | 'model' | 'year' | 'fuel' | 'engineCode' | 'firstRegistered' | 'mileage' | 'notes', string>
const blank: Form = { nickname: '', reg: '', make: '', model: '', year: '', fuel: '', engineCode: '', firstRegistered: '', mileage: '', notes: '' }

export function VehicleEditPage() {
  const guard = useDiscardGuard() // Mark (Anya S2)
  const { id } = useParams()
  const navigate = useNavigate()
  const existing = useLiveQuery(() => (id ? db.vehicles.get(id) : undefined), [id])
  const [kind, setKind] = useState<VehicleKind>('car')
  const [unit, setUnit] = useState<DistanceUnit>('mi')
  const [f, setF] = useState<Form>(blank)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [specs, setSpecs] = useState<Partial<Record<QuickLookKey, Fact>>>({})
  const [photo, setPhoto] = useState<Blob | null>(null)   // newly picked, not yet saved
  const [removePhoto, setRemovePhoto] = useState(false)
  const [laid, setLaid] = useState(false)
  const [sorn, setSorn] = useState(false)
  // Review #2: adding asks only the basics; everything else is in Edit.
  const full = !!id
  const savedUrl = usePhotoUrl(removePhoto ? undefined : existing?.photoId)
  const [pickedUrl, setPickedUrl] = useState<string>()
  const [lowerCheck, setLowerCheck] = useState(false)
  const jobCount = useLiveQuery(() => (id ? db.jobs.where('vehicleId').equals(id).count() : 0), [id])
  // Release a picked-but-unsaved photo when leaving the page.
  const picked = useRef<string | undefined>(undefined)
  picked.current = pickedUrl
  useEffect(() => () => { if (picked.current) URL.revokeObjectURL(picked.current) }, [])
  const setSpec = (k: QuickLookKey, patch: Partial<Fact>) =>
    setSpecs({ ...specs, [k]: { value: '', confirmed: false, ...specs[k], ...patch } })
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  useEffect(() => {
    if (!existing) return
    setKind(existing.kind); setUnit(existing.unit); setSpecs(existing.specs ?? {})
    setLaid(!!existing.laidUp); setSorn(!!existing.laidUp?.sorn)
    setF({
      nickname: existing.nickname, reg: existing.reg ?? '', make: existing.make ?? '', model: existing.model ?? '',
      year: existing.year?.toString() ?? '', fuel: existing.fuel ?? '', engineCode: existing.engineCode ?? '',
      firstRegistered: existing.firstRegistered ?? '', mileage: existing.mileage?.toString() ?? '', notes: existing.notes ?? '',
    })
  }, [existing])

  if (id && existing === undefined) return <TopBar title={tr('Vehicle')} back="/" />

  async function save(e: FormEvent | null, force = false) {
    e?.preventDefault()
    if (!force && existing?.mileage != null && f.mileage && Number(f.mileage) < existing.mileage) { setLowerCheck(true); return }
    const opt = (s: string) => s.trim() || undefined
    const vid = id ?? newId()
    const mileage = f.mileage ? Number(f.mileage) : undefined
    const mileageChanged = mileage != null && mileage !== existing?.mileage
    let photoId = removePhoto ? undefined : existing?.photoId
    if ((photo || removePhoto) && existing?.photoId) await db.photos.delete(existing.photoId)
    if (photo) { photoId = newId(); await db.photos.add({ id: photoId, blob: photo, createdAt: now() }) }
    const cleanSpecs = Object.fromEntries(Object.entries(specs).filter(([, f]) => f?.value.trim()))
    const v: Vehicle = {
      photoId, specs: cleanSpecs,
      id: vid, kind, unit, nickname: f.nickname.trim(),
      reg: opt(f.reg.toUpperCase()), make: opt(f.make), model: opt(f.model), year: f.year ? Number(f.year) : undefined,
      fuel: opt(f.fuel), engineCode: opt(f.engineCode), firstRegistered: opt(f.firstRegistered),
      mileage, mileageAt: mileageChanged ? now() : existing?.mileageAt, notes: opt(f.notes),
      laidUp: laid ? { since: existing?.laidUp?.since ?? today(), sorn: sorn || undefined } : undefined,
      archived: existing?.archived ?? false, createdAt: existing?.createdAt ?? now(), updatedAt: now(),
    }
    await db.vehicles.put(v)
    if (!!existing?.laidUp !== laid || !!existing?.laidUp?.sorn !== sorn) void syncNotifications()
    if (mileageChanged) await db.mileage.add({ id: newId(), vehicleId: vid, at: now(), reading: mileage, unit })
    navigate(`/garage/${vid}`)
  }

  async function remove() {
    if (!id) return
    await db.mileage.where('vehicleId').equals(id).delete()
    if (existing?.photoId) await db.photos.delete(existing.photoId)
    // Keep its jobs, but move them to "Not for a vehicle".
    await db.jobs.where('vehicleId').equals(id).modify((j) => { j.vehicleId = undefined })
    await db.vehicles.delete(id)
    await removeRemindersFor(id)
    navigate('/')
  }

  return (
    <>
      <TopBar title={id ? tr("Edit vehicle") : tr("Add vehicle")} back={id ? `/garage/${id}` : '/'} />
      <form onInput={guard.touch} onChange={guard.touch} onSubmit={(e) => { guard.release(); void save(e) }} className="px-4 pt-2">
        {guard.dialog}
        <fieldset className="mb-5">
          <legend className="text-sm font-bold mb-1">{tr('Type')}</legend>
          <div className="flex flex-wrap gap-2">
            {kinds.map((k) => (
              <label key={k.value} className={`btn ${kind === k.value ? 'btn-secondary' : 'btn-outline'}`}>
                <input type="radio" name="kind" className="sr-only" checked={kind === k.value} onChange={() => setKind(k.value)} />
                {k.label}
              </label>
            ))}
          </div>
        </fieldset>

        {full && (
        <div className="mb-5">
          <span className="block text-sm font-bold mb-1">{tr('Photo')}</span>
          <div className="rounded-box overflow-hidden bg-base-200 h-44 flex items-center justify-center mb-2">
            {(pickedUrl ?? savedUrl) ? <img src={pickedUrl ?? savedUrl} alt={tr('Vehicle photo')} className="w-full h-full object-cover" /> : <span className="opacity-60">{tr('No photo')}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="btn btn-outline">
              <Icon name="camera" />{pickedUrl || savedUrl ? tr("Change photo") : tr("Add photo")}
              <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                const b = await shrinkImage(file)
                setPhoto(b); setRemovePhoto(false)
                if (pickedUrl) URL.revokeObjectURL(pickedUrl)
                setPickedUrl(URL.createObjectURL(b))
              }} />
            </label>
            {(pickedUrl || savedUrl) && <button type="button" className="btn btn-ghost" onClick={() => { setPhoto(null); setPickedUrl(undefined); setRemovePhoto(true) }}>{tr('Remove photo')}</button>}
          </div>
        </div>

        )}

        <Field label={tr('Name')} hint={tr('What you call it, e.g. The van.')}>
          <input className="input w-full" required value={f.nickname} onChange={set('nickname')} />
        </Field>
        <Field label={tr('Registration')} hint={tr('Optional.')}>
          <input className="input w-full font-mono uppercase" value={f.reg} onChange={set('reg')} autoCapitalize="characters" />
        </Field>
        {full && (<>
        <div className="grid grid-cols-2 gap-x-3">
          <Field label={tr('Make')}><input className="input w-full" value={f.make} onChange={set('make')} placeholder={tr('e.g. Mercedes')} /></Field>
          <Field label={tr('Model')}><input className="input w-full" value={f.model} onChange={set('model')} placeholder={tr('e.g. Vito 111 CDI')} /></Field>
          <Field label={tr('Year')}><input className="input w-full" type="number" inputMode="numeric" min="1900" max="2100" value={f.year} onChange={set('year')} /></Field>
          <Field label={tr('Fuel')}>
            <select className="select w-full" value={f.fuel} onChange={set('fuel')}>
              <option value="">{tr('Not set')}</option>
              {fuels.map((x) => <option key={x}>{x}</option>)}
            </select>
          </Field>
        </div>
        <Field label={tr('Engine code')} hint={tr('From the logbook or engine. It decides the right oil and parts. Optional.')}>
          <input className="input w-full font-mono" value={f.engineCode} onChange={set('engineCode')} />
        </Field>
        <Field label={tr('First registered')} hint={tr('Used for the first MOT date. Optional.')}>
          <input className="input w-full" type="date" value={f.firstRegistered} onChange={set('firstRegistered')} />
        </Field>
        </>)}

        <div className="grid grid-cols-[1fr_auto] gap-3 items-end">
          <Field label={tr('Current mileage')}>
            <input className="input w-full" type="number" inputMode="numeric" min="0" value={f.mileage} onChange={set('mileage')} />
          </Field>
          {/* Mark: an existing vehicle changes unit from ⋯ › Change to km, which also converts its reminders. */}
          {id ? <p className="mb-5 min-h-11 flex items-center text-muted">{unit === 'mi' ? tr('Miles') : tr('Km')}</p> : <>
          <fieldset className="mb-5">
            <legend className="sr-only">{tr('Unit')}</legend>
            {/* AN15: Segmented look (track, 4 px gap), never daisyUI join. */}
            <div className="flex gap-1 p-1 rounded-2xl bg-base-200">
              {(['mi', 'km'] as const).map((u) => (
                <label key={u} className={`flex items-center justify-center min-h-11 px-4 rounded-xl font-bold cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${unit === u ? 'bg-base-300 text-base-content' : 'text-muted'}`}>
                  <input type="radio" name="unit" className="sr-only" checked={unit === u} onChange={() => setUnit(u)} />
                  {u === 'mi' ? tr("Miles") : tr("Km")}
                </label>
              ))}
            </div>
          </fieldset>
          </>}
        </div>

        {full && (<>
        <details className="collapse collapse-arrow bg-base-200 mb-5" open={!id}>
          <summary className="collapse-title font-bold">{tr('Quick look figures')}</summary>
          <div className="collapse-content">
            <p className="text-sm mb-4">{tr('Only add figures you have checked. Leave a box empty rather than guess. Tick "Confirmed" when it comes from the maker\'s manual or the sticker on the vehicle; otherwise it shows "Not confirmed".')}</p>
            {quickLookKeys.map(([k, label, ph]) => (
              <fieldset key={k} className="mb-4 pb-3 border-b border-base-300">
                <legend className="font-bold mb-1">{label}</legend>
                <input className="input w-full mb-2" aria-label={label} placeholder={ph} value={specs[k]?.value ?? ''} onChange={(e) => setSpec(k, { value: e.target.value })} />
                <input className="input w-full mb-2" aria-label={`${label} source`} placeholder={tr('Source: link or where you read it')} value={specs[k]?.source ?? ''} onChange={(e) => setSpec(k, { source: e.target.value })} />
                <label className="flex items-center gap-3 min-h-12">
                  <input type="checkbox" className="checkbox checkbox-primary" checked={specs[k]?.confirmed ?? false} onChange={(e) => setSpec(k, { confirmed: e.target.checked })} />
                  {tr('Confirmed')}
                </label>
              </fieldset>
            ))}
          </div>
        </details>

        <Field label={tr('Notes')} hint={tr('Optional.')}>
          <textarea className="textarea w-full" rows={3} value={f.notes} onChange={set('notes')} />
        </Field>

        <section aria-labelledby="laidup" className="card bg-base-200 p-4 mb-5">
          <h2 id="laidup" className="font-bold flex items-center gap-2"><Icon name="pause" />{tr('Off the road')}</h2>
          <label className="flex items-center gap-3 min-h-12">
            <input type="checkbox" className="checkbox" checked={laid} onChange={(e) => { setLaid(e.target.checked); if (!e.target.checked) setSorn(false) }} />
            {tr('Laid up (stored, not being used)')}
          </label>
          {laid && (
            <label className="flex items-center gap-3 min-h-12">
              <input type="checkbox" className="checkbox" checked={sorn} onChange={(e) => setSorn(e.target.checked)} />
              {tr('Declared SORN')}
            </label>
          )}
          <p className="text-sm text-muted">{!laid ? tr("Reminders run as normal.") : sorn ? tr("All reminders pause.") : tr("Service reminders pause. MOT, tax and insurance still remind you.")}</p>
        </section>
        </>)}

        {!full && <p className="text-sm text-muted mb-4">{tr('You can add a photo, make, model, MOT date and quick look figures afterwards from Edit.')}</p>}
        <div className="flex flex-wrap gap-2 mb-6">
          <button type="submit" className="btn btn-primary">{full ? tr("Save") : tr("Add vehicle")}</button>
          {id && <button type="button" className="btn btn-ghost text-error" onClick={() => setConfirmDelete(true)}>{tr('Delete')}</button>}
        </div>
      </form>
      <ConfirmDialog open={confirmDelete} title={tr('Delete this vehicle?')} text={tr('“{name}” and its mileage history will be removed.', { name: f.nickname }) + (jobCount ? tr(' Its {n} job stays on the Jobs page under “Not for a vehicle”.', { n: jobCount }) : '') + tr(" This can't be undone.")}
        confirm="Delete" onConfirm={() => { guard.release(); void remove() }} onCancel={() => setConfirmDelete(false)} />
      <ConfirmDialog open={lowerCheck} title={tr('Lower than last time?')} text={tr('The new mileage is lower than the last reading ({x}). Save it anyway?', { x: existing?.mileage?.toLocaleString(locale()) ?? '' })}
        confirm="Save anyway" onConfirm={() => { guard.release(); void save(null, true) }} onCancel={() => setLowerCheck(false)} />
    </>
  )
}
