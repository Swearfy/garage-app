import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, today, type DistanceUnit, type PhotoPos, type Vehicle, type VehicleKind } from '../db'
import { aheadChips, DatePickerSheet } from '../components/DatePicker'
import { useLeaveGuard } from '../components/Discard'
import { GrowBox } from '../components/GrowBox'
import { Icon } from '../components/Icon'
import { ToggleButton } from '../components/MenuButton'
import { FormButton, FormField, PageHead, PickField, SaveBar } from '../components/note'
import { PhotoCrop } from '../components/PhotoCrop'
import { PlacedPhoto } from '../components/PlacedPhoto'
import { shrinkImageSized } from '../lib/image'
import { similarName } from '../lib/dupes'
import { blankReminder } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { kindIcon, laidUpAs, roadOptionsFor, splitMake, type Road } from '../lib/vehicles'
import { cardInfo } from '../lib/vehicleLines'
import { milesOf, milesShown, typedMiles } from '../lib/typedMiles'
import { fmtDate, lang, tr } from '../i18n'

const kinds = (['car', 'van', 'motorbike', 'other'] as const).map((value) => ({ value, icon: kindIcon[value], label: { car: tr('Car'), van: tr('Van'), motorbike: tr('Motorbike'), other: tr('Other') }[value] }))

