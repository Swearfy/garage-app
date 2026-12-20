import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router'
import { db, now, type Vehicle } from '../db'
import { addDays, addMonths, afterDone, blankReminder, kindLabel, todayDay, type Payment, type Reminder, type ReminderKind } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { presetsFor } from '../lib/remindersPresets'
import { showToast, Sheet } from './inplace'
import { openReminder } from './ReminderSheet'
import { DatePickerSheet, aheadChips } from './DatePicker'
import { Icon } from './Icon'
import type { FormProps } from './FormSheet'
import { fmtDate, locale, money, tr } from '../i18n'
import { similarName } from '../lib/dupes'

/*
 * Mark (Anya's redesign, canvas "Reminder: add or edit" + "Date picker, custom repeat"): one screen, no folds.
 * What (text + suggestion chips) · Vehicle chips · Due (date and/or mileage, whichever first) · Repeat list ·
 * Alert me · Notes · one plain sentence saying when the next one is due. Same sheet for add and edit.
 *
 * How the screen maps onto the stored reminder (no db migration):
 *  - Does not repeat            → once: true, dueDate and/or dueAt. Marking it done turns it off.
 *  - Same date each time        → dueDate + everyMonths/everyDays (MOT, tax, insurance; every year by default).
 *  - After I mark it done       → kind 'service', every (distance) and everyMonths/everyDays, counted from
 *                                 lastDoneAt/lastDoneReading. The Due rows show (and set) last done + interval.
 */
type Unit = 'days' | 'weeks' | 'months' | 'years'
type Mode = 'none' | 'year' | 'suggested' | 'custom'
interface Rule { dist?: number; n?: number; unit: Unit; anchor: 'done' | 'date' }
interface Chip { key: string; label: string; kind: ReminderKind; rule?: Rule; mode: Mode }

const fixedKinds: ReminderKind[] = ['mot', 'tax', 'insurance']
const toDays = (n: number, u: Unit) => (u === 'weeks' ? n * 7 : n)
const toMonths = (n: number, u: Unit) => (u === 'years' ? n * 12 : n)
const isMonthly = (u: Unit) => u === 'months' || u === 'years'
const n0 = (s: string) => { const x = Number(s.replace(/[,\s]/g, '')); return s.trim() && x > 0 ? Math.round(x) : undefined }

/** Rule from a stored reminder. */
function ruleOf(r: Reminder): Rule {
  const unit: Unit = r.everyMonths ? (r.everyMonths % 12 === 0 ? 'years' : 'months') : r.everyDays && r.everyDays % 7 === 0 ? 'weeks' : 'days'
  const n = r.everyMonths ? (unit === 'years' ? r.everyMonths / 12 : r.everyMonths) : r.everyDays ? (unit === 'weeks' ? r.everyDays / 7 : r.everyDays) : undefined
  return { dist: r.every, n, unit: r.everyMonths || r.everyDays ? unit : 'years', anchor: afterDone(r) ? 'done' : 'date' }
}
const addRule = (day: string, rule: Rule, sign = 1) => !rule.n ? day : isMonthly(rule.unit) ? addMonths(day, sign * toMonths(rule.n, rule.unit)) : addDays(day, sign * toDays(rule.n, rule.unit))

