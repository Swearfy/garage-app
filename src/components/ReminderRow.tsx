import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Tool, type Vehicle } from '../db'
import { flagTitle, openFlags } from '../lib/flags'
import { bigJump, freshMiles, isOlder, isService, nextAfter, stockFor, todayDay, type DoneInfo, type NextDue, type Reminder } from '../lib/reminders'
import { matches, parseQuery } from '../lib/search'
import { amountText, tracked } from '../lib/stuff'
import { numberWords } from '../lib/fits'
import { partsFor } from '../lib/parts'
import { DateField, aheadChips, backChips } from './DatePicker'
import { Sheet } from './inplace'
import { AddButton, FormField, NoteRow, SaveButton } from './note'
import { typedMoney } from '../lib/typedMoney'
import { signFor } from '../lib/currency'
import { num, tr } from '../i18n'
import { milesOf, milesShown, typedMiles } from '../lib/typedMiles'
import { GrowBox } from './GrowBox'

/** What the vehicle's parts list says, else for counted things: one. Engine oil in litres: what the vehicle takes. Not known: empty, rather than the whole can. */
const usual = (t: Tool, v?: Vehicle, need?: number) => {
  if (need != null) return String(Math.min(t.amount!, need))
  if (!t.unit || t.unit === 'pcs') return String(Math.min(t.amount!, 1))
  const takes = /^l/i.test(t.unit) && parseFloat(v?.specs?.oilCapacity?.value?.replace(',', '.') ?? '')
  return takes ? String(Math.min(t.amount!, takes)) : ''
}
/** What was typed over the worked-out next date and mileage. */
export interface Mine { date?: string; reading?: string }
export function nextOf(r: Reminder, done: { at: string; reading?: number }, mine: Mine = {}): NextDue | undefined {
  const rule = done.at ? nextAfter(r, done) : undefined
  return r.once ? undefined : { date: mine.date ?? rule?.date, reading: mine.reading == null ? rule?.reading : milesOf(mine.reading) }
}
/** The next date and mileage as boxes: they follow what was done until you change them. Nothing for a reminder that doesn't repeat. */
export function NextFields({ r, v, done, mine, onChange }: { r: Reminder; v?: Vehicle; done: { at: string; reading?: number }; mine: Mine; onChange: (m: Mine) => void }) {
  // Something newer is on record, so this one changes nothing ahead.
  if (r.once || isOlder(r, done)) return null
  const next = nextOf(r, done, mine), km = v?.unit === 'km'
  const showDate = r.kind !== 'service' || !!(r.everyMonths || r.everyDays), showMiles = r.every != null
  if (!showDate && !showMiles) return null
  return (
    <div>
      <div className={showDate && showMiles ? 'grid grid-cols-2 gap-2.5' : ''}>
        {showDate && <DateField label={r.kind === 'mot' ? tr('Next MOT') : r.kind === 'tax' || r.kind === 'insurance' ? tr('New end date') : tr('Next date')} value={next?.date} quick={aheadChips()} onChange={(d) => { if (d) onChange({ ...mine, date: d }) }} />}
        {showMiles && <FormField label={showDate ? (km ? tr('Or at km') : tr('Or at miles')) : km ? tr('Next at km') : tr('Next at mileage')}><input className="box tabular" inputMode="numeric" value={mine.reading != null ? milesShown(mine.reading) : next?.reading != null ? num(next.reading) : ''} onChange={(e) => onChange({ ...mine, reading: typedMiles(e.target.value) })} /></FormField>}
      </div>
      {r.kind === 'mot' && <p className="text-sm text-muted mt-2">{tr('Check it against the new certificate.')}</p>}
    </div>
  )
}

/**
 * Mark as done (R6): when, at what mileage, what it cost, and when it is next. The next date and mileage follow the
 * boxes above until you change them yourself. `askDate`: starts without a date, for something done a while ago.
 */
