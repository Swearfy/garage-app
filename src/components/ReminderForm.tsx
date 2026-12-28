import { keepDeleted } from '../lib/bin'
import { useEffect, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, now, type Vehicle, dayOf } from '../db'
import { addDays, addMonths, afterDone, blankReminder, byEngine, dueOf, lastTime, markDone, newEngine, nextAfter, snooze, startToday, todayDay, type Payment, type Reminder, type ReminderKind } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { presetSource, presetsFor } from '../lib/remindersPresets'
import { toMiles, upsertTemplates } from '../lib/remindersTemplates'
import { ToggleButton } from './MenuButton'
import { MoreReminders, type MoreItem } from './MoreReminders'
import { showToast, Sheet } from './inplace'
import { openReminder } from './ReminderSheet'
import { DoneDialog } from './ReminderRow'
import { DateField, DatePickerSheet, aheadChips, backChips } from './DatePicker'
import { Icon } from './Icon'
import { Chip, Choices, FormButton, FormField, PickField, SaveButton } from './note'
import { GrowBox } from './GrowBox'
import { firstDueAfterSwap } from '../lib/engines'
import { milesOf, milesShown, typedMiles } from '../lib/typedMiles'
import { calendarLink } from '../lib/calendar'
import type { FormProps } from './FormSheet'
import { lastWork } from '../lib/history'
import { signFor } from '../lib/currency'
import { typedMoney } from '../lib/typedMoney'
import { fmtDate, num, tr } from '../i18n'
import { similarName } from '../lib/dupes'

