import { Icon } from '../components/Icon'
import { OpenLink } from '../components/FormSheet'
import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, quickLookKeys, type MileageEntry, type Vehicle } from '../db'
import { syncNotifications } from '../lib/remindersNotify'
import { canonicalOwner } from '../lib/owners'
import { InlineText, MoreMenu, saveWithUndo } from '../components/inplace'
import { loadDue, removeRemindersFor } from '../lib/reminders'
import { IconTile } from '../components/IconTile'
import { reminderIcon } from '../components/ReminderIcon'
import { TopBar, ConfirmDialog, PropRow, Tabs, LinkRow, useRemembered } from '../components/ui'
import { loadSpending, monthlyBills, sum, thisMonth } from '../lib/spending'
import { VehicleBoard } from '../components/VehicleBoard'
import { VehicleNext } from '../components/VehicleNext'
import { JustDue } from '../components/JustDue'
import { distance } from '../lib/vehicles'
import { ReminderList } from '../components/ReminderList'
import { SpecSheet } from '../components/SpecSheet'
import { ServiceHistory } from '../components/ServiceHistory'
import { HistoryEditSheet } from '../components/HistoryEditSheet'
import { locale } from '../i18n'
import { tr } from '../i18n'
import { UnitChangeSheet } from '../components/UnitChangeSheet'
import { PhotoSheet, FigureSheet, RoadStatus, VehiclePhoto } from '../components/VehicleSheets'


