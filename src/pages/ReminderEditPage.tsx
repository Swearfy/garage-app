import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, now } from '../db'
import { blankReminder, kindLabel, soonWindow, type Payment, type Reminder, type ReminderKind } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { presets } from '../lib/remindersPresets'
import { newTemplateKey, toMiles, upsertTemplates } from '../lib/remindersTemplates'
import { TopBar, Field, ConfirmDialog, NotConfirmed } from '../components/ui'
import { locale } from '../i18n'
import { tr } from '../i18n'
import { similarName } from '../lib/dupes'
import { useDiscardGuard } from '../lib/discardGuard'

const kinds: ReminderKind[] = ['mot', 'tax', 'insurance', 'service', 'mileage', 'other']
const num = (s: string) => (s.trim() === '' ? undefined : Number(s))
const str = (n?: number) => n?.toString() ?? ''

export function ReminderEditPage() {
  const guard = useDiscardGuard() // Mark (Anya S2)
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const existing = useLiveQuery(() => (id ? db.reminders.get(id) : undefined), [id])
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).toArray(), [])
  const [r, setR] = useState<Reminder>(() => blankReminder((params.get('kind') as ReminderKind) ?? 'mot', params.get('vehicle') ?? undefined))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [savedTpl, setSavedTpl] = useState('')
  const sameVehicle = useLiveQuery(() => db.reminders.toArray(), [])
  useEffect(() => { if (existing) setR(existing) }, [existing])

  if (id && existing === undefined) return <TopBar title={tr('Reminder')} back="/reminders" />
  const set = (patch: Partial<Reminder>) => setR((x) => ({ ...x, ...patch }))
  const v = vehicles?.find((x) => x.id === r.vehicleId)
  const unit = v?.unit === 'km' ? 'km' : 'miles'
  const isDate = r.kind === 'mot' || r.kind === 'tax' || r.kind === 'insurance'
  const isService = r.kind === 'service'
  const isOther = r.kind === 'other'
  const win = soonWindow(r, v)
  const repeats = isService || (isOther && !r.dueDate)
  const soonHint = tr('Shows as due soon {x}', { x: [
    (!repeats || r.everyMonths || !r.every) && tr('{n} day before', { n: win.days }),
    repeats && r.every && tr('with {x} to go', { x: `${win.distance.toLocaleString(locale())} ${unit}` }),
  ].filter(Boolean).join(tr(' or ')) }) + (repeats && (r.every || r.everyMonths) ? tr(' (about a fifth of the interval, never more than this)') : '') + '.'
  // Duplicates are allowed: warn once, saving adds another.
  const twin = !id && r.title.trim().length > 1 ? sameVehicle?.find((x) => x.vehicleId === r.vehicleId && similarName(x.title, r.title)) : undefined
  const back = r.vehicleId ? `/garage/${r.vehicleId}` : '/reminders'

  function setKind(kind: ReminderKind) {
    const wasDefault = !r.title || r.title === kindLabel[r.kind]
    set({ kind, title: wasDefault && kind !== 'service' ? kindLabel[kind] : r.title, payment: kind === 'tax' || kind === 'insurance' ? r.payment : undefined })
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    await db.reminders.put({ ...r, title: r.title.trim(), notes: r.notes?.trim() || undefined, updatedAt: now() })
    void syncNotifications()
    navigate(back, { replace: true })
  }
  async function remove() {
    await db.reminders.delete(r.id)
    void syncNotifications()
    navigate(back)
  }

  return (
    <>
      <TopBar title={id ? tr("Edit reminder") : tr("Add reminder")} back={back} />
      <form onInput={guard.touch} onChange={guard.touch} onSubmit={(e) => { guard.release(); void save(e) }} className="px-4 pt-2">
        {guard.dialog}
        <Field label={tr('Type')}>
          <select className="select w-full" value={r.kind} onChange={(e) => setKind(e.target.value as ReminderKind)}>
            {kinds.map((k) => <option key={k} value={k}>{k === 'service' ? tr("Service or check (by miles or months)") : kindLabel[k]}</option>)}
          </select>
        </Field>
        <Field label={tr('Vehicle')}>
          <select className="select w-full" value={r.vehicleId ?? ''} onChange={(e) => set({ vehicleId: e.target.value || undefined })}>
            <option value="">{tr('Not for a vehicle')}</option>
            {vehicles?.map((x) => <option key={x.id} value={x.id}>{x.nickname}</option>)}
          </select>
        </Field>
        {twin && <p role="status" className="rounded-xl bg-base-300 p-3 mb-5">{tr('You already have {x}.', { x: twin.title })} <Link className="link font-bold" to={`/reminders/${twin.id}`}>{tr('Open that one')}</Link>. {tr('Saving adds another.')}</p>}
        <Field label={tr('Name')} hint={isService ? tr("e.g. Oil and filter.") : undefined}>
          <input className="input w-full" required value={r.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>

        {(isDate || isOther) && (
          <Field label={r.kind === 'mot' ? tr("MOT due date") : r.kind === 'other' ? tr("Date (leave empty to repeat by miles or months)") : tr("End or renewal date")}
            hint={r.kind === 'mot' ? tr("On your last MOT certificate, or check gov.uk/check-mot-history.") : undefined}>
            <input type="date" className="input w-full" required={isDate} value={r.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || undefined })} />
          </Field>
        )}

        {r.kind === 'mileage' && (
          <Field label={tr('Ask me to update the mileage every … days')} hint={tr('So oil and service reminders stay right. Updating the mileage restarts the count.')}>
            <input className="input w-full tabular" type="number" inputMode="numeric" min="1" required value={str(r.everyDays ?? 14)} onChange={(e) => set({ everyDays: num(e.target.value) })} />
          </Field>
        )}
        {(r.kind === 'tax' || r.kind === 'insurance') && (
          <>
            <fieldset className="mb-5">
              <legend className="text-sm font-bold mb-1">{tr('How you pay')}</legend>
              {(['monthly', 'one-off'] as Payment[]).map((p) => (
                <label key={p} className="flex items-center gap-3 min-h-12">
                  <input type="radio" className="radio" name="payment" checked={r.payment === p} onChange={() => set({ payment: p })} />
                  {p === 'monthly' ? tr("Monthly") : tr("One-off (paid in one go)")}
                </label>
              ))}
            </fieldset>
            <Field label={r.payment === 'monthly' ? tr("Monthly amount in £") : tr("Amount in £")} hint={tr('Optional.')}>
              <input className="input w-full" type="number" inputMode="decimal" min="0" step="0.01" value={str(r.amount)} onChange={(e) => set({ amount: num(e.target.value) })} />
            </Field>
          </>
        )}

        {(isService || (isOther && !r.dueDate)) && (
          <>
            <p className="mb-3">{tr('Repeats every… (whichever comes first)')}</p>
            <div className="flex gap-3">
              <div className="flex-1"><Field label={unit[0].toUpperCase() + unit.slice(1)}>
                <input className="input w-full" type="number" inputMode="numeric" min="1" value={str(r.every)} onChange={(e) => set({ every: num(e.target.value) })} />
              </Field></div>
              <div className="flex-1"><Field label={tr('Months')}>
                <input className="input w-full" type="number" inputMode="numeric" min="1" value={str(r.everyMonths)} onChange={(e) => set({ everyMonths: num(e.target.value) })} />
              </Field></div>
            </div>
            <div className="flex gap-3">
              <div className="flex-1"><Field label={tr('Last done on')}>
                <input type="date" className="input w-full" value={r.lastDoneAt ?? ''} onChange={(e) => set({ lastDoneAt: e.target.value || undefined })} />
              </Field></div>
              <div className="flex-1"><Field label={`At ${unit}`}>
                <input className="input w-full" type="number" inputMode="numeric" min="0" value={str(r.lastDoneReading)} onChange={(e) => set({ lastDoneReading: num(e.target.value) })} />
              </Field></div>
            </div>
            {r.source && (
              <p className="mb-5 text-sm text-muted">{r.confidence && r.confidence !== 'high' ? <><NotConfirmed /> </> : ''}{r.source}{' '}{tr('Confidence:')}{' '}{r.confidence}.</p>
            )}
          </>
        )}

