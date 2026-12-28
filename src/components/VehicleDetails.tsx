import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, type DistanceUnit, type Fact as Figure, type PhotoPos, type QuickLookKey, type Vehicle } from '../db'
import { withEngineNumber } from '../lib/engineSwaps'
import { engineMiles, lastSwap } from '../lib/engines'
import { shrinkImageSized } from '../lib/image'
import { canonicalOwner } from '../lib/owners'
import { multiCurrency, vehicleCurrency } from '../lib/currency'
import { syncNotifications } from '../lib/remindersNotify'
import { splitMake } from '../lib/vehicles'
import { cardInfo } from '../lib/vehicleLines'
import { loadDue } from '../lib/reminders'
import { openFlags } from '../lib/flags'
import { GrowBox } from './GrowBox'
import { EditBar, type EditMode } from './EditBar'
import { EngineChangedSheet, EnginesSheet } from './EngineSheets'
import { Fact, FactBox, FactCard, FactRow, Tile, TileBoxes, Tiles } from './Facts'
import { Icon } from './Icon'
import { showToast } from './inplace'
import { MenuButton, ToggleButton } from './MenuButton'
import { PhotoCrop } from './PhotoCrop'
import { PlacedPhoto } from './PlacedPhoto'
import { DeleteVehicle } from './VehicleForms'
import { UnitChangeSheet } from './UnitChangeSheet'
import { CURRENCIES, currency as settingsCurrency, lang, num, shortDayFmt, tr, type Currency } from '../i18n'

const H = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="flex items-center gap-3 min-h-11"><h2 className="flex-1 min-w-0 text-[19px] leading-tight">{children}</h2>{action}</div>
/** One line without an answer yet, such as one the app doesn't need: not shown. */
const Shown = ({ label, value, wide }: { label: string; value?: ReactNode; wide?: boolean }) => (value ? <Fact label={label} value={value} wide={wide} /> : null)

const psi = (s?: string) => s?.match(/^([\d.,]+)\s*([a-z]+)$/i)

/** Details (V6-B): the quick figures as tiles, the rest in one card. Edit puts boxes in the same places (V8-Edit). */
export function VehicleDetails({ v, edit }: { v: Vehicle; edit: EditMode }) {
  const [q, setQ] = useSearchParams()
  const [open, setOpen] = useState<'engines' | 'changed' | null>(null)
  // A record of a swap opens here from History and Spending.
  const swap = v.engines?.find((s) => s.id === q.get('engine'))
  // The sheet's own history entry goes first; only then is the record taken out of the address, or Back would open it again.
  const [shut, setShut] = useState(false)
  useEffect(() => { if (!q.has('engine')) setShut(false) }, [q])
  const closeSwap = () => { setOpen(null); if (!q.has('engine')) return; setShut(true); setTimeout(() => setQ((p) => { p.delete('engine'); return p }, { replace: true }), 200) }
  return <>
    {edit.on ? <Editing key={v.id} v={v} edit={edit} /> : <Reading v={v} onEdit={edit.start} onEngines={() => setOpen('engines')} />}
    <EnginesSheet v={v} open={open === 'engines'} onClose={() => setOpen(null)} onChange={() => { setOpen(null); setTimeout(() => setOpen('changed'), 150) }} />
    <EngineChangedSheet v={v} swap={swap} open={open === 'changed' || (!!swap && !shut)} onClose={closeSwap} />
  </>
}

