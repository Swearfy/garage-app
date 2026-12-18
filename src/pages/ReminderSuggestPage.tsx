import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { blankReminder, todayDay } from '../lib/reminders'
import { presetDistance, presetSource } from '../lib/remindersPresets'
import { getTemplates, newTemplateKey, pickerItems, toMiles, toVehicleUnit, upsertTemplates, type PickerItem } from '../lib/remindersTemplates'
import { syncNotifications } from '../lib/remindersNotify'
import { TopBar, NotConfirmed } from '../components/ui'
import { Icon } from '../components/Icon'
import { locale } from '../i18n'
import { tr } from '../i18n'

type Row = PickerItem & { on: boolean; dist: string; mon: string }
const s = (n?: number) => (n == null ? '' : String(n))
const n = (x: string) => (x.trim() === '' ? undefined : Number(x))
/** Ticked by default (review: don't pre-tick DIY checks). Your own templates are ticked too. */
const CORE = new Set(['oil', 'b-oil'])

/**
 * Pick service reminders. General suggestions (not for one model) plus your own templates.
 * Change any number before adding; "Remember my numbers" saves them as your template for next time.
 */
export function ReminderSuggestPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const v = useLiveQuery(() => db.vehicles.get(id), [id])
  const have = useLiveQuery(() => db.reminders.where('vehicleId').equals(id).toArray(), [id])
  const templates = useLiveQuery(() => getTemplates(), [])
  const [rows, setRows] = useState<Row[] | null>(null)
  const [fromNow, setFromNow] = useState(true)
  const [remember, setRemember] = useState(true)
  const [own, setOwn] = useState({ title: '', dist: '', mon: '' })

  useEffect(() => {
    if (!v || !have || !templates || rows) return
    const already = new Set(have.map((r) => r.title.toLowerCase()))
    setRows(pickerItems(v, templates).map((p) => ({
      ...p, on: (p.mine || CORE.has(p.key)) && !already.has(p.title.toLowerCase()),
      dist: s(p.mine || !p.preset ? toVehicleUnit(p.miles, v) : presetDistance(p.preset, v)), mon: s(p.months),
    })))
  }, [v, have, templates, rows])

  if (!v || !rows) return <TopBar title={tr('Service reminders')} back={`/garage/${id}`} search={false} />
  const unit = v.unit === 'km' ? 'km' : 'miles'
  const already = new Set(have?.map((r) => r.title.toLowerCase()))
  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs!.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const picked = rows.filter((r) => r.on && (n(r.dist) || n(r.mon)))

  function addOwn() {
    if (!own.title.trim() || !(n(own.dist) || n(own.mon))) return
    setRows((rs) => [{ key: newTemplateKey(), title: own.title.trim(), miles: undefined, months: n(own.mon), mine: true, optIn: false, on: true, dist: own.dist, mon: own.mon }, ...rs!])
    setOwn({ title: '', dist: '', mon: '' })
  }

  async function add() {
    if (!v) return
    await db.reminders.bulkAdd(picked.map((p) => {
      const suggested = !!p.preset && n(p.dist) === presetDistance(p.preset, v) && n(p.mon) === p.preset.months && p.title === p.preset.title
      return {
        ...blankReminder('service', v.id), title: p.title, every: n(p.dist), everyMonths: n(p.mon), notes: p.note,
        ...(suggested ? { confidence: p.preset!.confidence, source: presetSource } : { source: 'My interval' }),
        lastDoneAt: fromNow ? todayDay() : undefined, lastDoneReading: fromNow ? v.mileage : undefined,
      }
    }))
    if (remember) {
      // Save your numbers where they differ from the suggestion, and every item of your own.
      await upsertTemplates(picked.filter((p) => !p.preset || n(p.dist) !== presetDistance(p.preset, v) || n(p.mon) !== p.preset.months)
        .map((p) => ({ key: p.key, title: p.title, miles: toMiles(n(p.dist), v), months: n(p.mon), note: p.note, for: p.preset?.for ?? (v.kind === 'motorbike' ? 'bike' : 'car') })))
    }
    void syncNotifications()
    navigate(`/garage/${v.id}`, { replace: true })
  }

  return (
    <>
      <TopBar title={tr('Service reminders')} back={`/garage/${v.id}`} search={false} />
      <div className="px-4">
        <p className="mb-2">{tr('General intervals for any')}{' '}{v.kind === 'motorbike' ? 'motorbike' : 'car or van'}{tr(', not for one model. Change any number to suit how you do it. Your handbook wins.')}</p>
        <p className="mb-4 text-sm text-muted">{tr('Leave miles or months empty to use just one. "Not confirmed" = a suggested interval. "Yours" = your own numbers from last time.')}</p>

        {[['Main items', rows.filter((p) => p.mine || CORE.has(p.key))], ['More checks (for DIYers)', rows.filter((p) => !p.mine && !CORE.has(p.key))]].map(([label, list]) => (list as Row[]).length > 0 && (
          <section key={label as string} className="mb-4">
            <h2 className="section-label mb-1">{label as string}</h2>
            <ul>
            {(list as Row[]).map((p) => {
              const has = already.has(p.title.toLowerCase())
              return (
                <li key={p.key} className="border-b border-neutral py-3">
                  <label className="flex items-start gap-3 min-h-12">
                    <input type="checkbox" className="checkbox mt-1" disabled={has} checked={p.on && !has} onChange={(e) => set(p.key, { on: e.target.checked })} />
                    <span className="flex-1">
                      <span className="block font-bold">{p.title}{!p.mine && p.preset && p.preset.confidence !== 'high' && <> <NotConfirmed /></>}</span>
                      <span className="block text-sm text-muted">
                        {p.mine ? tr("Yours") : `Suggested · confidence ${p.preset?.confidence}`}{has ? tr(" · already added") : ''}{p.note ? ` · ${p.note}` : ''}
                      </span>
                    </span>
                  </label>
                  {p.on && !has && (
                    <div className="flex items-center gap-2 pl-10 mt-1">
                      <span className="text-muted">{tr('Every')}</span>
                      <input aria-label={`${p.title}: ${unit}`} className="input w-28 tabular" type="number" inputMode="numeric" min="1" value={p.dist} onChange={(e) => set(p.key, { dist: e.target.value })} />
                      <span className="text-muted">{unit} or</span>
                      <input aria-label={`${p.title}: months`} className="input w-20 tabular" type="number" inputMode="numeric" min="1" value={p.mon} onChange={(e) => set(p.key, { mon: e.target.value })} />
                      <span className="text-muted">months</span>
                    </div>
                  )}
                </li>
              )
            })}
            </ul>
          </section>
        ))}

        <section aria-labelledby="own-h" className="rounded-[20px] bg-base-200 p-4 mb-5">
          <h2 id="own-h" className="font-bold mb-2">{tr('Add your own')}</h2>
          <input aria-label={tr('Name')} placeholder={tr('e.g. Gearbox oil')} className="input w-full mb-2" value={own.title} onChange={(e) => setOwn({ ...own, title: e.target.value })} />
          <div className="flex items-center gap-2 mb-3">
            <span className="text-muted">{tr('Every')}</span>
            <input aria-label={unit} className="input w-28 tabular" type="number" inputMode="numeric" min="1" value={own.dist} onChange={(e) => setOwn({ ...own, dist: e.target.value })} />
            <span className="text-muted">{unit} or</span>
            <input aria-label={tr('Months')} className="input w-20 tabular" type="number" inputMode="numeric" min="1" value={own.mon} onChange={(e) => setOwn({ ...own, mon: e.target.value })} />
            <span className="text-muted">months</span>
          </div>
          <button type="button" className="btn btn-tonal min-h-12" onClick={addOwn}><Icon name="add" />{tr('Add to the list')}</button>
        </section>

        <fieldset className="mb-4">
          <legend className="text-sm font-bold mb-1">{tr('Count from')}</legend>
          <label className="flex items-center gap-3 min-h-12">
            <input type="radio" className="radio" name="from" checked={fromNow} onChange={() => setFromNow(true)} />
            {tr('Today')}{v.mileage != null ? ` and ${v.mileage.toLocaleString(locale())} ${unit}` : ''}
          </label>
          <label className="flex items-center gap-3 min-h-12">
            <input type="radio" className="radio" name="from" checked={!fromNow} onChange={() => setFromNow(false)} />
            {tr('I\'ll add when each was last done')}
          </label>
        </fieldset>
        <label className="flex items-center gap-3 min-h-12 mb-4">
          <input type="checkbox" className="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          {tr('Remember my numbers for my other vehicles')}
        </label>
        <button className="btn btn-primary mb-6" disabled={picked.length === 0} onClick={add}>{tr('Add')}{' '}{picked.length} reminder{picked.length === 1 ? '' : 's'}</button>
      </div>
    </>
  )
}