/** Add a vehicle (V9). Only the name is needed. */
export function AddVehiclePage() {
  const nav = useNavigate()
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).toArray(), [])
  const [kind, setKind] = useState<VehicleKind>('car')
  const [name, setName] = useState(''), [reg, setReg] = useState(''), [miles, setMiles] = useState(''), [make, setMake] = useState('')
  const [road, setRoad] = useState<Road>('road'), [note, setNote] = useState('')
  const [mot, setMot] = useState<string>(), [tax, setTax] = useState<string>()
  const [picking, setPicking] = useState<'mot' | 'tax' | null>(null)
  type Shot = { blob: Blob; width: number; height: number }
  const [picked, setPicked] = useState<Shot | null>(null)
  const [pic, setPic] = useState<(Shot & { url: string; pos: PhotoPos }) | null>(null)
  useEffect(() => () => { if (pic) URL.revokeObjectURL(pic.url) }, [pic])
  // Starts on the unit most of your vehicles have, miles when it is even.
  const [chosen, setChosen] = useState<DistanceUnit>()
  const km = (vehicles ?? []).filter((v) => v.unit === 'km').length
  const unit = chosen ?? (vehicles?.length ? (km > vehicles.length - km ? 'km' : 'mi') : lang === 'ro' ? 'km' : 'mi')
  const guard = useLeaveGuard()
  const twin = name.trim() ? vehicles?.find((v) => similarName(v.nickname, name)) : undefined

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    guard.release()
    const id = newId(), t = now(), reading = milesOf(miles), photoId = pic ? newId() : undefined
    await db.transaction('rw', db.vehicles, db.mileage, db.photos, db.reminders, async () => {
      if (pic) await db.photos.add({ id: photoId!, blob: pic.blob, width: pic.width, height: pic.height, createdAt: t })
      await db.vehicles.add({ id, kind, nickname: name.trim(), reg: reg.trim().toUpperCase() || undefined, ...splitMake(make), unit, mileage: reading, mileageAt: reading != null ? today() : undefined, photoId, photoPos: pic?.pos, laidUp: laidUpAs(road, today()), notes: note.trim() || undefined, archived: false, createdAt: t, updatedAt: t })
      if (reading != null) await db.mileage.add({ id: newId(), vehicleId: id, at: t, reading, unit })
      if (mot) await db.reminders.add({ ...blankReminder('mot', id), dueDate: mot })
      if (tax) await db.reminders.add({ ...blankReminder('tax', id), dueDate: tax })
    })
    void syncNotifications()
    nav(`/garage/${id}`, { replace: true })
  }
  const draft: Vehicle = { id: 'new', kind, nickname: name.trim() || tr('Name'), reg: reg.trim().toUpperCase() || undefined, unit, mileage: milesOf(miles), laidUp: laidUpAs(road, today()), archived: false, createdAt: now(), updatedAt: now() }
  const dateBox = (label: string, value: string | undefined, which: 'mot' | 'tax') => (
    <FormButton label={label} muted={!value} onClick={() => setPicking(which)}>{value ? fmtDate(value, { day: 'numeric', month: 'short', year: 'numeric' }) : tr('Pick a date')}</FormButton>
  )
  return (
    <>
      <PageHead back="/" title={tr('Add a vehicle')} sub={tr('Only the name is needed')} />
      <form id="add-vehicle" onChange={guard.touch} onSubmit={(e) => void save(e)} className="px-4 flex flex-col gap-3">
        <div className="grid grid-cols-[minmax(0,1fr)_fit-content(55%)] gap-2.5 [&>div]:min-w-32">
          <FormField label={tr('Name')}><GrowBox className="box" placeholder={tr('What you call it')} value={name} onChange={(e) => setName(e.target.value)} /></FormField>
          <PickField<VehicleKind> label={tr('Type')} value={kind} onPick={(k) => { guard.touch(); setKind(k) }} options={kinds} />
        </div>
        {twin && <p role="status" className="text-[15px] text-muted">{tr('You already have {x}.', { x: twin.nickname })} <Link to={`/garage/${twin.id}`} className="link-btn">{tr('Open that one')}</Link></p>}
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-3">
          <FormField label={tr('Registration')}><input className="box uppercase placeholder:normal-case" autoCapitalize="characters" autoComplete="off" placeholder="AB12 CDE" value={reg} onChange={(e) => setReg(e.target.value)} /></FormField>
          <div className="min-w-0"><label htmlFor="add-miles" className="block text-sm text-muted mb-1">{tr('Mileage')}</label>
            <div className="box-with"><input id="add-miles" className="tabular" inputMode="numeric" placeholder="0" value={milesShown(miles)} onChange={(e) => setMiles(typedMiles(e.target.value))} />
              <ToggleButton inside label={tr('Miles or km')} value={unit} onChange={(u) => { guard.touch(); setChosen(u) }} options={[{ value: 'mi', label: tr('miles') }, { value: 'km', label: 'km' }]} /></div></div>
          {dateBox(tr('MOT due'), mot, 'mot')}
          {dateBox(tr('Tax due'), tax, 'tax')}
        </div>
        <FormField label={tr('Make and model')}><GrowBox className="box" placeholder="Volkswagen Polo" value={make} onChange={(e) => setMake(e.target.value)} /></FormField>
        <PickField<Road> label={tr('Status')} value={road} onPick={(x) => { guard.touch(); setRoad(x) }} options={roadOptionsFor(kind)} />
        <FormField label={tr('Note')}><textarea className="box resize-none" rows={2} placeholder={tr('Anything to remember')} value={note} onChange={(e) => setNote(e.target.value)} /></FormField>
        {pic && <div className="relative w-full aspect-[3/2] overflow-hidden rounded-[14px]"><PlacedPhoto url={pic.url} pos={pic.pos} /></div>}
        <label className="link-btn cursor-pointer self-start"><Icon name="camera" size={20} />{pic ? tr('Change picture') : tr('Add a picture')}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void shrinkImageSized(file, 2000).then(setPicked) }} /></label>
      </form>
      <SaveBar form="add-vehicle" back="/" disabled={!name.trim()} />
      <DatePickerSheet open={!!picking} title={picking === 'tax' ? tr('Tax due') : tr('MOT due')} value={picking === 'tax' ? tax : mot} quick={aheadChips()} onPick={(d) => (guard.touch(), picking === 'tax' ? setTax(d) : setMot(d))} onClose={() => setPicking(null)} />
      {picked && <PhotoCrop photo={picked.blob} v={draft} info={cardInfo(draft, [], [], [])}
        onDone={(pos) => { guard.touch(); setPic({ ...picked, pos, url: URL.createObjectURL(picked.blob) }); setPicked(null) }} onCancel={() => setPicked(null)} />}
    </>
  )
}