/*
 * A date to remember, one screen for add and edit: what, date and/or miles, how it comes back. The rest is behind one line.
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
interface Idea { key: string; label: string; kind: ReminderKind; rule?: Rule; mode: Mode }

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
  // With its vehicle, so the boxes below are filled from both at once.
  const stored = useLiveQuery(async () => { const x = id ? await db.reminders.get(id) : undefined; return x && { x, v: x.vehicleId ? await db.vehicles.get(x.vehicleId) : undefined } }, [id])
  const existing = stored?.x
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).toArray(), [])
  const all = useLiveQuery(() => db.reminders.toArray(), [])
  const [r, setR] = useState<Reminder>(() => ({ ...blankReminder((q.kind as ReminderKind) ?? 'other', q.vehicle ?? undefined), ...(q.title ? { title: q.title } : {}) }))
  const [mode, setMode] = useState<Mode>('none')
  const [rule, setRule] = useState<Rule>({ unit: 'years', n: 1, anchor: 'date' })
  const [suggested, setSuggested] = useState<Rule | undefined>()
  const [dateOwn, setDate] = useState<string | undefined>()
  const [milesOwn, setMilesOwn] = useState('')
  // Oil and tyres: when it was last changed. The next date and mileage follow from it until they are typed in.
  const [last, setLast] = useState<{ day?: string; miles: string; jobId?: string; kept?: boolean }>({ miles: '' })
  const [own, setOwn] = useState<{ date?: boolean; miles?: boolean }>({})
  const [picker, setPicker] = useState(false)
  const [more, setMore] = useState(false)
  const [amount, setAmount] = useState('')
  const [problem, setProblem] = useState('')
  // What the sheet showed when it opened, to tell whether the date/mileage or the repeat rule was changed.
  const [initial, setInitial] = useState<{ date?: string; miles: string }>({ miles: '' })
  const [doneOpen, setDoneOpen] = useState(false)
  const [ask, setAsk] = useState<{ all: Reminder; only: Reminder } | null>(null)

  // Fill the screen from the stored reminder once it loads (edit), or from the link's kind (add).
  useEffect(() => {
    if (!existing) { if (!id && q.kind && q.kind !== 'other') pick(chipsFor(undefined).find((c) => c.kind === q.kind), true); return }
    setR(existing)
    setAmount(existing.amount?.toString() ?? ''); if (existing.amount != null || existing.notes || existing.off) setMore(true)
    const ru = ruleOf(existing)
    const ov = existing.only
    if (existing.once) { setMode('none'); setDate(existing.dueDate); setMilesOwn(existing.dueAt?.toString() ?? ''); setInitial({ date: existing.dueDate, miles: existing.dueAt?.toString() ?? '' }) }
    else if (ru.anchor === 'done') {
      setMode('custom'); setRule(ru)
      // On an engine that went in since: counted from that engine's own miles.
      const fresh = !ov && newEngine(existing, stored.v) ? dueOf(existing, stored.v) : undefined
      const d0 = fresh ? fresh.date : ov ? ov.date : existing.lastDoneAt && ru.n ? addRule(dayOf(existing.lastDoneAt), ru) : undefined
      const m0 = fresh ? (fresh.at?.toString() ?? '') : ov ? (ov.at?.toString() ?? '') : existing.lastDoneReading != null && existing.every ? String(existing.lastDoneReading + existing.every) : ''
      setDate(d0); setMilesOwn(m0); setInitial({ date: d0, miles: m0 })
    } else {
      setMode(!existing.everyDays && (!existing.everyMonths || existing.everyMonths === 12) ? 'year' : 'custom'); setRule(ru)
      const d0 = ov ? ov.date : existing.dueDate, m0 = (ov ? ov.at : existing.dueAt)?.toString() ?? ''
      setDate(d0); setMilesOwn(m0); setInitial({ date: d0, miles: m0 })
    }
  }, [stored]) // eslint-disable-line react-hooks/exhaustive-deps

  // What was picked from More, if anything.
  const [idea, setIdea] = useState<MoreItem>()
  const [moreList, setMoreList] = useState(false)
  // Filled from Service history, when it's there.
  // The tyre check is just a monthly look: no "last done", its next date is a month from today.
  const tyreCheck = !id && r.kind === 'service' && (r.title.trim() === tr('Tyre check') || !!idea?.key.endsWith('tyres'))
  const oil = !id && r.title.trim().toLowerCase() === tr('Oil change').toLowerCase()
  const asked = !id && r.kind === 'service' && !tyreCheck ? (oil || idea?.key.replace(/^b-/, '').startsWith('oil') ? 'oil' : idea ? r.title : undefined) : undefined
  useEffect(() => {
    if (!asked) { setLast({ miles: '' }); return }
    let on = true
    void (r.vehicleId ? lastWork(r.vehicleId, asked) : Promise.resolve(undefined)).then((x) => { if (on) setLast(x ? { day: x.day, miles: x.reading != null ? String(x.reading) : '', jobId: x.jobId, kept: true } : { miles: '' }) })
    return () => { on = false }
  }, [asked, r.vehicleId])

  if (id && existing === undefined) return null
  const set = (patch: Partial<Reminder>) => { guard.touch(); setR((x) => ({ ...x, ...patch })) }
  const v = vehicles?.find((x) => x.id === r.vehicleId)
  const du = v?.unit === 'km' ? 'km' : 'mi'
  const chips = chipsFor(v)

  if (r.kind === 'mileage') return <MileageForm r={r} set={set} save={() => void persist(r)} />

  function chipsFor(veh?: Vehicle): Idea[] {
    const ps = veh ? presetsFor(veh) : []
    const pr = (key: string) => ps.find((p) => p.key === key || p.key === `b-${key}`)
    const oil = pr('oil')
    const dist = (p?: { miles?: number; km?: number }) => (veh?.unit === 'km' ? p?.km : p?.miles)
    const months = (m?: number): Pick<Rule, 'n' | 'unit'> => (m && m % 12 === 0 ? { n: m / 12, unit: 'years' } : { n: m, unit: 'months' })
    return [
      { key: 'oil', label: tr('Oil change'), kind: 'service', mode: 'suggested', rule: { dist: dist(oil) ?? (veh?.unit === 'km' ? 16000 : 10000), ...months(oil?.months ?? 12), anchor: 'done' } },
      { key: 'mot', label: tr('MOT'), kind: 'mot', mode: 'year' },
      { key: 'tax', label: tr('Tax'), kind: 'tax', mode: 'year' },
      { key: 'insurance', label: tr('Insurance'), kind: 'insurance', mode: 'year' },
      { key: 'tyres', label: tr('Tyre check'), kind: 'service', mode: 'suggested', rule: { n: 1, unit: 'months', anchor: 'done' } },
    ]
  }
  /** `quiet` = the form opened with it: nothing was changed yet. */
  function pick(c?: Idea, quiet?: boolean) {
    if (!c) return
    if (!quiet) guard.touch()
    setIdea(undefined)
    setR((x) => ({ ...x, kind: c.kind, title: c.label, payment: c.kind === 'tax' || c.kind === 'insurance' ? (x.payment ?? 'monthly') : undefined }))
    setMode(c.mode); setSuggested(c.rule)
    if (c.rule) {
      setRule(c.rule)
      setOwn({})
    } else { setRule({ unit: 'years', n: 1, anchor: 'date' }); setMilesOwn('') }
  }
  function pickMore(p: MoreItem) {
    setMoreList(false)
    const ru: Rule = { dist: p.dist, ...(p.months && p.months % 12 === 0 ? { n: p.months / 12, unit: 'years' as const } : { n: p.months, unit: p.months ? 'months' as const : 'years' as const }), anchor: 'done' }
    pick({ key: p.key, label: p.title, kind: 'service', mode: 'suggested', rule: ru })
    setIdea(p)
  }
  const chipOn = (c: Idea) => r.title.trim().toLowerCase() === c.label.toLowerCase()

  // The rule actually in force for the chosen Repeat option.
  const asks = !!asked
  const live: Rule | undefined = mode === 'none' ? undefined : mode === 'year' ? { n: 1, unit: 'years', anchor: asks ? 'done' : 'date' } : mode === 'suggested' ? suggested : rule
  // A changed engine that this wasn't done to yet: it counts that engine's own miles, from the day it went in.
  const fresh = asks && live?.anchor === 'done' && live.dist ? newEngine({ ...r, kind: 'service', once: undefined, dueDate: undefined, counted: undefined, lastDoneAt: last.day }, v) : undefined
  // Worked out from the last change (or from today), until a next date or mileage is typed in.
  const auto = (asks || tyreCheck) && live?.anchor === 'done' ? (() => {
    if (fresh) return { date: live.n ? addRule(fresh.day, live) : undefined, miles: String(firstDueAfterSwap(fresh, live.dist!)) }
    const day = live.n ? addRule((asks ? last.day : undefined) ?? todayDay(), live) : undefined
    const from = last.miles ? milesOf(last.miles) : last.day ? undefined : v?.mileage
    return { date: day, miles: live.dist && from != null ? String(from + live.dist) : '' }
  })() : undefined
  const date = auto && !own.date ? auto.date : dateOwn
  const miles = auto && !own.miles ? auto.miles : milesOwn
  const ruleText = (ru: Rule) => {
    const parts: string[] = []
    if (ru.anchor === 'done' && ru.dist) parts.push(`${num(ru.dist)} ${du === 'km' ? 'km' : tr('miles')}`)
    if (ru.n) parts.push(tr(ru.unit === 'years' ? '{n} year' : ru.unit === 'months' ? '{n} month' : ru.unit === 'weeks' ? '{n} week' : '{n} day', { n: ru.n }))
    return parts.join(tr(' or '))
  }
  const milesN = milesOf(miles) || undefined
  const dayText = (d: string) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' })
  const twin = !id && r.title.trim().length > 1 ? all?.find((x) => x.vehicleId === r.vehicleId && similarName(x.title, r.title)) : undefined

  function build(): Reminder | string {
    // "MOT" typed by hand is the same as its button.
    const same = !id && r.kind === 'other' ? chips.find((c) => chipOn(c) && fixedKinds.includes(c.kind)) : undefined
    const base: Reminder = { ...r, kind: same?.kind ?? r.kind, title: r.title.trim(), notes: r.notes?.trim() || undefined, updatedAt: now() }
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
    if (fresh) {
      const reading = milesOf(last.miles)
      Object.assign(out, { lastDoneAt: last.day, lastDoneReading: reading, counted: undefined })
      if (last.day && (!last.kept || last.jobId)) out.history = [{ at: last.day, reading, jobId: last.jobId }]
      if (date !== auto!.date || String(milesN ?? '') !== auto!.miles) out.only = { date, at: milesN }
      return out
    }
    if (asks && (last.day || last.miles)) {
      const reading = milesOf(last.miles)
      out.lastDoneAt = last.day; out.lastDoneReading = reading
      // Its first history line, unless that work is already a line of its own.
      if (last.day && (!last.kept || last.jobId)) out.history = [{ at: last.day, reading, jobId: last.jobId }]
      const rule0 = nextAfter(out, { at: last.day ?? todayDay(), reading })
      // Only the mileage is known: the date shown has to be saved too, there is nothing to work it out from later.
      if ((live.n ? !last.day || date !== rule0?.date : !!date) || (live.dist ? milesN !== rule0?.reading : !!milesN)) out.only = { date, at: milesN }
      return out
    }
    if (out.lastDoneAt !== r.lastDoneAt || out.lastDoneReading !== r.lastDoneReading) {
      // That start is worked out, not a real change; keep the real one in the history.
      const real = lastTime(r)
      if (id && real && !r.history?.some((h) => dayOf(h.at) === real.at)) out.history = [...(r.history ?? []), real]
      out.counted = true
    }
    // A new one counts from today, or from what was typed: that is a start, not a change that was made.
    if (!id) out.counted = true
    out.lastDoneAt = date && live.n ? addRule(date, live, -1) : (r.lastDoneAt ?? todayDay())
    out.lastDoneReading = milesN && live.dist ? milesN - live.dist : (r.lastDoneReading ?? v?.mileage)
    // Typed in by hand for an engine that went in since: count from this, not from the swap.
    const swap = newEngine(out, v)
    if (id && swap) out.lastDoneAt = swap.day
    return out
  }
  async function persist(x: Reminder) {
    const before = existing
    guard.release()
    // A changed interval from More is remembered for next time.
    if (!id && idea && v && live?.anchor === 'done') {
      const months = live.n && isMonthly(live.unit) ? toMonths(live.n, live.unit) : undefined
      if ((live.dist !== idea.dist || months !== idea.months) && (live.dist || months)) await upsertTemplates([{ key: idea.key, title: idea.title, miles: toMiles(live.dist, v), months, note: idea.note, for: idea.preset?.for ?? (v.kind === 'motorbike' ? 'bike' : 'car') }])
      else if (idea.preset && !idea.mine) x = { ...x, source: presetSource }
    }
    await db.reminders.put(x)
    void syncNotifications()
    done()
    showToast(id ? tr('Saved') : tr('Reminder added'), async () => { await (before ? db.reminders.put(before) : db.reminders.delete(x.id)); void syncNotifications() })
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
        await persist({ ...x, dueDate: ex.dueDate, dueAt: ex.dueAt, lastDoneAt: ex.lastDoneAt, lastDoneReading: ex.lastDoneReading, counted: ex.counted, history: ex.history, only: ex.only })
        return
      }
      if (sameRule && moved) {
        // Same repeat, new date or mileage: ask whether it is just this round or the whole series.
        const only: Reminder = { ...x, dueDate: ex.dueDate, dueAt: ex.dueAt, lastDoneAt: ex.lastDoneAt, lastDoneReading: ex.lastDoneReading, counted: ex.counted, history: ex.history, only: { date: date || undefined, at: milesN } }
        setAsk({ all: { ...x, only: undefined }, only })
        return
      }
    }
    await persist(ex ? { ...x, only: undefined } : x)
  }
  async function remove() {
    const before = existing
    if (!before) return
    guard.release(); done()
    await keepDeleted('reminder', before.title, [{ table: 'reminders', value: before }])
    await db.reminders.delete(before.id)
    void syncNotifications()
    showToast(tr('Deleted'), async () => { await db.reminders.put(before); void syncNotifications() })
  }

  // Picture garage: a date's row opens this sheet, so "it's done" is the first thing in it.
  const dueNow = existing ? dueOf(existing, vehicles?.find((x) => x.id === existing.vehicleId)) : undefined
  const finish = async (f: () => Promise<unknown>, text: string) => {
    const before = existing!
    guard.release(); done(); const undo = await f(); void syncNotifications()
    showToast(text, async () => { if (typeof undo === 'function') await undo(); else await db.reminders.put(before); void syncNotifications() })
  }

  const vehiclePick = (
    <div>
      <PickField label={tr('Vehicle')} value={r.vehicleId ?? ''} onPick={(x) => set({ vehicleId: x || undefined })}
        options={[...(vehicles ?? []).map((x) => ({ value: x.id, label: x.nickname })), { value: '', label: tr('None') }]} />
    </div>
  )
  /** When it is next: a date, a mileage or both. */
  const nextBoxes = (
    <div>
      {/* The MOT, tax and insurance go by date only. */}
      <div className={fixedKinds.includes(r.kind) && !milesN ? '' : 'grid grid-cols-2 gap-2.5'}>
        <FormButton label={!id && live ? tr('Next date') : tr('Date')} onClick={() => setPicker(true)} muted={!date}>{date ? dayText(date) : tr('Pick a date')}</FormButton>
        {!(fixedKinds.includes(r.kind) && !milesN) && <FormField label={du === 'km' ? tr('Or at km') : tr('Or at miles')}><input className="box tabular" inputMode="numeric" value={milesShown(miles)} onChange={(e) => { guard.touch(); setProblem(''); setMilesOwn(typedMiles(e.target.value)); setOwn((o) => ({ ...o, miles: true })) }} /></FormField>}
      </div>
      {fresh ? <p className="text-sm text-muted mt-1.5">{tr("Counting from the engine's {x}", { x: `${num(fresh.engineHad)} ${du === 'km' ? 'km' : tr('miles')}` })}</p>
        : asks && live && !last.day && !last.miles && <p className="text-sm text-muted mt-1.5">{tr('Counting from today')}</p>}
      {date && milesN && <p className="text-sm text-muted mt-1.5">{tr('Whichever comes first.')}</p>}
      {date && live?.anchor !== 'done' && <a className="link-btn mt-1" target="_blank" rel="noreferrer" href={calendarLink([r.title.trim() || tr('Date'), v?.nickname].filter(Boolean).join(', '), date, mode === 'year')}><Icon name="event" size={20} />{tr('Put it in Google Calendar')}</a>}
    </div>
  )
  const options: { value: Mode; label: string }[] = [
    { value: 'none', label: tr('Just once') },
    { value: 'year', label: tr('Every year') },
    ...(suggested ? [{ value: 'suggested' as Mode, label: ruleText(suggested) }] : []),
    { value: 'custom', label: tr('Something else') },
  ]
  /** By the engine or by the display: the next miles follow, unless they were moved by hand. */
  function changeBy(by: 'engine' | 'display') {
    set({ by })
    if (!existing || existing.only || miles.trim() !== initial.miles.trim()) return
    const next = dueOf({ ...existing, by }, v), at = { date: next.date, miles: next.at?.toString() ?? '' }
    setDate(at.date); setMilesOwn(at.miles); setInitial(at)
  }
  const pays = r.kind === 'tax' || r.kind === 'insurance'
  const toRepeat = (m: Mode) => { guard.touch(); if (m === 'custom') { if (suggested && mode === 'suggested') setRule(suggested); else setRule((x) => ({ ...x, anchor: fixedKinds.includes(r.kind) || (existing && !existing.once && !afterDone(existing)) ? 'date' : 'done' })) } setMode(m) }

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5 pb-2">
      {existing && !existing.off && (
        <div className="flex flex-wrap gap-2">
          {dueNow?.state === 'unknown'
            ? <button type="button" className="choice !flex-auto whitespace-nowrap" onClick={() => void finish(() => startToday(existing, v), tr('Saved'))}>{tr('Count from today')}</button>
            : <button type="button" className="gdock-btn !min-h-12 !gap-2 !text-base !flex-auto whitespace-nowrap" onClick={() => setDoneOpen(true)}><Icon name="check" size={20} />{tr('Mark done')}</button>}
          {(dueNow?.state === 'soon' || dueNow?.state === 'overdue') && <button type="button" className="choice !flex-auto whitespace-nowrap" onClick={() => void finish(() => snooze(existing, 7), tr('Saved'))}>{tr('Put off for a week')}</button>}
          <DoneDialog open={doneOpen} r={existing} v={v} onClose={() => setDoneOpen(false)} onSave={(o) => { setDoneOpen(false); void finish(() => markDone(existing, v, o), tr('Saved')) }} />
        </div>
      )}
      <div className="flex flex-col gap-2">
        <FormField label={tr('What')}><GrowBox className="box" value={r.title} placeholder={tr('e.g. Oil change')} onChange={(e) => { setProblem(''); set({ title: e.target.value }) }} /></FormField>
        {!id && <div className="flex flex-wrap gap-2">
          {chips.map((c) => <Chip key={c.key} on={chipOn(c)} onClick={() => pick(c)}>{c.label}</Chip>)}
          {v && <button type="button" className="link-btn !px-3" onClick={() => setMoreList(true)}>{tr('More')}</button>}
        </div>}
        {idea?.note && r.title === idea.title && <p className="text-sm text-muted">{idea.note}</p>}
      </div>
      {!id && v && <MoreReminders open={moreList} v={v} have={all ?? []} onClose={() => setMoreList(false)} onPick={pickMore}
        onAdded={(x) => { guard.release(); done(); setTimeout(() => openReminder(x.id), 150) }} />}

      {twin && <p role="status">{tr('You already have {x}.', { x: twin.title })} <button type="button" className="link-btn" onClick={() => { guard.release(); done(); setTimeout(() => openReminder(twin.id), 150) }}>{tr('Open that one')}</button></p>}

      {!id && !q.vehicle && vehiclePick}

      {asks && <div className="grid grid-cols-2 gap-2.5">
        <DateField label={tr('Last changed')} value={last.day} placeholder={tr('Optional')} max={todayDay()} quick={backChips()} clearable onChange={(d) => { guard.touch(); setLast({ day: d, miles: last.miles }) }} />
        {v && <FormField label={du === 'km' ? tr('At km') : tr('At mileage')}><input className="box tabular" inputMode="numeric" placeholder={tr('Optional')} value={milesShown(last.miles)} onChange={(e) => { guard.touch(); setLast({ day: last.day, miles: typedMiles(e.target.value) }) }} /></FormField>}
      </div>}

      {id && nextBoxes}

      <div>
        <PickField<Mode> label={tr('Comes back')} value={mode} options={options} onPick={toRepeat} />
        {mode === 'custom' && <CustomRepeat rule={rule} du={v && !fixedKinds.includes(r.kind) ? du : undefined} onChange={(x) => { guard.touch(); setRule(x) }} />}
      </div>

      {!id && nextBoxes}

      {v?.engines?.length && (r.kind === 'service' || r.kind === 'other') && live?.anchor === 'done' && live.dist ? <div>
        <span className="block text-sm text-muted mb-1">{tr('Counts by')}</span>
        <ToggleButton label={tr('Counts by')} value={byEngine(r, v) ? 'engine' : 'display'} onChange={changeBy} options={[{ value: 'engine', label: tr('this engine') }, { value: 'display', label: tr('the display') }]} />
      </div> : null}

      <button type="button" className="link-btn self-start" aria-expanded={more} onClick={() => setMore(!more)}>{more ? tr('Fewer options') : tr('Add notes or an earlier reminder')}</button>
      {more && <>
        {id && !q.vehicle && vehiclePick}
        <AlertChoices r={r} du={du} showDistance={!!(milesN || live?.dist)} onChange={set} />
        {pays && <Choices<Payment> label={tr('How you pay')} value={r.payment} onChange={(x) => set({ payment: x })} options={[{ value: 'one-off', label: tr('All at once') }, { value: 'monthly', label: tr('Monthly') }]} />}
        <div className={pays ? 'grid grid-cols-2 gap-2.5' : ''}>
          {pays && <FormField label={`${r.payment === 'monthly' ? tr('Per month') : tr('Cost')} (${signFor(v)})`}>
            <input className="box tabular" inputMode="decimal" placeholder={tr('Optional')} value={amount} onChange={(e) => { const t = typedMoney(e.target.value); setAmount(t); set({ amount: t && Number(t) >= 0 ? Number(t) : undefined }) }} />
          </FormField>}
          <FormField label={tr('Notes')}><textarea className="box" rows={pays ? 1 : 2} placeholder={tr('Optional')} value={r.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></FormField>
        </div>
        {pays && r.payment === 'monthly' && <p className="text-sm text-muted">{tr('Monthly costs count in Spending each month.')}</p>}
        {id && <label className="flex items-center gap-3 min-h-12"><input type="checkbox" className="checkbox" checked={!!r.off} onChange={(e) => set({ off: e.target.checked || undefined })} />{tr('Not needed for now')}</label>}
      </>}

      <div className="flex flex-col gap-2">
        {problem && <p role="status" className="text-[15px] text-warning">{problem}</p>}
        <SaveButton disabled={typeof build() === 'string'} />
        {id && <button type="button" className="link-btn self-start !text-error" onClick={() => void remove()}><Icon name="trash" size={20} />{tr('Delete')}</button>}
      </div>

      <Sheet open={!!ask} title={tr('Change which one?')} onClose={() => setAsk(null)}>
        <div className="flex flex-col gap-2.5">
          <button type="button" className="btn btn-primary w-full !rounded-[10px]" onClick={() => { const x = ask?.only; setAsk(null); if (x) void persist(x) }}>{tr('Only this one')}</button>
          <button type="button" className="choice w-full !min-h-12" onClick={() => { const x = ask?.all; setAsk(null); if (x) void persist(x) }}>{tr('This one and all later ones')}</button>
          {(date || milesN) && <p className="text-[15px] text-muted">{tr('This {x} moves to {date}.', { x: r.title.trim(), date: [date && dayText(date), milesN && `${num(milesN)} ${du === 'km' ? 'km' : tr('miles')}`].filter(Boolean).join(tr(' or ')) })}</p>}
        </div>
      </Sheet>
      <DatePickerSheet open={picker} title={tr('Due date')} value={date} quick={aheadChips()} onPick={(d) => { guard.touch(); setDate(d); setOwn((o) => ({ ...o, date: true })); setProblem('') }} onClose={() => setPicker(false)} />
    </form>
  )
}