function Reading({ v, onEdit, onEngines }: { v: Vehicle; onEdit: () => void; onEngines: () => void }) {
  const s = v.specs ?? {}, bike = v.kind === 'motorbike', swap = lastSwap(v)
  const doubt = (...f: (Figure | undefined)[]) => f.some((x) => x && !x.confirmed)
  const front = psi(s.tyreFront?.value), rear = psi(s.tyreRear?.value), both = front ?? rear, same = both && [front, rear].every((x, i) => (x ? x[2].toLowerCase() === both[2].toLowerCase() : ![s.tyreFront, s.tyreRear][i]?.value))
  const either = s.tyreFront?.value || s.tyreRear?.value
  const oil = [s.oilGrade?.value, s.oilSpec?.value].filter(Boolean).join(', ')
  const last = bike ? 'chainSlack' as const : 'wheelTorque' as const
  const km = v.unit === 'km'
  /** The small line: what is missing or what it is, and a doubt in amber under it. */
  const sub = (text: ReactNode, unsure: boolean) => <>{text}{unsure && <span className="block text-warning">{tr('Unverified')}</span>}</>
  const lookUp = { value: tr('Look up'), tone: 'warn' as const }
  return <>
    <div className="-mt-2.5"><H action={<button type="button" className="add-btn" onClick={onEdit}><Icon name="edit" size={18} />{tr('Edit')}</button>}>{tr('Quick figures')}</H></div>
    <Tiles>
      <Tile icon="drop" label={tr('Oil')} {...(s.oilCapacity?.value ? { value: s.oilCapacity.value, sub: sub(oil || tr('type not filled in'), doubt(s.oilCapacity, s.oilGrade, s.oilSpec)) }
        : oil ? { value: oil, sub: sub(tr('amount not filled in'), doubt(s.oilGrade, s.oilSpec)) } : lookUp)} />
      <Tile icon="wheel" label={tr('Tyres')} {...(either ? { value: same ? `${front?.[1] ?? '–'} / ${rear?.[1] ?? '–'}` : [s.tyreFront?.value ?? '–', s.tyreRear?.value ?? '–'].join(' / '), sub: sub(same ? tr('front / rear, {u}', { u: both[2] }) : tr('front / rear'), doubt(s.tyreFront, s.tyreRear)) } : lookUp)} />
      <Tile icon={bike ? 'chainLink' : 'build'} label={bike ? tr('Chain slack') : tr('Wheel bolts')} {...(s[last]?.value ? { value: s[last].value, sub: doubt(s[last]) ? tr('Unverified') : bike ? tr('up and down') : tr('torque'), subTone: doubt(s[last]) ? 'warn' as const : undefined } : lookUp)} />
      <Tile icon="wheel" label={tr('Tyre size')} {...(s.tyreSize?.value ? { value: s.tyreSize.value, sub: doubt(s.tyreSize) ? tr('Unverified') : undefined, subTone: 'warn' as const } : lookUp)} />
      {swap && <>
        <Tile icon="speed" label={tr('Display')} value={v.mileage != null ? num(v.mileage) : '0'} sub={km ? tr('km, for the MOT') : tr('miles, for the MOT')} />
        <Tile icon="settings" label={tr('This engine')} value={num(engineMiles(v) ?? swap.engineHad)} sub={tr(km ? 'km, since {date}' : 'miles, since {date}', { date: shortDayFmt(swap.day) })} />
      </>}
    </Tiles>
    <Link to={`/garage/${v.id}/specs`} className="more-btn mt-2">{tr('All specifications')}<Icon name="chevron" size={20} /></Link>
    <div className="mt-4"><H>{tr('About')}</H></div>
    <FactCard>
      {(v.make || v.model || v.year || v.fuel) && <FactRow><Shown wide label={tr('Make and model')} value={[v.make, v.model].filter(Boolean).join(' ')} /><Shown label={tr('Year')} value={v.year} /><Shown label={tr('Fuel')} value={v.fuel} /></FactRow>}
      {v.engineCode && <FactRow><Fact label={tr('Engine code')} value={v.engineCode} /></FactRow>}
      {v.frameNumber && <FactRow><Fact label={tr('Frame number')} value={v.frameNumber} /></FactRow>}
      {/* Always here: the way to Engines is beside it. */}
      <FactRow><Fact wide label={tr('Engine number')} value={v.engineNumber || <span className="font-normal text-muted">{tr('Not filled in')}</span>} /><button type="button" className="link-btn shrink-0 -my-2.5" onClick={onEngines}>{tr('Engines')}</button></FactRow>
    </FactCard>
  </>
}

type Boxes = Partial<Record<QuickLookKey, string>>
/** The unit is added when only a number was typed, and left out of the box when it is the usual one. */
const usual: Partial<Record<QuickLookKey, string>> = { oilCapacity: 'L', tyreFront: 'psi', tyreRear: 'psi', wheelTorque: 'Nm', chainSlack: 'mm' }
const bare = (k: QuickLookKey, s = '') => { const m = psi(s); return m && (k === 'tyreFront' || k === 'tyreRear') && m[2].toLowerCase() === 'psi' ? m[1] : s }
const full = (k: QuickLookKey, s: string) => { const t = lang === 'en' ? s.trim().replace(/^(\d+),(\d{1,2})(?!\d)/, '$1.$2') : s.trim(); return /^[\d.,]+(\s*[-–]\s*[\d.,]+)?$/.test(t) && usual[k] ? `${t} ${usual[k]}` : t }
type Pic = { blob: Blob; width: number; height: number; pos?: PhotoPos }