export function ReminderForm({ id, q, done, guard }: FormProps) {
  const nav = useNavigate()
  const existing = useLiveQuery(() => (id ? db.reminders.get(id) : undefined), [id])
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).toArray(), [])
  const all = useLiveQuery(() => db.reminders.toArray(), [])
  const [r, setR] = useState<Reminder>(() => blankReminder((q.kind as ReminderKind) ?? 'other', q.vehicle ?? undefined))
  const [mode, setMode] = useState<Mode>('none')
  const [rule, setRule] = useState<Rule>({ unit: 'years', n: 1, anchor: 'date' })
  const [suggested, setSuggested] = useState<Rule | undefined>()
  const [date, setDate] = useState<string | undefined>()
  const [miles, setMiles] = useState('')
  const [picker, setPicker] = useState(false)
  const [alerts, setAlerts] = useState(false)
  const [problem, setProblem] = useState('')
  // What the sheet showed when it opened, to tell whether the date/mileage or the repeat rule was changed.
  const [initial, setInitial] = useState<{ date?: string; miles: string }>({ miles: '' })
  const [ask, setAsk] = useState<{ all: Reminder; only: Reminder } | null>(null)

  // Fill the screen from the stored reminder once it loads (edit), or from the link's kind (add).
  useEffect(() => {
    if (!existing) { if (!id && q.kind && q.kind !== 'other') pick(chipsFor(undefined).find((c) => c.kind === q.kind)); return }
    setR(existing)
    const ru = ruleOf(existing)
    const ov = existing.only
    if (existing.once) { setMode('none'); setDate(existing.dueDate); setMiles(existing.dueAt?.toString() ?? ''); setInitial({ date: existing.dueDate, miles: existing.dueAt?.toString() ?? '' }) }
    else if (ru.anchor === 'done') {
      setMode('custom'); setRule(ru)
      const d0 = ov ? ov.date : existing.lastDoneAt && ru.n ? addRule(existing.lastDoneAt.slice(0, 10), ru) : undefined
      const m0 = ov ? (ov.at?.toString() ?? '') : existing.lastDoneReading != null && existing.every ? String(existing.lastDoneReading + existing.every) : ''
      setDate(d0); setMiles(m0); setInitial({ date: d0, miles: m0 })
    } else {
      setMode(!existing.everyDays && (!existing.everyMonths || existing.everyMonths === 12) ? 'year' : 'custom'); setRule(ru)
      const d0 = ov ? ov.date : existing.dueDate, m0 = (ov ? ov.at : existing.dueAt)?.toString() ?? ''
      setDate(d0); setMiles(m0); setInitial({ date: d0, miles: m0 })
    }
  }, [existing]) // eslint-disable-line react-hooks/exhaustive-deps

  if (id && existing === undefined) return null
  const set = (patch: Partial<Reminder>) => { guard.touch(); setR((x) => ({ ...x, ...patch })) }
  const v = vehicles?.find((x) => x.id === r.vehicleId)
  const du = v?.unit === 'km' ? 'km' : 'mi'
  const chips = chipsFor(v)

  if (r.kind === 'mileage') return <MileageForm r={r} set={set} save={() => void persist(r)} />

  function chipsFor(veh?: Vehicle): Chip[] {
    const ps = veh ? presetsFor(veh) : []
    const pr = (key: string) => ps.find((p) => p.key === key || p.key === `b-${key}`)
    const oil = pr('oil'), tyres = pr('tyres')
    const dist = (p?: { miles?: number; km?: number }) => (veh?.unit === 'km' ? p?.km : p?.miles)
    const months = (m?: number): Pick<Rule, 'n' | 'unit'> => (m && m % 12 === 0 ? { n: m / 12, unit: 'years' } : { n: m, unit: 'months' })
    return [
      { key: 'oil', label: tr('Oil change'), kind: 'service', mode: 'suggested', rule: { dist: dist(oil) ?? (veh?.unit === 'km' ? 16000 : 10000), ...months(oil?.months ?? 12), anchor: 'done' } },
      { key: 'mot', label: tr('MOT'), kind: 'mot', mode: 'year' },
      { key: 'tax', label: tr('Tax'), kind: 'tax', mode: 'year' },
      { key: 'insurance', label: tr('Insurance'), kind: 'insurance', mode: 'year' },
      { key: 'tyres', label: tr('Tyres'), kind: 'service', mode: 'suggested', rule: { ...months(tyres?.months ?? 1), anchor: 'done' } },
    ]
  }
  function pick(c?: Chip) {
    if (!c) return
    guard.touch()
    setR((x) => ({ ...x, kind: c.kind, title: c.label, payment: c.kind === 'tax' || c.kind === 'insurance' ? (x.payment ?? 'monthly') : undefined }))
    setMode(c.mode); setSuggested(c.rule)
    if (c.rule) {
      setRule(c.rule)
      setDate(c.rule.n ? addRule(todayDay(), c.rule) : undefined)
      const veh = vehicles?.find((x) => x.id === r.vehicleId)
      setMiles(c.rule.dist && veh?.mileage != null ? String(veh.mileage + c.rule.dist) : '')
    } else { setRule({ unit: 'years', n: 1, anchor: 'date' }); setMiles('') }
  }
  const chipOn = (c: Chip) => r.title.trim().toLowerCase() === c.label.toLowerCase()

  // The rule actually in force for the chosen Repeat option.
  const live: Rule | undefined = mode === 'none' ? undefined : mode === 'year' ? { n: 1, unit: 'years', anchor: 'date' } : mode === 'suggested' ? suggested : rule
  const ruleText = (ru: Rule) => {
    const parts: string[] = []
    if (ru.anchor === 'done' && ru.dist) parts.push(`${ru.dist.toLocaleString(locale())} ${du}`)
    if (ru.n) parts.push(tr(ru.unit === 'years' ? '{n} year' : ru.unit === 'months' ? '{n} month' : ru.unit === 'weeks' ? '{n} week' : '{n} day', { n: ru.n }))
    return parts.join(tr(' or '))
  }
  const milesN = n0(miles)
  const dayText = (d: string) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' })
  const sentence = (() => {
    const when = [date && tr('on {date}', { date: dayText(date) }), milesN && tr('at {x}', { x: `${milesN.toLocaleString(locale())} ${du}` })].filter(Boolean).join(tr(' or '))
    if (!live) return when ? tr('Due {when}. It does not repeat.', { when }) : tr('Add a date or a mileage.')
    if (live.anchor === 'done') return tr('After you mark it done, the next one is due {x} later.', { x: ruleText(live) || '…' })
    return date ? tr('Due {when}, then every {x} on the same date.', { when, x: ruleText(live) }) : tr('Add the date it is due.')
  })()
  const alertText = [r.remindDays ? (r.remindDays % 7 === 0 ? tr('{n} week', { n: r.remindDays / 7 }) : tr('{n} day', { n: r.remindDays })) + ' ' + tr('before') : tr('On the day'),
    (milesN || live?.dist) && `${(r.remindDistance ?? (du === 'km' ? 800 : 500)).toLocaleString(locale())} ${du} ${tr('before')}`].filter(Boolean).join(' · ')
  const twin = !id && r.title.trim().length > 1 ? all?.find((x) => x.vehicleId === r.vehicleId && similarName(x.title, r.title)) : undefined

  function build(): Reminder | string {
    const base: Reminder = { ...r, title: r.title.trim(), notes: r.notes?.trim() || undefined, updatedAt: now() }
    if (!base.title) return tr('Give it a name.')
    const clear = { every: undefined, everyMonths: undefined, everyDays: undefined, dueAt: undefined, once: undefined }
    const interval = (ru: Rule) => (ru.n ? (isMonthly(ru.unit) ? { everyMonths: toMonths(ru.n, ru.unit) } : { everyDays: toDays(ru.n, ru.unit) }) : {})
    const fixedKind = fixedKinds.includes(base.kind) ? base.kind : 'other'
    if (!live) {
      if (!date && !milesN) return tr('Add a date or a mileage.')
      return { ...base, ...clear, kind: fixedKind, once: true, dueDate: date, dueAt: milesN }
    }
    if (live.anchor === 'date') {
      if (!date) return tr('Add the date it is due.')
      if (!live.n) return tr('Say how often it repeats.')
      return { ...base, ...clear, kind: fixedKind, dueDate: date, dueAt: milesN, ...interval(live), ...(mode === 'year' ? { everyMonths: undefined } : {}) }
    }
    if (!live.n && !live.dist) return tr('Say how often it repeats.')
    const out: Reminder = { ...base, ...clear, kind: 'service', dueDate: undefined, every: live.dist, ...interval(live) }
    out.lastDoneAt = date && live.n ? addRule(date, live, -1) : (r.lastDoneAt ?? todayDay())
    out.lastDoneReading = milesN && live.dist ? milesN - live.dist : (r.lastDoneReading ?? v?.mileage)
    return out
  }
  async function persist(x: Reminder) {
    guard.release()
    await db.reminders.put(x)
    void syncNotifications()
    done()
    showToast(id ? tr('Saved') : tr('Reminder added'))
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    const x = build()
    if (typeof x === 'string') { setProblem(x); return }
    const ex = existing
    if (ex && !ex.once && !x.once) {
      const sameRule = x.every === ex.every && x.everyMonths === ex.everyMonths && x.everyDays === ex.everyDays && afterDone(x) === afterDone(ex) && x.kind === ex.kind
      const moved = date !== initial.date || miles.trim() !== initial.miles.trim()
      if (sameRule && !moved) {
        // Nothing about the schedule changed: keep exactly what was stored (including any "only this one" date).
        await persist({ ...x, dueDate: ex.dueDate, dueAt: ex.dueAt, lastDoneAt: ex.lastDoneAt, lastDoneReading: ex.lastDoneReading, only: ex.only })
        return
      }
      if (sameRule && moved) {
        // Same repeat, new date or mileage: ask whether it is just this round or the whole series.
        const only: Reminder = { ...x, dueDate: ex.dueDate, dueAt: ex.dueAt, lastDoneAt: ex.lastDoneAt, lastDoneReading: ex.lastDoneReading, only: { date: date || undefined, at: milesN } }
        setAsk({ all: { ...x, only: undefined }, only })
        return
      }
    }
    await persist({ ...x, only: undefined })
  }
  async function remove() {
    const before = existing
    if (!before) return
    guard.release(); done()
    await db.reminders.delete(before.id)
    void syncNotifications()
    showToast(tr('Deleted'), async () => { await db.reminders.put(before); void syncNotifications() })
  }

  const chipCls = (on: boolean) => `min-h-11 px-3 rounded-md ${on ? 'bg-[var(--nav-pill)] text-strong' : 'bg-base-300'}`
  const options: { value: Mode; label: string }[] = [
    { value: 'none', label: tr('Does not repeat') },
    { value: 'year', label: tr('Every year') },
    ...(suggested ? [{ value: 'suggested' as Mode, label: tr('Every {x}', { x: ruleText(suggested) }) }] : []),
    { value: 'custom', label: tr('Custom…') },
  ]

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5 pb-2">
      <div className="flex flex-col gap-2">
        <label htmlFor="rem-what" className="text-sm text-muted">{tr('What')}</label>
        <input id="rem-what" className="input w-full text-lg" value={r.title} placeholder={tr('e.g. Oil change')} onChange={(e) => set({ title: e.target.value })} />
        <div className="flex flex-wrap gap-2">
          {chips.map((c) => <button key={c.key} type="button" aria-pressed={chipOn(c)} className={chipCls(chipOn(c))} onClick={() => pick(c)}>{c.label}</button>)}
          <button type="button" className="min-h-11 px-3 rounded-md text-accent" onClick={() => {
            if (!v) { setProblem(tr('Pick a vehicle first, then More ideas shows what suits it.')); return }
            guard.release(); done(); nav(`/garage/${v.id}/reminders/suggest`)
          }}>{tr('More ideas…')}</button>
        </div>
        <span className="text-sm text-muted">{tr('Picking one fills in a suggested repeat. Change anything.')}</span>
      </div>

      {twin && <p role="status" className="rounded-lg bg-base-300 p-3">{tr('You already have {x}.', { x: twin.title })} <button type="button" className="link font-bold min-h-11" onClick={() => { guard.release(); done(); setTimeout(() => openReminder(twin.id), 150) }}>{tr('Open that one')}</button>. {tr('Saving adds another.')}</p>}

      <div role="group" aria-labelledby="rem-veh" className="flex flex-col gap-2">
        <span id="rem-veh" className="text-sm text-muted">{tr('Vehicle')}</span>
        <div className="flex flex-wrap gap-2">
          {vehicles?.map((x) => <button key={x.id} type="button" aria-pressed={r.vehicleId === x.id} className={chipCls(r.vehicleId === x.id) + ' px-4'} onClick={() => set({ vehicleId: x.id })}>{x.nickname}</button>)}
          <button type="button" aria-pressed={!r.vehicleId} className={chipCls(!r.vehicleId) + ' px-4'} onClick={() => set({ vehicleId: undefined })}>{tr('None')}</button>
        </div>
      </div>

      <Card label={tr('Due')}>
        <button type="button" className="w-full min-h-14 px-4 flex items-center gap-3 text-left" onClick={() => setPicker(true)}>
          <span className={`flex-1 ${date ? 'text-strong' : 'text-muted'}`}>{date ? dayText(date) : tr('Add a date')}</span>
          <span className="text-sm text-muted">{tr('Date')}</span>
        </button>
        <div className="h-px bg-neutral mx-4" />
        <label className="w-full min-h-14 px-4 flex items-center gap-3">
          <input className="flex-1 min-w-0 bg-transparent text-strong outline-none tabular min-h-12" inputMode="numeric" placeholder={tr('Add a mileage')} aria-label={tr('Due at mileage')}
            value={miles} onChange={(e) => { guard.touch(); setMiles(e.target.value) }} />
          <span className="text-sm text-muted">{tr('Mileage')} ({du})</span>
        </label>
        <p className="px-4 pb-3 text-sm text-muted">{v?.mileage != null ? tr('Now at {x}.', { x: `${v.mileage.toLocaleString(locale())} ${du}` }) + ' ' : ''}{tr('Fill in one or both. With both, whichever comes first.')}</p>
      </Card>

      <Card label={tr('Repeat')}>
        <div role="radiogroup" aria-label={tr('Repeat')} className="pb-2">
          {options.map((o) => (
            <button key={o.value} type="button" role="radio" aria-checked={mode === o.value}
              className={`w-full min-h-12 px-4 flex items-center gap-3 text-left ${mode === o.value ? 'text-strong font-bold' : o.value === 'custom' ? 'text-accent' : ''}`}
              onClick={() => { guard.touch(); setMode(o.value); if (o.value === 'custom' && suggested && mode === 'suggested') setRule(suggested) }}>
              <span className="w-5 flex justify-center">{mode === o.value && <Icon name="check" size={20} />}</span>{o.label}
            </button>
          ))}
        </div>
        {mode === 'custom' && <CustomRepeat rule={rule} du={du} onChange={(x) => { guard.touch(); setRule(x) }} />}
      </Card>

      <button type="button" className="rounded-lg bg-base-300 min-h-14 px-4 py-3 flex items-center gap-3 text-left" onClick={() => setAlerts(true)}>
        <span className="flex-1"><span className="block text-strong">{tr('Alert me')}</span><span className="text-sm text-muted">{alertText}</span></span>
        <Icon name="chevron" className="text-muted" />
      </button>

      {(r.kind === 'tax' || r.kind === 'insurance') && (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted">{tr('How you pay')}</span>
          <div className="flex flex-wrap gap-2">
            {(['monthly', 'one-off'] as Payment[]).map((p) => <button key={p} type="button" aria-pressed={r.payment === p} className={chipCls(r.payment === p) + ' px-4'} onClick={() => set({ payment: p })}>{p === 'monthly' ? tr('Monthly') : tr('One-off (paid in one go)')}</button>)}
          </div>
          <label className="flex items-center gap-3">
            <span className="text-sm text-muted w-28">{r.payment === 'monthly' ? tr('Per month') : tr('Cost')}</span>
            <input className="input flex-1" inputMode="decimal" placeholder={money(0)} value={r.amount?.toString() ?? ''} onChange={(e) => { const x = Number(e.target.value.replace(/[^\d.]/g, '')); set({ amount: e.target.value.trim() && x >= 0 ? x : undefined }) }} />
          </label>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor="rem-notes" className="text-sm text-muted">{tr('Notes')}</label>
        <textarea id="rem-notes" className="textarea w-full" rows={3} value={r.notes ?? ''} placeholder={tr('Optional, e.g. insurer name or policy renewal steps.')} onChange={(e) => set({ notes: e.target.value })} />
      </div>

      {id && (
        <label className="flex items-center gap-3 min-h-12">
          <input type="checkbox" className="checkbox" checked={!!r.off} onChange={(e) => set({ off: e.target.checked || undefined })} />
          {tr('Not needed for now (turned off, no alerts)')}
        </label>
      )}

      <p role="status" className="text-strong">{problem ? <span className="text-warning">{problem}</span> : sentence}</p>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-primary flex-1">{tr('Save')}</button>
        {id && <button type="button" className="btn btn-tonal" onClick={() => void remove()}><Icon name="trash" />{tr('Delete')}</button>}
      </div>

      <Sheet open={!!ask} title={tr('Change which ones?')} onClose={() => setAsk(null)}>
        <p className="text-muted mb-4">{tr('This repeats. You changed when it is due.')}</p>
        <div className="flex flex-col gap-3">
          <button type="button" className="rounded-lg bg-base-300 min-h-14 px-4 py-3 text-left" onClick={() => { const x = ask?.only; setAsk(null); if (x) void persist(x) }}>
            <span className="block text-strong font-bold">{tr('Only this one')}</span><span className="text-sm text-muted">{tr('The next one after it stays as it was.')}</span>
          </button>
          <button type="button" className="rounded-lg bg-base-300 min-h-14 px-4 py-3 text-left" onClick={() => { const x = ask?.all; setAsk(null); if (x) void persist(x) }}>
            <span className="block text-strong font-bold">{tr('All of them')}</span><span className="text-sm text-muted">{tr('This and every one after it follow the new date.')}</span>
          </button>
          <button type="button" className="btn btn-text" onClick={() => setAsk(null)}>{tr('Cancel')}</button>
        </div>
      </Sheet>
      <DatePickerSheet open={picker} title={tr('Due date')} value={date} quick={aheadChips()} onPick={(d) => { guard.touch(); setDate(d); setProblem('') }} onClose={() => setPicker(false)} />
      <AlertSheet open={alerts} r={r} du={du} showDistance={!!(milesN || live?.dist)} onClose={() => setAlerts(false)} onChange={set} />
    </form>
  )
}