export function VehiclePage() {
  const { id = '' } = useParams()
  const v = useLiveQuery(() => db.vehicles.get(id), [id])
  const history = useLiveQuery(() => db.mileage.where('vehicleId').equals(id).reverse().sortBy('at'), [id])
  const [reading, setReading] = useState('')
  const [saved, setSaved] = useState('')
  const [unitOpen, setUnitOpen] = useState(false) // Mark: miles ↔ km
  const [photoOpen, setPhotoOpen] = useState(false)
  const [fig, setFig] = useState<[string, string, string] | null>(null)
  const [lowerCheck, setLowerCheck] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const navigate = useNavigate()
  const [showAll, setShowAll] = useState(false)
  const [justSaved, setJustSaved] = useState<{ from?: number; at: string } | null>(null)
  const [editReading, setEditReading] = useState<MileageEntry | null>(null)
  const [tab, setTab] = useRemembered<'board' | 'reminders' | 'history' | 'specs'>('vehicleTab2', 'board')

  if (v === undefined) return <TopBar title={tr('Vehicle')} back="/" />
  if (v === null) return <TopBar title={tr('Vehicle not found')} back="/" />
  const unitWord = v.unit === 'mi' ? 'miles' : 'km'

  async function updateMileage(e: FormEvent | null, force = false) {
    e?.preventDefault()
    if (!v) return
    const n = Number(reading)
    if (!force && v.mileage != null && n < v.mileage) { setLowerCheck(true); return }
    setLowerCheck(false)
    setJustSaved({ from: v.mileage, at: now() })
    await db.mileage.add({ id: newId(), vehicleId: v.id, at: now(), reading: n, unit: v.unit })
    await db.vehicles.update(v.id, { mileage: n, mileageAt: now(), updatedAt: now() })
    setSaved(`Saved: ${distance(n, v.unit)}.`)
    setReading(''); setEditing(false)
  }

  const save = (patch: Partial<Vehicle>) => saveWithUndo(db.vehicles, v.id, patch)
  async function remove() {
    if (!v) return
    await db.mileage.where('vehicleId').equals(v.id).delete()
    if (v.photoId) await db.photos.delete(v.photoId)
    // Keep its jobs: they move to General.
    await db.jobs.where('vehicleId').equals(v.id).modify((j) => { j.vehicleId = undefined })
    await db.vehicles.delete(v.id)
    await removeRemindersFor(v.id)
    navigate('/', { replace: true })
  }


  return (
    <>
      {/* Anya 22:45: no Edit page link; change things where you see them. ⋯ holds the rest. */}
      <TopBar parent title={tr('Garage')} back="/" search={false} action={<span className="flex items-center gap-2">
        {/* User (preview comment 18 Dec 21:13): delete as an icon before ⋯. It still asks first. */}
        <button type="button" className="btn btn-ghost btn-icon" aria-label={tr('Delete this vehicle')} onClick={() => setConfirmDelete(true)}><Icon name="trash" /></button>
        <MoreMenu title={v.nickname} actions={[
          { label: v.unit === 'mi' ? tr('Change to km') : tr('Change to miles'), onClick: () => setUnitOpen(true) },
        ]} />
      </span>} />
      <UnitChangeSheet v={v} open={unitOpen} onClose={() => setUnitOpen(false)} />
      <PhotoSheet v={v} open={photoOpen} onClose={() => setPhotoOpen(false)} />
      <FigureSheet v={v} k={fig?.[0] ?? null} label={fig?.[1] ?? ''} placeholder={fig?.[2] ?? ''} onClose={() => setFig(null)} />
      {/* Mark (K's feedback: "cant add picture", hidden under ⋯): the photo, or a clear place to add one, on top. */}
      <VehiclePhoto v={v} onOpen={() => setPhotoOpen(true)} />
      <div className="px-4">
        <h1 className="text-[26px] leading-tight font-bold">
          <InlineText quiet label={tr('Vehicle name')} value={v.nickname} onSave={(x) => { if (x) return save({ nickname: x }) }} inputClass="text-[26px] font-bold" />
        </h1>
      </div>

      {/* Anya 22:20: header + one meta line with the mileage and an Update button (readings live in Upkeep). */}
      {/* AN7: header = name, then one line. The photo is on the Garage card; dropping the thumbnail gives the line the full width at 360 px. */}
      <div className="mx-4 mb-3">
        <span className="block min-w-0">
          {/* QA AN7/CH20: one line "reg · mileage · Update"; the model lives in Specs. A wrap carries the dot with the next item. */}
          <span className="flex flex-wrap items-center gap-x-2">
            <RoadStatus v={v} />
            {v.reg && <span className="whitespace-nowrap">{v.reg}</span>}
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
            {v.reg && <span aria-hidden="true">·</span>}
            {editing ? (
              <form className="inline-flex items-center gap-1" onSubmit={updateMileage}>
                <input autoFocus aria-label={`Mileage in ${unitWord}`} className="w-28 bg-transparent rounded-lg outline outline-1 outline-primary px-2 py-1 tabular" type="number" inputMode="numeric" min="0"
                  value={reading} placeholder={v.mileage != null ? String(v.mileage) : unitWord}
                  onChange={(e) => setReading(e.target.value)}
                  onBlur={() => { if (reading.trim()) void updateMileage(null); else setEditing(false) }}
                  onKeyDown={(e) => { if (e.key === 'Escape') { if (reading.trim()) void updateMileage(null); else setEditing(false) } }} />
                <span className="text-muted">{v.unit}</span>
              </form>
            ) : (
              <button type="button" className="tabular min-h-11 rounded-lg px-2 -mx-2 hover:bg-base-200" onClick={() => setEditing(true)} aria-label={`Mileage: ${v.mileage != null ? distance(v.mileage, v.unit) : 'none yet'}. Tap to update`}>
                {v.mileage != null ? <>{distance(v.mileage, v.unit)} <span aria-hidden="true">·</span> <span className="text-primary font-bold">{tr('Update')}</span></> : <span className="text-primary font-bold">{tr('Add mileage')}</span>}
              </button>
            )}
            </span>
          </span>
        </span>
      </div>
      {(saved || justSaved) && (
        <div className="mx-4 mb-3">
          <p role="status" className="text-sm mb-1">{saved}</p>
          {justSaved && <JustDue vehicleId={v.id} fromReading={justSaved.from} savedAt={justSaved.at} />}
        </div>
      )}

      <VehicleStats v={v} />
      <VehicleNext vehicleId={v.id} />

      <Tabs label={tr('Vehicle sections')} value={tab} onChange={setTab} options={[
        { value: 'board', label: tr('Board') }, { value: 'reminders', label: tr('Reminders') }, { value: 'history', label: tr('History') }, { value: 'specs', label: tr('Specs') },
      ]} />

      {tab === 'board' && <VehicleBoard vehicleId={v.id} />}

      {tab === 'specs' && (
        <>

          <section aria-labelledby="ql-h" className="bg-base-200 rounded-lg mx-4 mb-4 px-4 py-2">
            <h2 id="ql-h" className="section-label pt-2">{tr('Quick look')}</h2>
            {quickLookKeys.map(([k, label]) => {
              const f = v.specs?.[k]
              return (
                <button key={k} type="button" className="block w-full text-left rounded-lg hover:bg-base-300/40" onClick={() => setFig([k, label, ''])} aria-label={`${label}: ${f?.value ?? tr('Not added')}`}>
                  {f?.value ? <PropRow label={label} value={f.value} confirmed={f.confirmed} />
                    : <PropRow label={label} value={<span className="text-primary font-bold">{tr('Add')}</span>} />}
                </button>
              )
            })}
            <p className="text-sm text-muted py-2">{tr('"Not confirmed" means it isn\'t from the maker yet. Where each figure comes from is on the torque and fluids sheet. If a sticker on the vehicle says something different, the sticker wins.')}</p>
          </section>

          <SpecSheet vehicleId={v.id} />

          <section aria-labelledby="det-h" className="bg-base-200 rounded-lg mx-4 mb-4 px-4 py-2">
            <h2 id="det-h" className="section-label pt-2">{tr('Details')}</h2>
            {/* Anya 22:45: each detail edits in place; Undo in the toast is the way back. */}
            {([['reg', tr('Registration')], ['make', tr('Make')], ['model', tr('Model')], ['fuel', tr('Fuel')], ['engineCode', tr('Engine code')]] as const).map(([k, label]) => (
              <PropRow key={k} label={label} value={<InlineText label={label} placeholder={tr('Not added')} value={v[k]} onSave={(x) => save({ [k]: x || undefined })} />} />
            ))}
            <PropRow label={tr('Owner')} value={<InlineText label={tr('Owner')} placeholder={tr('Me')} value={v.owner} onSave={async (x) => { await save({ owner: await canonicalOwner(x) }); void syncNotifications() }} />} />
            <PropRow label={tr('Year')} value={<InlineText label={tr('Year')} placeholder={tr('Not added')} value={v.year ? String(v.year) : ''} onSave={(x) => { const n = Number(x); if (!x || (n > 1885 && n < 2100)) return save({ year: x ? n : undefined }) }} />} />
            {v.firstRegistered && <PropRow label={tr('First registered')} value={new Date(v.firstRegistered).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })} />}
            <div className="py-2"><span className="block text-muted mb-1">{tr('Notes')}</span>
              <InlineText multiline label={tr('Notes')} placeholder={tr('Add a note')} value={v.notes} onSave={(x) => save({ notes: x || undefined })} /></div>
          </section>

        </>
      )}

      {tab === 'reminders' && <ReminderList vehicleId={v.id} />}

      {tab === 'history' && (
        <>
          {history && history.length > 0 && (
            <section aria-labelledby="mi-h" className="bg-base-200 rounded-lg mx-4 mb-4 px-4 py-2">
              <h2 id="mi-h" className="section-label pt-2">{tr('Mileage readings')}</h2>
              <ul className="divide-y divide-neutral">
                {history.slice(0, showAll ? undefined : 3).map((h) => (
                  <li key={h.id} className="flex items-center gap-2 min-h-12">
                    <span className="flex-1">{new Date(h.at).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })}</span><span className="tabular">{distance(h.reading, h.unit)}</span>
                    <button type="button" className="btn btn-ghost btn-circle" aria-label={`${tr('Edit')}: ${distance(h.reading, h.unit)}`} onClick={() => setEditReading(h)}><Icon name="edit" /></button>
                  </li>
                ))}
              </ul>
              {history.length > 3 && !showAll && <button type="button" className="btn btn-text min-h-11 px-0" onClick={() => setShowAll(true)}>{tr('See all')}{' '}{history.length} readings</button>}
            </section>
          )}
          <HistoryEditSheet target={editReading ? { kind: 'reading', entry: editReading } : null} onClose={() => setEditReading(null)} />
          <ServiceHistory vehicleId={v.id} />
          <VehicleSpending vehicleId={v.id} />
        </>
      )}



      <ConfirmDialog open={lowerCheck} title={tr('Lower than last time?')}
        text={`${Number(reading).toLocaleString(locale())} is lower than the last reading (${v.mileage?.toLocaleString(locale())}). Save it anyway?`}
        confirm="Save anyway" onConfirm={() => updateMileage(null, true)} onCancel={() => { setLowerCheck(false); setEditing(false); setReading('') }} />
      {/* Anya 22:45 #3: the one delete that asks first, because its history goes too. */}
      <ConfirmDialog open={confirmDelete} title={tr('Delete this vehicle?')} text={`${v.nickname}, its mileage readings and reminders will be removed. Its jobs move to General. This can't be undone.`}
        confirm="Delete" onConfirm={remove} onCancel={() => setConfirmDelete(false)} />
    </>
  )
}