function Editing({ v, edit }: { v: Vehicle; edit: EditMode }) {
  const bike = v.kind === 'motorbike', last = bike ? 'chainSlack' as const : 'wheelTorque' as const
  const keys: QuickLookKey[] = ['oilCapacity', 'oilGrade', 'tyreFront', 'tyreRear', last, 'tyreSize']
  const [figures, setFigures] = useState<Boxes>(() => Object.fromEntries(keys.map((k) => [k, bare(k, v.specs?.[k]?.value)])))
  const [f, setF] = useState({ nickname: v.nickname, reg: v.reg ?? '', make: [v.make, v.model].filter(Boolean).join(' '), year: v.year ? String(v.year) : '', fuel: v.fuel ?? '', owner: v.owner ?? '', engineCode: v.engineCode ?? '', frameNumber: v.frameNumber ?? '', engineNumber: v.engineNumber ?? '' })
  const [unit, setUnit] = useState<DistanceUnit>(v.unit), [cur, setCur] = useState<Currency>(vehicleCurrency(v))
  const [asking, setAsking] = useState(false)
  // The picture: what is saved, moved, replaced or taken off. It goes in with Save.
  const saved = useLiveQuery(async () => (v.photoId ? (await db.photos.get(v.photoId)) ?? null : null), [v.photoId])
  const [pic, setPic] = useState<Pic | null | undefined>(undefined), [crop, setCrop] = useState<Pic | null>(null)
  const now_: Pic | null = pic !== undefined ? pic : saved ? { blob: saved.blob, width: saved.width ?? 0, height: saved.height ?? 0, pos: v.photoPos } : null
  const info = useLiveQuery(async () => cardInfo(v, await loadDue(v.id), await openFlags(v.id), await db.jobs.where('vehicleId').equals(v.id).toArray()), [v])
  const [url, setUrl] = useState('')
  useEffect(() => { if (!now_?.blob) { setUrl(''); return } const u = URL.createObjectURL(now_.blob); setUrl(u); return () => URL.revokeObjectURL(u) }, [now_?.blob])

  const box = (k: QuickLookKey, label: string, eg: string, mode?: 'decimal') => <GrowBox aria-label={label} className="box-in" inputMode={mode} placeholder={eg} value={figures[k] ?? ''} onChange={(e) => setFigures({ ...figures, [k]: e.target.value })} />
  const field = (k: keyof typeof f, more: Partial<React.ComponentProps<typeof GrowBox>> = {}) => <GrowBox className="box-in" autoComplete="off" value={f[k]} {...more} onChange={(e) => setF({ ...f, [k]: k === 'year' ? e.target.value.replace(/\D/g, '').slice(0, 4) : e.target.value })} />
  const year = Number(f.year), badYear = !!f.year && !(year > 1885 && year < 2100)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!f.nickname.trim() || badYear) return
    const specs = { ...(v.specs ?? {}) }
    for (const k of keys) {
      const x = full(k, figures[k] ?? '')
      if ((figures[k] ?? '') === bare(k, v.specs?.[k]?.value)) continue
      // Typed in by you: no longer from the old source, and not in doubt.
      if (x) specs[k] = { value: x, confirmed: true }; else delete specs[k]
    }
    const clean = (s: string) => s.trim() || undefined
    const old = v.photoId ? await db.photos.get(v.photoId) : undefined, fresh = pic && pic.blob !== old?.blob ? newId() : undefined
    const joined = [v.make, v.model].filter(Boolean).join(' ')
    const patch: Partial<Vehicle> = {
      nickname: f.nickname.trim(), reg: clean(f.reg)?.toUpperCase(), ...(f.make.trim() !== joined ? { make: undefined, model: undefined, ...splitMake(f.make) } : {}), year: f.year ? year : undefined, fuel: clean(f.fuel),
      owner: await canonicalOwner(f.owner.trim()), engineCode: clean(f.engineCode), frameNumber: clean(f.frameNumber), ...withEngineNumber(v, clean(f.engineNumber)), specs,
      ...(multiCurrency() ? { currency: cur === settingsCurrency ? undefined : cur } : {}),
      ...(pic === null ? { photoId: undefined, photoPos: undefined } : pic ? { photoId: fresh ?? v.photoId, photoPos: pic.pos } : {}),
    }
    await db.transaction('rw', db.vehicles, db.photos, async () => {
      if (fresh) await db.photos.add({ id: fresh, blob: pic!.blob, width: pic!.width, height: pic!.height, createdAt: now() })
      if (old && (fresh || pic === null)) await db.photos.delete(old.id)
      await db.vehicles.update(v.id, { ...patch, updatedAt: now() })
    })
    void syncNotifications()
    showToast(tr('Saved'), async () => {
      await db.vehicles.put(v); if (fresh) await db.photos.delete(fresh); if (old) await db.photos.put(old)
      void syncNotifications()
    })
    // Miles or km last: it asks how, and converts what was just saved.
    if (unit !== v.unit) setAsking(true); else edit.done()
  }
  const pick = (file?: File) => { if (file) void shrinkImageSized(file, 2000).then(setCrop) }
  return (
    <>
      <form id="vehicle-details" onChange={edit.touch} onSubmit={(e) => void save(e)}>
        <div className="-mt-2.5"><H>{tr('Quick figures')}</H></div>
        <Tiles>
          <TileBoxes stack icon="drop" label={tr('Oil')}>{box('oilCapacity', tr('Oil amount'), '4 L')}{box('oilGrade', tr('Oil type'), '5W-30')}</TileBoxes>
          <TileBoxes stack icon="wheel" label={tr('Tyres, front / rear')}>{box('tyreFront', tr('Front tyres'), 'psi', 'decimal')}{box('tyreRear', tr('Rear tyres'), 'psi', 'decimal')}</TileBoxes>
          <TileBoxes icon={bike ? 'chainLink' : 'build'} label={bike ? tr('Chain slack') : tr('Wheel bolts')}>{box(last, bike ? tr('Chain slack') : tr('Wheel bolts'), bike ? 'mm' : tr('Torque, Nm'))}</TileBoxes>
          <TileBoxes icon="wheel" label={tr('Tyre size')}>{box('tyreSize', tr('Tyre size'), '185/65 R15')}</TileBoxes>
        </Tiles>
        <div className="mt-4"><H>{tr('About')}</H></div>
        <FactCard>
          <div className="flex items-center gap-4 pt-3 pb-1">
            {now_ && url && <span className="relative shrink-0 w-24 h-16 rounded-lg overflow-hidden"><PlacedPhoto url={url} pos={now_.pos} /></span>}
            <div className="flex-1 min-w-0">
            <label className="link-btn cursor-pointer"><Icon name="camera" size={19} />{now_ ? tr('Change photo') : tr('Add a photo')}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} /></label>
            {now_ && <div className="flex gap-5"><button type="button" className="link-btn min-w-11" onClick={() => setCrop(now_)}>{tr('Crop')}</button>
              <button type="button" className="link-btn !text-muted" onClick={() => { edit.touch(); setPic(null) }}>{tr('Remove')}</button></div>}
            </div>
          </div>
          <FactRow><FactBox label={tr('Name')}><GrowBox className="box-in" required autoComplete="off" value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} /></FactBox></FactRow>
          <FactRow pair><FactBox label={tr('Registration')}>{field('reg', { autoCapitalize: 'characters', placeholder: 'AB12 CDE' })}</FactBox><FactBox label={tr('Owner')}>{field('owner', { placeholder: tr('Me') })}</FactBox></FactRow>
          <FactRow><FactBox label={tr('Make and model')}><GrowBox className="box-in" autoComplete="off" placeholder="Volkswagen Polo" value={f.make} onChange={(e) => setF({ ...f, make: e.target.value })} /></FactBox></FactRow>
          <FactRow pair><FactBox label={tr('Year')}><span className="block min-w-0">{field('year', { inputMode: 'numeric', 'aria-invalid': badYear })}{badYear && <span role="status" className="block text-sm text-warning mt-1">{tr('Check the year')}</span>}</span></FactBox><FactBox label={tr('Fuel')}>{field('fuel')}</FactBox>
            <div className="fact below"><span className="fact-label mb-1">{tr('Distance in')}</span><ToggleButton label={tr('Distance in')} className="min-[360px]:w-full" value={unit} onChange={(u) => { edit.touch(); setUnit(u) }} options={[{ value: 'mi', label: tr('miles') }, { value: 'km', label: 'km' }]} /></div>
          </FactRow>
          {multiCurrency() && <FactRow><FactBox as="div" label={tr('Money')}><MenuButton label={tr('Money')} value={cur} options={CURRENCIES} onPick={(c) => { edit.touch(); setCur(c) }} /></FactBox></FactRow>}
          {v.engineCode && <FactRow><FactBox label={tr('Engine code')}>{field('engineCode')}</FactBox></FactRow>}
          <FactRow><FactBox label={tr('Frame number')}>{field('frameNumber', { autoCapitalize: 'characters' })}</FactBox></FactRow>
          <FactRow><FactBox label={tr('Engine number')}>{field('engineNumber', { autoCapitalize: 'characters' })}</FactBox></FactRow>
        </FactCard>
        <div className="mt-3"><DeleteVehicle v={v} onDeleted={edit.done} /></div>
      </form>
      {crop && <PhotoCrop photo={crop.blob} start={crop.pos} v={{ ...v, nickname: f.nickname.trim() || v.nickname, reg: f.reg.trim().toUpperCase() || undefined }} info={info ?? cardInfo(v, [], [], [])} onCancel={() => setCrop(null)} onDone={(pos) => { edit.touch(); setPic({ ...crop, pos }); setCrop(null) }} />}
      <EditBar edit={edit} form="vehicle-details" disabled={!f.nickname.trim() || badYear} />
      <UnitChangeSheet v={{ ...v }} open={asking} onClose={() => { setAsking(false); edit.done() }} />
    </>
  )
}