/** Every {number} {days, weeks, months, years}, a distance, or both (R10). `du` = the vehicle's unit when a distance makes sense. */
function CustomRepeat({ rule, du, onChange }: { rule: Rule; du?: string; onChange: (r: Rule) => void }) {
  const set = (p: Partial<Rule>) => onChange({ ...rule, ...p })
  const units: Record<Unit, string> = { days: tr('days'), weeks: tr('weeks'), months: tr('months'), years: tr('years') }
  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <FormField label={tr('Every')}><input className="box tabular" inputMode="numeric" value={rule.n?.toString() ?? ''} onChange={(e) => set({ n: n0(e.target.value) })} /></FormField>
        <PickField<Unit> label={tr('Unit')} value={rule.unit} onPick={(unit) => set({ unit })} options={(Object.keys(units) as Unit[]).map((u) => ({ value: u, label: units[u] }))} />
      </div>
      {du && <FormField label={tr('Or every ({u})', { u: du === 'km' ? 'km' : tr('miles') })}><input className="box tabular" inputMode="numeric" placeholder={tr('Optional')} value={rule.dist ? num(rule.dist) : ''} onChange={(e) => { const dist = n0(e.target.value); set({ dist, ...(dist ? { anchor: 'done' as const } : {}) }) }} /></FormField>}
    </div>
  )
}