function Card({ label, children }: { label: string; children: ReactNode }) {
  return <div className="rounded-lg bg-base-300 overflow-hidden"><div className="px-4 pt-3 pb-1 text-sm text-muted">{label}</div>{children}</div>
}

function CustomRepeat({ rule, du, onChange }: { rule: Rule; du: string; onChange: (r: Rule) => void }) {
  const set = (p: Partial<Rule>) => onChange({ ...rule, ...p })
  const anchors: { value: Rule['anchor']; label: string; hint: string }[] = [
    { value: 'done', label: tr('after I mark it done'), hint: tr('Good for oil, tyres, chain') },
    { value: 'date', label: tr('on the same date each time'), hint: tr('Good for MOT, tax, insurance') },
  ]
  return (
    <div className="border-t border-neutral px-4 py-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span>{tr('Every')}</span>
        {rule.anchor === 'done' && <>
          <input className="input w-24 px-3 tabular" inputMode="numeric" aria-label={tr('Every, distance')} value={rule.dist?.toString() ?? ''} onChange={(e) => set({ dist: n0(e.target.value) })} />
          <span>{du}</span><span className="text-muted">{tr('and/or')}</span>
        </>}
        <input className="input w-16 px-3 tabular" inputMode="numeric" aria-label={tr('Every, how many')} value={rule.n?.toString() ?? ''} onChange={(e) => set({ n: n0(e.target.value) })} />
        <select className="select w-auto" aria-label={tr('Unit')} value={rule.unit} onChange={(e) => set({ unit: e.target.value as Unit })}>
          {(['days', 'weeks', 'months', 'years'] as Unit[]).map((u) => <option key={u} value={u}>{tr(u)}</option>)}
        </select>
      </div>
      <div role="radiogroup" aria-label={tr('The next one is due…')} className="flex flex-col gap-2">
        <span className="text-sm text-muted">{tr('The next one is due…')}</span>
        {anchors.map((a) => (
          <button key={a.value} type="button" role="radio" aria-checked={rule.anchor === a.value}
            className={`rounded-lg min-h-14 px-3 py-2 text-left border ${rule.anchor === a.value ? 'border-primary bg-[var(--nav-pill)]' : 'border-neutral'}`}
            onClick={() => set({ anchor: a.value })}>
            <span className="block text-strong">{a.label}</span><span className="text-sm text-muted">{a.hint}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function AlertSheet({ open, r, du, showDistance, onClose, onChange }: { open: boolean; r: Reminder; du: string; showDistance: boolean; onClose: () => void; onChange: (p: Partial<Reminder>) => void }) {
  const days = [0, 1, 7, 14, 30]
  const dayLabel = (d: number) => (d === 0 ? tr('On the day') : d % 7 === 0 ? tr('{n} week', { n: d / 7 }) : tr('{n} day', { n: d }))
  const dists = du === 'km' ? [160, 800, 1600] : [100, 500, 1000]
  const cls = (on: boolean) => `min-h-11 px-3 rounded-md ${on ? 'bg-[var(--nav-pill)] text-strong' : 'bg-base-200'}`
  return (
    <Sheet open={open} title={tr('Alert me')} onClose={onClose}>
      <p className="text-sm text-muted mb-2">{tr('How long before')}</p>
      <div className="flex flex-wrap gap-2 mb-5">
        {days.map((d) => <button key={d} type="button" aria-pressed={r.remindDays === d} className={cls(r.remindDays === d)} onClick={() => onChange({ remindDays: d })}>{dayLabel(d)}</button>)}
      </div>
      {showDistance && <>
        <p className="text-sm text-muted mb-2">{tr('How far before')}</p>
        <div className="flex flex-wrap gap-2 mb-5">
          {dists.map((d) => { const on = (r.remindDistance ?? dists[1]) === d; return <button key={d} type="button" aria-pressed={on} className={cls(on)} onClick={() => onChange({ remindDistance: d })}>{d.toLocaleString(locale())} {du}</button> })}
        </div>
      </>}
      <p className="text-sm text-muted mb-4">{tr('For repeats it shows as due soon a little earlier on short intervals, never earlier than this.')}</p>
      <button type="button" className="btn btn-primary w-full" onClick={onClose}>{tr('Done')}</button>
    </Sheet>
  )
}

/** The "update the mileage" nudge keeps its own small form. */
function MileageForm({ r, set, save }: { r: Reminder; set: (p: Partial<Reminder>) => void; save: () => void }) {
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="flex flex-col gap-4 pb-2">
      <p className="text-strong text-lg">{kindLabel.mileage}</p>
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">{tr('Ask me to update the mileage every … days')}</span>
        <input className="input w-full tabular" inputMode="numeric" value={r.everyDays?.toString() ?? '14'} onChange={(e) => set({ everyDays: n0(e.target.value) })} />
      </label>
      <p className="text-sm text-muted">{tr('So oil and service reminders stay right. Updating the mileage restarts the count.')}</p>
      <button type="submit" className="btn btn-primary">{tr('Save')}</button>
    </form>
  )
}