export function DoneDialog({ open, r, v, askDate, onClose, onSave }: { open: boolean; r: Reminder; v?: Vehicle; askDate?: boolean; onClose: () => void; onSave: (o: DoneInfo) => void }) {
  const [day, setDay] = useState(''), [miles, setMiles] = useState(''), [cost, setCost] = useState('')
  const [mine, setMine] = useState<Mine>({}), [typed, setTyped] = useState(false), [fixed, setFixed] = useState<string[]>([])
  useEffect(() => {
    if (open) { setDay(askDate ? '' : todayDay()); setMiles(askDate ? '' : freshMiles(v)); setUsed({}); setNotes(['']); setFind(null); setCost(''); setMine({}); setTyped(false); setFixed([]) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const noted = useLiveQuery(async () => (open && v && isService(r) ? (await openFlags(v.id)).filter((f) => f.when === 'next') : []), [open, r.id, v?.id])
  const [used, setUsed] = useState<Record<string, string>>({}), [notes, setNotes] = useState<string[]>(['']), [find, setFind] = useState<string | null>(null)
  const tools = useLiveQuery(async () => {
    const all = open ? await db.tools.toArray() : []
    return isService(r) || (v && partsFor(v, r.title, all).length) ? all.filter((t) => t.state === 'owned' && tracked(t) && t.amount! > 0) : []
  }, [open, r.id, v?.id])
  // A group on the parts list with this reminder's name says exactly what it takes; without one, a guess by the words.
  const parts = v ? partsFor(v, r.title, tools ?? []) : [], needs = (t: Tool) => parts.find((p) => p.item.id === t.id)?.need
  const found = parts.length ? parts.map((p) => p.item) : stockFor(r, tools ?? []), stock = [...found, ...(tools ?? []).filter((t) => t.id in used && !found.includes(t))]
  const others = find ? (tools ?? []).filter((t) => !stock.includes(t) && matches(parseQuery(find), t.name, t.ownedDetail, numberWords(t))).slice(0, 5) : []
  const reading = milesOf(miles)
  const lower = day === todayDay() && reading != null && v?.mileage != null && reading < v.mileage
  const jump = bigJump(v, reading, day || undefined)
  // The button is never grey without a reason next to it.
  const missing = stock.find((t) => t.id in used && !Number(used[t.id]))
  const why = !day ? tr('Pick the date first.') : missing ? tr('Fill in how much {x} you used, or untick it.', { x: missing.name }) : ''
  const paper = r.kind === 'tax' || r.kind === 'insurance'
  return (
    <Sheet open={open} title={v ? `${v.nickname}, ${r.title}` : r.title} onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={(e) => {
        e.preventDefault(); e.stopPropagation()
        if (day) onSave({ at: day, reading, cost: Number(cost) > 0 ? Number(cost) : undefined, next: nextOf(r, { at: day, reading }, mine), fixed,
          used: Object.entries(used).flatMap(([id, x]) => (Number(x) > 0 ? [{ id, amount: Number(x) }] : [])), notes: r.kind === 'mot' ? notes.map((x) => x.trim()).filter(Boolean) : [] })
      }}>
        <div className={v ? 'grid grid-cols-2 gap-2.5' : ''}>
          <DateField label={tr('Date')} value={day || undefined} max={todayDay()} quick={backChips()} onChange={(d) => { if (!d) return; setDay(d); if (!typed) setMiles(d === todayDay() ? freshMiles(v) : '') }} />
          {v && <FormField label={v.unit === 'km' ? tr('Km') : tr('Mileage')}><input className="box tabular" inputMode="numeric" placeholder={v.mileage != null && !freshMiles(v) ? tr('Last: {x}', { x: num(v.mileage) }) : tr('Optional')} value={milesShown(miles)} onChange={(e) => { setTyped(true); setMiles(typedMiles(e.target.value)) }} /></FormField>}
        </div>
        {lower && <p role="status" className="text-[15px] text-warning">{tr('That is lower than last time ({x}).', { x: num(v!.mileage!) })}</p>}
        {!lower && jump && <p role="status" className="text-[15px] text-warning">{tr('{x} more than last time. Is that right?', { x: num(jump) })}</p>}
        {!!v && r.every != null && !miles && <p className="text-sm text-muted">{v.unit === 'km' ? tr('Km: needed to work out the next one') : tr('Mileage: needed to work out the next one')}</p>}
        {!(paper && r.payment === 'monthly') && <FormField label={tr('What it cost ({c})', { c: signFor(v) })}>
          <input className="box tabular" inputMode="decimal" placeholder={tr('Optional')} value={cost} onChange={(e) => setCost(typedMoney(e.target.value))} /></FormField>}
        <NextFields r={r} v={v} done={{ at: day, reading }} mine={mine} onChange={setMine} />
        {r.kind === 'mot' && v && <div role="group" aria-label={tr('Advisories')} className="flex flex-col gap-2">
          <span className="block text-sm text-muted -mb-1">{tr('Advisories')}</span>
          {notes.map((x, i) => <GrowBox key={i} className="box" onEnter={() => { if (x.trim() && i === notes.length - 1) setNotes([...notes, '']) }} autoFocus={i > 0} aria-label={`${tr('Advisories')} ${i + 1}`} placeholder={tr('Optional')} value={x} onChange={(e) => setNotes(notes.map((o, k) => (k === i ? e.target.value : o)))} />)}
          {notes.at(-1)!.trim() && <AddButton onClick={() => setNotes([...notes, ''])}>{tr('Another')}</AddButton>}
          {notes.some((x) => x.trim()) && <p className="text-sm text-muted">{tr('Each one is saved as an issue for the next service.')}</p>}
        </div>}
        {!!tools?.length && <div role="group" aria-label={tr('Used from your inventory')}>
          <span className="block text-sm text-muted mb-1">{tr('Used from your inventory')}</span>
          <ul className="flex flex-col gap-2">{stock.map((t) => <li key={t.id} className="flex items-center gap-3">
            <label className="flex-1 min-w-0 flex items-center gap-3 min-h-12 cursor-pointer">
              <input type="checkbox" className="checkbox" checked={t.id in used} onChange={(e) => setUsed(e.target.checked ? { ...used, [t.id]: usual(t, v, needs(t)) } : Object.fromEntries(Object.entries(used).filter(([id]) => id !== t.id)))} />
              <span className="flex-1 min-w-0 break-words leading-snug">{t.name}<span className="block text-sm text-muted">{[t.where, t.id in used ? tr('{x}, leaves {y}', { x: amountText(t.amount!, t.unit), y: amountText(Math.max(0, t.amount! - (Number(used[t.id]) || 0)), t.unit) }) : amountText(t.amount!, t.unit)].filter(Boolean).join(', ')}</span></span></label>
            {t.id in used && <input className="box tabular !w-20 shrink-0" inputMode="decimal" placeholder={t.unit ?? ''} autoFocus={!used[t.id]} aria-label={tr('How much of {x}', { x: t.name })} value={used[t.id]} onChange={(e) => setUsed({ ...used, [t.id]: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })} />}
          </li>)}</ul>
          {find == null ? <AddButton onClick={() => setFind('')}>{tr('Another item')}</AddButton> : <>
            <input autoFocus type="search" className="box mt-2" aria-label={tr('Another item')} placeholder={tr('Search')} value={find} onChange={(e) => setFind(e.target.value)} />
            <ul>{others.map((t) => <li key={t.id}><NoteRow title={t.name} sub={amountText(t.amount!, t.unit)} onClick={() => { setUsed({ ...used, [t.id]: usual(t, v) }); setFind(null) }} /></li>)}</ul>
            {find.trim() && !others.length && <p className="text-sm text-muted mt-1">{tr('Nothing found.')}</p>}</>}
        </div>}
        {!!noted?.length && <div role="group" aria-label={tr('Noted for this service')}>
          <span className="block text-sm text-muted mb-1">{tr('Noted for this service')}</span>
          <ul className="flex flex-col gap-2">{noted.map((f) => <li key={f.id}><label className="flex items-center gap-3 min-h-11 cursor-pointer">
            <input type="checkbox" className="checkbox" checked={fixed.includes(f.id)} onChange={(e) => setFixed(e.target.checked ? [...fixed, f.id] : fixed.filter((x) => x !== f.id))} />
            <span className="flex-1 min-w-0 break-words">{flagTitle(f)}</span></label></li>)}</ul>
        </div>}
        {why && <p role="status" className="text-[15px] text-warning">{why}</p>}
        <SaveButton disabled={!!why}>{tr('Mark done')}</SaveButton>
      </form>
    </Sheet>
  )
}