/** How early it turns amber: a time, and a distance when miles count (R11). */
function AlertChoices({ r, du, showDistance, onChange }: { r: Reminder; du: string; showDistance: boolean; onChange: (p: Partial<Reminder>) => void }) {
  const days = [...new Set([0, 7, 14, 30, r.remindDays])].sort((a, b) => a - b)
  const dayLabel = (d: number) => (d === 0 ? tr('On the day') : d % 7 === 0 ? tr('{n} week', { n: d / 7 }) : tr('{n} day', { n: d }))
  const usual = du === 'km' ? 800 : 500
  const dists = [...new Set([...(du === 'km' ? [160, 800, 1600] : [100, 500, 1000]), r.remindDistance ?? usual])].sort((a, b) => a - b)
  return (
    <div className={showDistance ? 'grid grid-cols-2 gap-2.5' : ''}>
      <PickField label={tr('Tell me early')} value={String(r.remindDays)} onPick={(x) => onChange({ remindDays: Number(x) })} options={days.map((d) => ({ value: String(d), label: dayLabel(d) }))} />
      {showDistance && <PickField label={tr('Or')} value={String(r.remindDistance ?? usual)} onPick={(x) => onChange({ remindDistance: Number(x) })} options={dists.map((d) => ({ value: String(d), label: `${num(d)} ${du === 'km' ? 'km' : tr('miles')}` }))} />}
    </div>
  )
}

/** The "update the mileage" nudge keeps its own small form. */
function MileageForm({ r, set, save }: { r: Reminder; set: (p: Partial<Reminder>) => void; save: () => void }) {
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="flex flex-col gap-4 pb-2">
      <FormField label={tr('Ask me to update the mileage every … days')} hint={tr('So oil and service dates stay right.')}>
        <input className="box tabular" inputMode="numeric" value={r.everyDays?.toString() ?? '14'} onChange={(e) => set({ everyDays: n0(e.target.value) })} />
      </FormField>
      <SaveButton />
    </form>
  )
}