{r.kind !== 'mileage' && (
        <Field label={tr('Remind me at most this many days before')} hint={soonHint}>
          <input className="input w-full" type="number" inputMode="numeric" min="0" required value={str(r.remindDays)} onChange={(e) => set({ remindDays: Number(e.target.value) })} />
        </Field>
        )}
        {id && (
          <label className="flex items-center gap-3 min-h-12 mb-5">
            <input type="checkbox" className="checkbox" checked={!!r.off} onChange={(e) => set({ off: e.target.checked || undefined })} />
            {tr('Not needed for now (turned off, no alerts)')}
          </label>
        )}
        <Field label={tr('Notes')} hint={tr('Optional, e.g. insurer name or policy renewal steps.')}>
          <textarea className="textarea w-full" rows={3} value={r.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <p role="status" className="text-sm text-muted mb-2">{savedTpl}</p>
        <div className="flex flex-wrap gap-2 mb-6">
          <button type="submit" className="btn btn-primary">{tr('Save')}</button>
          {isService && v && (r.every || r.everyMonths) && r.title.trim() && (
            <button type="button" className="btn btn-tonal" onClick={async () => {
              const forKind = v.kind === 'motorbike' ? 'bike' : 'car'
              const match = presets.find((p) => p.for === forKind && p.title.toLowerCase() === r.title.trim().toLowerCase())
              await upsertTemplates([{ key: match?.key ?? newTemplateKey(), title: r.title.trim(), miles: toMiles(r.every, v), months: r.everyMonths, for: forKind }])
              setSavedTpl('Saved as your template. It shows first when you add service reminders.')
            }}>{tr('Save as my template')}</button>
          )}
          {id && <button type="button" className="btn btn-text" onClick={() => setConfirmDelete(true)}>{tr('Delete')}</button>}
        </div>
      </form>
      <ConfirmDialog open={confirmDelete} title={tr('Delete this reminder?')} text={`“${r.title}” will be removed. This can't be undone.`}
        confirm="Delete" onConfirm={() => { guard.release(); void remove() }} onCancel={() => setConfirmDelete(false)} />
    </>
  )
}