/** Final look (Anya 00:25): three stat tiles under the header: MOT, Oil in, This year. */
function VehicleStats({ v }: { v: Vehicle }) {
  const due = useLiveQuery(() => loadDue(v.id), [v.id])
  const year = useYearSpend(v.id)
  const mot = due?.find((x) => x.r.kind === 'mot')
  const oil = due?.find((x) => x.r.kind === 'service' && reminderIcon(x.r).icon === 'drop')
  const tiles = [
    { icon: 'motTick', tint: 'teal', label: tr('MOT'), value: mot ? mot.due.short : '–', warn: mot && mot.due.state !== 'ok' },
    { icon: 'drop', tint: 'orange', label: tr('Oil in'), value: oil ? oil.due.short : '–', warn: oil && oil.due.state !== 'ok' },
    { icon: 'receipt', tint: 'green', label: tr('This year'), value: year ? gbp(year.total) : '–', warn: false },
  ] as const
  return (
    <ul className="mx-4 mb-3 grid grid-cols-3 gap-2" aria-label={tr('Summary')}>
      {tiles.map((t) => (
        <li key={t.label} className="min-w-0 rounded-lg bg-base-200 p-3">
          <IconTile name={t.icon} tint={t.tint} size={32} />
          <span className="block text-sm text-muted mt-2 truncate">{t.label}</span>
          <span className={`block font-display text-lg leading-tight truncate tabular ${t.warn ? 'text-warning' : 'text-strong'}`}>{t.value}</span>
        </li>
      ))}
    </ul>
  )
}

function useYearSpend(vehicleId: string) {
  return useLiveQuery(async () => {
    const all = await loadSpending(); const y = thisMonth().slice(0, 4)
    const mine = all.spends.filter((s) => s.vehicleId === vehicleId && s.day.startsWith(y)).sort((a, b) => b.day.localeCompare(a.day))
    const months = Array.from({ length: Number(thisMonth().slice(5, 7)) }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`)
    const bills = all.bills.filter((b) => b.vehicleId === vehicleId)
    const billTotal = months.reduce((s, m) => s + monthlyBills(bills, m), 0)
    return { mine, total: sum(mine) + billTotal, billTotal, y }
  }, [vehicleId])
}

/** This vehicle's spending this year, newest first (first 7), then a link to Spending. */
function VehicleSpending({ vehicleId }: { vehicleId: string }) {
  const d = useYearSpend(vehicleId)
  if (!d) return null
  return (
    <>
      <div className="card bg-base-200 mx-4 mb-3 p-4">
        <span className="section-label">{tr('Spent in')}{' '}{d.y}</span>
        <span className="text-3xl font-bold tabular">{gbp(d.total)}</span>
        {d.billTotal > 0 && <span className="text-muted">{tr('Includes')}{' '}{gbp(d.billTotal)}{' '}{tr('of monthly running costs.')}</span>}
      </div>
      {d.mine.length === 0 ? <p className="mx-4 mb-3 text-muted">{tr('Nothing bought for this vehicle yet this year.')}</p> : (
        <ul className="mx-4 divide-y divide-neutral">
          {d.mine.slice(0, 7).map((s) => (
            <li key={`${s.kind}-${s.id}`}><OpenLink to={s.link} className="flex justify-between gap-3 py-2 min-h-12 items-center">
              <span><span className="block">{s.label}</span><span className="block text-sm text-muted">{s.kind === 'Bills' ? tr("Running cost") : s.kind} · {new Date(s.day).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</span></span>
              <b className="tabular">{gbp(s.amount)}</b>
            </OpenLink></li>
          ))}
        </ul>
      )}
      <LinkRow to="/spending">{tr('All spending')}</LinkRow>
    </>
  )
}
