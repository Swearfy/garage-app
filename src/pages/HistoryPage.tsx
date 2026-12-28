import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, today, type Vehicle, dayOf } from '../db'
import { DatePickerSheet, backChips } from '../components/DatePicker'
import { Fact, FactRow } from '../components/Facts'
import { openForm } from '../components/FormSheet'
import { GrowBox } from '../components/GrowBox'
import { Icon } from '../components/Icon'
import { Sheet, showToast } from '../components/inplace'
import { CheckGrid, FilterChips, FilterEnd, ListBar, SortSheet, useSort, type SortOption } from '../components/ListBar'
import { AddButton, FormField, NoteBody, PageHead, SaveButton } from '../components/note'
import { NextFields, nextOf, type Mine } from '../components/ReminderRow'
import { openReminder } from '../components/ReminderSheet'
import { Tap } from '../components/Tap'
import { restartsItself, similarName } from '../lib/dupes'
import { keepDeleted, keepRecord } from '../lib/bin'
import { vehicleCurrency } from '../lib/currency'
import { toggled } from '../lib/kitFilter'
import { amountText } from '../lib/stuff'
import { historyKinds, isRecord, kindOfRow, lastOfEach, loadHistory, syncVehicleMileage, type HistoryKind, type HistoryRow } from '../lib/history'
import { dueOf, freshMiles, isOlder, markDone, recountPatch, remindersForJob } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { milesOf, milesShown, typedMiles } from '../lib/typedMiles'
import { typedMoney } from '../lib/typedMoney'
import { CURRENCIES, fmtDate, locale, moneyOf, num, shortDayFmt, tr, type Currency } from '../i18n'

/**
 * Service history (PAGE-RULES 7, L7): everything done to this vehicle in one table. Search, filter and sort work as in Inventory.
 */
const SHOW = 30
type Sort = 'date' | 'miles' | 'cost' | 'name'
interface HistoryFilter { kinds: HistoryKind[]; years: string[]; last: boolean }
const noFilter: HistoryFilter = { kinds: [], years: [], last: false }
/** Per vehicle, for as long as the app is open: opening a project and coming back keeps them. */
const kept = new Map<string, { q: string; filter: HistoryFilter }>()
const dayYear = shortDayFmt
/** The year only when it isn't this one. */
const tableDay = (d: string) => (d ? fmtDate(d, { day: 'numeric', month: 'short', ...(d.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) }).replace('.', '') : '')
const milesWord = (v: Vehicle) => (v.unit === 'km' ? tr('Km') : tr('Miles'))

/** Opens what a line stands for: its project, issue, engine or expense, or the record itself in a sheet. Render `sheet` once on the page. */
export function useOpenRow(v?: Vehicle): [open: (r: HistoryRow) => void, sheet: ReactNode] {
  const nav = useNavigate(), [record, setRecord] = useState<HistoryRow | null>(null)
  function open(r: HistoryRow) {
    if (r.kind === 'job' && !isRecord(r.job)) nav(`/jobs/${r.job.id}`)
    else if (r.kind === 'fixed') nav(`/garage/${v!.id}/forget/${r.flag.id}`)
    else if (r.kind === 'engine') nav(`/garage/${v!.id}?tab=details&engine=${r.swap.id}`)
    else if (r.kind === 'cost') openForm({ kind: 'cost', id: r.spend.id })
    else if (r.kind === 'typed') openReminder(r.reminderId)
    else setRecord(r)
  }
  return [open, v && <RecordSheet v={v} row={record} onClose={() => setRecord(null)} />]
}

export function HistoryPage() {
  const { id = '' } = useParams()
  const [{ q, filter }, setState] = useState(() => kept.get(id) ?? { q: '', filter: noFilter })
  const change = (x: Partial<{ q: string; filter: HistoryFilter }>) => { const next = { q, filter, ...x }; kept.set(id, next); setState(next) }
  const setFilter = (x: Partial<HistoryFilter>) => change({ filter: { ...filter, ...x } })
  const sort = useSort<Sort, 'year' | 'none'>('history', 'date', 'none')
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<'work' | 'filter' | 'sort' | null>(null)
  const data = useLiveQuery(() => loadHistory(id), [id])
  const [tap, sheet] = useOpenRow(data?.v)
  // Spending links to one record: ?record=<key>.
  const [params, setParams] = useSearchParams(), asked = params.get('record')
  useEffect(() => {
    const row = asked && data?.rows.find((r) => r.key === asked)
    if (!row) return
    setParams({}, { replace: true }); tap(row)
  }, [asked, !data]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return null
  if (!data.v) return <PageHead title={tr('Vehicle not found')} back="/" />
  const { v, rows } = data, cur = vehicleCurrency(v), money = (n: number) => moneyOf(n, cur)

  const last = new Set(lastOfEach(data)), base = filter.last ? [...last] : rows
  const words = q.trim().toLocaleLowerCase(locale()).split(/\s+/).filter(Boolean)
  const found = base.filter((r) => {
    const kind = kindOfRow(r), text = `${r.title} ${historyKinds[kind]} ${r.kind === 'done' ? (r.entry.items ?? []).map((x) => x.name).join(' ') : ''}`.toLocaleLowerCase(locale())
    // Mileage readings show only when asked for.
    return (filter.kinds.length ? filter.kinds.includes(kind) : kind !== 'miles') && (!filter.years.length || filter.years.includes(r.day.slice(0, 4))) && words.every((w) => text.includes(w))
  })
  const value: Record<Sort, (r: HistoryRow) => string | number | undefined> = { date: (r) => r.day, miles: (r) => r.reading, cost: (r) => r.cost, name: (r) => r.title }
  const dir = (sort.by === 'name' ? 1 : -1) * (sort.turned ? -1 : 1)
  const byDate = (a: HistoryRow, b: HistoryRow) => b.day.localeCompare(a.day) || b.added.localeCompare(a.added)
  const sorted = [...found].sort((a, b) => {
    const x = value[sort.by](a), y = value[sort.by](b)
    if (x == null || y == null) return Number(x == null) - Number(y == null) || byDate(a, b)
    return dir * (typeof x === 'string' ? x.localeCompare(y as string, locale(), { sensitivity: 'base' }) : x - (y as number)) || byDate(a, b)
  })
  const total = (list: HistoryRow[]) => list.reduce((s, r) => s + (r.cost ?? 0), 0)
  const shown = all ? sorted : sorted.slice(0, SHOW)
  const groups = sort.group === 'year' ? [...new Set(shown.map((r) => r.day.slice(0, 4)))].sort((a, b) => (sort.by === 'date' && sort.turned ? a.localeCompare(b) : b.localeCompare(a))) : ['']

  const kindName = (k: HistoryKind) => historyKinds[k]
  const kindOptions = (Object.keys(historyKinds) as HistoryKind[]).map((k) => ({ value: k, label: kindName(k), count: base.filter((r) => kindOfRow(r) === k).length })).filter((o) => o.count || filter.kinds.includes(o.value as HistoryKind))
  const years = [...new Set(rows.map((r) => r.day.slice(0, 4)))].sort().reverse().map((y) => ({ value: y, label: y, count: base.filter((r) => r.day.startsWith(y) && (filter.kinds.length ? filter.kinds.includes(kindOfRow(r)) : r.kind !== 'miles')).length }))
  const chips = [
    ...(filter.last ? [{ key: 'last', label: tr('Last done of each'), off: () => setFilter({ last: false }) }] : []),
    ...filter.kinds.map((k) => ({ key: k, label: kindName(k), off: () => setFilter({ kinds: toggled(filter.kinds, k) }) })),
    ...filter.years.map((y) => ({ key: y, label: y, off: () => setFilter({ years: toggled(filter.years, y) }) })),
  ]
  const sorts: SortOption<Sort>[] = [
    { value: 'date', label: tr('Date'), ways: [tr('Newest first'), tr('Oldest first')] }, { value: 'miles', label: milesWord(v), ways: [tr('Highest first'), tr('Lowest first')] },
    { value: 'cost', label: tr('Cost'), ways: [tr('Highest first'), tr('Lowest first')] }, { value: 'name', label: tr('What'), ways: [tr('A to Z'), tr('Z to A')] },
  ]
  const head = (s: Sort, label: string, end = false) => {
    const on = sort.by === s, down = (s === 'name') === sort.turned
    return <button type="button" className={`min-h-11 min-w-0 flex items-center gap-0.5 ${end ? 'justify-end' : ''} ${on ? 'text-primary font-semibold' : ''}`} aria-label={`${tr('Sort by {x}', { x: label })}${on ? `, ${sorts.find((x) => x.value === s)!.ways[sort.turned ? 1 : 0]}` : ''}`} onClick={() => sort.pick(s)}>
      {label}{on && <Icon name="chevron" size={16} className={down ? 'rotate-90' : '-rotate-90'} />}</button>
  }
  // The number columns are as wide as their longest number.
  const wide = (texts: string[], least: number, each: number) => `${Math.max(least, ...texts.map((x) => x.length * each)).toFixed(2)}rem`
  const columns = { '--miles': wide(shown.map((r) => (r.reading != null ? num(r.reading) : '')), 2.7, 0.53), '--cost': wide(shown.map((r) => (r.cost != null ? money(r.cost) : '')), 4.2, 0.55) } as CSSProperties
  const count = base.filter((r) => r.kind !== 'miles' || filter.kinds.includes('miles')).length

  return (
    <>
      <PageHead back={`/garage/${id}?tab=service`} title={tr('Car history')} sub={total(found) > 0 ? tr('{name}, {x} on service and repairs', { name: v.nickname, x: money(total(found)) }) : v.nickname} action={<AddButton onClick={() => setOpen('work')}>{tr('Record')}</AddButton>} />
      <NoteBody>
        {rows.length === 0 ? <p className="text-muted py-4">{tr('Nothing yet. Work you finish and miles you add show up here.')}</p> : <>
          <ListBar q={q} onSearch={(x) => change({ q: x })} filters={chips.length} onFilter={() => setOpen('filter')} sort={sorts.find((s) => s.value === sort.by)!.label} onSort={() => setOpen('sort')} />
          <FilterChips chips={chips} onClear={() => change({ filter: noFilter })} left={tr('{a} of {n}', { a: found.length, n: count })} />
          {found.length === 0 ? <p className="text-muted py-4">{!q.trim() && !chips.length ? tr('No records yet') : tr('Nothing matches')}</p> : <div style={columns} className="@container">
            <div className={`${GRID} note-line text-sm text-muted mt-1`}><span className="contents max-sm:flex max-sm:gap-4 max-sm:min-w-0">{head('date', tr('Date'))}{head('name', tr('What'))}</span><span className="contents @max-[15.5rem]:hidden">{head('miles', milesWord(v), true)}</span>{head('cost', tr('Cost'), true)}</div>
            {groups.map((y) => {
              const mine = y ? shown.filter((r) => r.day.startsWith(y)) : shown, sum = y ? total(found.filter((r) => r.day.startsWith(y))) : 0
              return (
                <section key={y} aria-label={y || undefined}>
                  {y && <h2 className="flex items-center gap-3 min-h-11 mt-2 text-[17px]"><span className="flex-1">{y}</span>{sum > 0 && <span className="font-body font-normal text-sm text-muted tabular">{money(sum)}</span>}</h2>}
                  <ul>{mine.map((r) => (
                    <li key={r.key}><Tap onClick={() => tap(r)} className={`${GRID} note-line w-full min-h-[57px] py-1.5`}>
                      <span className="text-sm text-muted whitespace-nowrap max-sm:hidden">{tableDay(r.day)}</span>
                      <span className="min-w-0"><span className="block font-semibold leading-snug break-words">{r.title}</span><span className="block text-sm leading-snug text-muted"><span className="sm:hidden">{r.day && `${tableDay(r.day)}, `}</span>{kindName(kindOfRow(r))}{r.reading != null && <span className="hidden @max-[15.5rem]:inline tabular">{`, ${num(r.reading)} ${milesWord(v).toLowerCase()}`}</span>}</span></span>
                      <span className="text-sm text-muted text-end tabular @max-[15.5rem]:hidden">{r.reading != null ? num(r.reading) : ''}</span>
                      <span className="text-[15px] text-end tabular">{r.cost != null ? money(r.cost) : ''}</span>
                    </Tap></li>
                  ))}</ul>
                </section>
              )
            })}
            {sorted.length > shown.length && <button type="button" className="link-btn mt-1" onClick={() => setAll(true)}>{tr('Show {n} more', { n: sorted.length - shown.length })}</button>}
          </div>}
        </>}
      </NoteBody>

      <WorkSheet v={v} open={open === 'work'} onClose={() => setOpen(null)} />
      {sheet}
      <Sheet open={open === 'filter'} title={tr('Filter')} onClose={() => setOpen(null)}>
        <CheckGrid title={tr('Kind')} show={8} options={kindOptions} on={filter.kinds} onToggle={(k) => setFilter({ kinds: toggled(filter.kinds, k as HistoryKind) })} />
        <button type="button" role="checkbox" aria-checked={filter.last} className="w-full flex items-center gap-3 min-h-11 py-1 text-start" onClick={() => setFilter({ last: !filter.last })}>
          <span className="tick">{filter.last && <Icon name="check" size={18} />}</span><span className="flex-1 min-w-0 leading-snug">{tr('Last done of each')}</span><span className="text-sm text-muted tabular">{last.size}</span></button>
        <div className="mt-1"><CheckGrid title={tr('Year')} options={years} on={filter.years} onToggle={(y) => setFilter({ years: toggled(filter.years, y) })} /></div>
        <FilterEnd text={tr('Show {n} records', { n: found.length })} onClear={() => change({ filter: noFilter })} onShow={() => setOpen(null)} />
      </Sheet>
      <SortSheet open={open === 'sort'} onClose={() => setOpen(null)} sort={sort} options={sorts} groups={[{ value: 'year', label: tr('Year') }, { value: 'none', label: tr('None') }]} />
    </>
  )
}
/** Date, what, miles, cost. On a phone the date goes under the name, so the name has room. */
const GRID = 'grid items-center gap-x-2.5 grid-cols-[minmax(0,1fr)_var(--miles)_var(--cost)] @max-[15.5rem]:grid-cols-[minmax(0,1fr)_var(--cost)] sm:grid-cols-[6.4rem_minmax(0,1fr)_var(--miles)_var(--cost)]'

const amountTyped = (s: string) => s.replace(',', '.').replace(/[^\d.]/g, '')
const toCost = (s: string) => (s && Number.isFinite(Number(s)) ? Number(s) : undefined)
const signOf = (c: Currency) => CURRENCIES.find((x) => x.value === c)?.label ?? c
const at = (day: string) => (day === today() ? now() : `${day}T12:00:00.000Z`)

/** Date, miles and cost: the same three boxes for adding and changing. */
function Fields({ v, day, setDay, miles, setMiles, needMiles, cost, setCost }: { v: Vehicle; needMiles?: boolean; day: string; setDay: (d: string) => void; miles: string; setMiles: (s: string) => void; cost?: string; setCost?: (s: string) => void }) {
  const [picker, setPicker] = useState(false)
  return (
    <>
      <div className="grid grid-cols-2 gap-x-2.5 gap-y-3">
        <div><span className="block text-sm text-muted mb-1">{tr('Date')}</span>
          <button type="button" className="box" aria-label={`${tr('Date')}: ${dayYear(day)}`} onClick={() => setPicker(true)}><span className="flex items-center justify-between gap-2">{day === today() ? tr('Today') : dayYear(day)}<Icon name="event" size={19} className="text-muted shrink-0 max-[359px]:!hidden" /></span></button></div>
        <FormField label={v.unit === 'km' ? tr('Km') : tr('Mileage')}><input className="box tabular" inputMode="numeric" placeholder={needMiles ? undefined : tr('Optional')} value={milesShown(miles)} onChange={(e) => setMiles(typedMiles(e.target.value))} /></FormField>
        {cost != null && <div className="col-span-2"><FormField label={tr('What it cost ({c})', { c: signOf(vehicleCurrency(v)) })}><input className="box tabular" inputMode="decimal" placeholder={tr('Optional')} value={cost} onChange={(e) => setCost?.(typedMoney(e.target.value))} /></FormField></div>}
      </div>
      <DatePickerSheet open={picker} title={tr('Date')} value={day} clearable={false} max={today()} quick={backChips()} onPick={(d) => { if (d) setDay(d) }} onClose={() => setPicker(false)} />
    </>
  )
}

/** Work done in the past or just now. Only what was done is needed. */
export function WorkSheet({ v, open, onClose }: { v: Vehicle; open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState(''), [day, setDay] = useState(today()), [miles, setMiles] = useState(''), [cost, setCost] = useState('')
  const [mine, setMine] = useState<Mine>({}), [restart, setRestart] = useState(true), [typed, setTyped] = useState(false)
  useEffect(() => { if (open) { setTitle(''); setDay(today()); setMiles(freshMiles(v)); setTyped(false); setCost(''); setMine({}); setRestart(true) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const pickDay = (d: string) => { setDay(d); if (!typed) setMiles(d === today() ? freshMiles(v) : '') }
  // The reminder this is about: the same name first, then one that shares a word such as "oil".
  const r = useLiveQuery(async () => {
    if (title.trim().length < 3) return undefined
    const all = await db.reminders.where('vehicleId').equals(v.id).filter((x) => !x.off && x.kind !== 'mileage').toArray()
    return all.find((x) => similarName(x.title, title)) ?? (await remindersForJob({ title, vehicleId: v.id }))[0]
  }, [title, v.id])
  const same = !!r && restartsItself(r, title)
  useEffect(() => { setRestart(same) }, [r?.id, same])
  const reading = milesOf(miles)
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    if (r && restart) {
      const undo = await markDone(r, v, { at: day, reading, cost: toCost(cost), next: nextOf(r, { at: day, reading }, mine), title: similarName(r.title, title) ? undefined : title.trim() })
      void syncNotifications(); onClose()
      showToast(tr('Saved'), async () => { await undo(); void syncNotifications() })
      return
    }
    const id = newId(), mid = newId(), t = now(), stamp = at(day)
    await db.jobs.add({ id, title: title.trim(), vehicleId: v.id, status: 'Done', doneAt: stamp, doneReading: miles ? reading : typed ? null : undefined, shopCost: toCost(cost), steps: [], toolIds: [], parts: [], createdAt: t, updatedAt: t })
    const fresh = !!miles && milesOf(miles)! !== v.mileage
    if (fresh) { await db.mileage.add({ id: mid, vehicleId: v.id, at: stamp, reading: milesOf(miles)!, unit: v.unit, work: true }); await syncVehicleMileage(v.id); void syncNotifications() }
    onClose()
    showToast(tr('Saved'), async () => { await db.jobs.delete(id); if (fresh) { await db.mileage.delete(mid); await syncVehicleMileage(v.id); void syncNotifications() } })
  }
  return (
    <Sheet open={open} title={tr('Add record')} onClose={onClose}>
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-3">
        <FormField label={tr('What was done?')}><GrowBox autoFocus className="box" placeholder={tr('e.g. Two front tyres')} value={title} onChange={(e) => setTitle(e.target.value)} /></FormField>
        <Fields v={v} day={day} setDay={pickDay} miles={miles} setMiles={(m) => { setTyped(true); setMiles(m) }} cost={cost} setCost={setCost} />
        {miles && day === today() && v.mileage != null && milesOf(miles)! < v.mileage && <p role="status" className="text-[15px] text-warning">{tr('That is lower than last time ({x}).', { x: num(v.mileage) })}</p>}
        {r && !isOlder(r, { at: day }) && <>
          <label className="flex items-center gap-3 min-h-11 cursor-pointer"><input type="checkbox" className="checkbox" checked={restart} onChange={(e) => setRestart(e.target.checked)} />
            <span className="flex-1 min-w-0 break-words">{tr('Restart the {x} reminder', { x: r.title })}</span></label>
          {restart && <NextFields r={r} v={v} done={{ at: day, reading }} mine={mine} onChange={setMine} />}
        </>}
        <SaveButton disabled={!title.trim()} />
      </form>
    </Sheet>
  )
}

/** One record: to read first, with a pencil to correct it, and Delete. A mileage reading, a date that was marked done, or work written down with + Record. */
function RecordSheet({ v, row, onClose }: { v: Vehicle; row: HistoryRow | null; onClose: () => void }) {
  const [day, setDay] = useState(today()), [miles, setMiles] = useState(''), [cost, setCost] = useState('')
  const [used, setUsed] = useState<Record<string, string>>({}), [title, setTitle] = useState(''), [edit, setEdit] = useState(false)
  const items = row?.kind === 'done' ? row.entry.items ?? [] : []
  useEffect(() => { if (row) { setEdit(false); setTitle(row.title); setUsed(Object.fromEntries((row.kind === 'done' ? row.entry.items ?? [] : []).map((x) => [x.id, String(x.amount)]))); setDay(row.day); setMiles(row.reading != null ? String(row.reading) : ''); setCost(row.cost != null ? String(row.cost) : '') } }, [row])
  async function put(remove: boolean) {
    if (!row) return
    let undo: () => Promise<unknown>, text = remove ? tr('Deleted') : tr('Saved')
    if (row.kind === 'miles') {
      const m = (await db.mileage.get(row.entry.id))!
      // The project or record it was written down with says the same number.
      const with_ = remove || !miles ? undefined : await db.jobs.where('vehicleId').equals(v.id).filter((j) => j.doneAt === m.at && j.doneReading != null && j.doneReading === row.reading).first()
      if (remove) { await keepDeleted('mileage', `${num(m.reading)} ${m.unit === 'km' ? 'km' : tr('miles')}`, [{ table: 'mileage', value: m }]); await db.mileage.delete(m.id) }
      else { if (!miles) return; await db.mileage.update(m.id, { at: day === row.day ? m.at : at(day), ...(milesOf(miles)! === row.reading ? {} : { reading: milesOf(miles)!, unit: v.unit }) }); if (with_) await db.jobs.update(with_.id, { doneReading: milesOf(miles), ...(day === row.day ? {} : { doneAt: at(day) }) }) }
      await syncVehicleMileage(v.id)
      undo = async () => { await db.mileage.put(m); if (with_) await db.jobs.put(with_); await syncVehicleMileage(v.id); void syncNotifications() }
    } else if (row.kind === 'done') {
      const r = await db.reminders.get(row.reminderId), old = r?.history?.[row.index]
      if (!r || !old) return
      const reading = milesOf(miles)
      const now_ = (old.items ?? []).map((x) => ({ ...x, amount: remove ? 0 : used[x.id] === '' ? x.amount : Number(used[x.id] ?? x.amount) }))
      const patch = recountPatch(r, row.index, remove ? undefined : { at: day, reading, cost: toCost(cost), items: now_.filter((x) => x.amount > 0) })
      const name = title.trim()
      if (!remove && name && name !== row.title) patch.history = patch.history?.map((h, i) => (i === row.index ? { ...h, title: name === r.title ? undefined : name } : h))
      await db.reminders.update(r.id, patch)
      // The reading that was saved with it moves along, so the wrong number doesn't stay behind.
      const of = db.mileage.where('vehicleId').equals(v.id)
      const m = old.mileageId ? await db.mileage.get(old.mileageId) : remove ? undefined : (await of.toArray()).find((x) => dayOf(x.at) === dayOf(old.at) && x.reading === old.reading)
      let added = ''
      // The stock follows what it says was used; deleted = none of it.
      const stock = (await db.tools.bulkGet((old.items ?? []).map((x) => x.id))).filter((t) => t != null)
      for (const t of stock) {
        const back = old.items!.find((x) => x.id === t.id)!.amount - now_.find((x) => x.id === t.id)!.amount
        if (back) await db.tools.update(t.id, { amount: Math.max(0, Number(((t.amount ?? 0) + back).toFixed(3))), updatedAt: now() })
      }
      if (remove) {
        await keepRecord(r, row.title, old, m)
        const after = (await db.reminders.get(r.id))!, d = dueOf(after, { ...v, mileage: undefined })
        if (d.date) text = tr('Deleted. {x} is due {date} again', { x: r.title, date: shortDayFmt(d.date) })
      }
      if (m && (remove || reading == null)) await db.mileage.delete(m.id)
      else if (m) await db.mileage.update(m.id, { at: day === row.day ? m.at : at(day), reading: reading!, unit: v.unit })
      else if (!remove && reading != null && reading !== old.reading) { added = newId(); await db.mileage.add({ id: added, vehicleId: v.id, at: at(day), reading, unit: v.unit, work: true })
        // The record and its reading belong together from now on.
        const cur = (await db.reminders.get(r.id))!
        await db.reminders.update(r.id, { history: cur.history?.map((h, i) => (i === row.index ? { ...h, mileageId: added } : h)) })
      }
      if (m || added) await syncVehicleMileage(v.id)
      undo = async () => { await db.reminders.put(r); await db.tools.bulkPut(stock); if (added) await db.mileage.delete(added); if (m) await db.mileage.put(m); if (m || added) await syncVehicleMileage(v.id); void syncNotifications() }
    } else if (row.kind === 'job') {
      const j = (await db.jobs.get(row.job.id))!, was = j.doneAt ?? j.updatedAt, stamp = day === row.day ? was : at(day)
      // The reading that was written down with it.
      const those = await db.mileage.where('vehicleId').equals(v.id).filter((x) => x.at === was).toArray()
      // Two records on one past day have the same moment: its own number tells them apart.
      const m = j.doneReading === undefined ? those[0] : those.find((x) => x.reading === j.doneReading)
      let added = ''
      if (remove) { await keepDeleted('project', j.title, [{ table: 'jobs', value: j }, ...(m ? [{ table: 'mileage', value: m }] : [])]); await db.jobs.delete(j.id) }
      else { if (!title.trim()) return; await db.jobs.update(j.id, { title: title.trim(), doneAt: stamp, shopCost: toCost(cost), updatedAt: now(), ...(day === row.day && milesOf(miles) === row.reading ? {} : { doneReading: milesOf(miles) ?? null }) }) }
      if (m && (remove || !miles)) await db.mileage.delete(m.id)
      else if (m) await db.mileage.update(m.id, { at: stamp, ...(milesOf(miles)! === row.reading ? {} : { reading: milesOf(miles)!, unit: v.unit }) })
      else if (!remove && miles && milesOf(miles)! !== row.reading) { added = newId(); await db.mileage.add({ id: added, vehicleId: v.id, at: stamp, reading: milesOf(miles)!, unit: v.unit, work: true }) }
      if (m || added) await syncVehicleMileage(v.id)
      undo = async () => { await db.jobs.put(j); if (added) await db.mileage.delete(added); if (m) await db.mileage.put(m); if (m || added) await syncVehicleMileage(v.id); void syncNotifications() }
    } else return
    void syncNotifications()
    onClose()
    showToast(text, undo)
  }
  const unit = v.unit === 'km' ? 'km' : tr('miles')
  const named = row?.kind === 'job' || (row?.kind === 'done' && row.service)
  return (
    <Sheet open={!!row} title={row?.title ?? ''} onClose={onClose}>
      {row && !edit && <>
        <FactRow><Fact label={tr('Date')} value={dayYear(row.day)} /><Fact label={tr('Kind')} value={historyKinds[kindOfRow(row)]} /></FactRow>
        <FactRow><Fact label={milesWord(v)} value={row.reading != null ? `${num(row.reading)} ${unit}` : tr('Not set')} />{row.kind !== 'miles' && <Fact label={tr('Cost')} value={row.cost != null ? moneyOf(row.cost, vehicleCurrency(v)) : tr('Not set')} />}</FactRow>
        {items.length > 0 && <FactRow><Fact label={tr('Used from your inventory')} value={items.map((x) => <span key={x.id} className="block">{x.name}, {amountText(x.amount, x.unit)}</span>)} /></FactRow>}
        <div className="flex flex-wrap items-center gap-2.5 mt-3">
          <button type="button" className="btn choice gap-2" onClick={() => setEdit(true)}><Icon name="edit" size={18} />{tr('Edit')}</button>
          <button type="button" className="btn choice gap-2 !text-error" onClick={() => void put(true)}><Icon name="trash" size={18} />{tr('Delete')}</button>
        </div>
        {row.kind === 'done' && <button type="button" className="link-btn mt-2" onClick={() => { const id = row.reminderId; onClose(); setTimeout(() => openReminder(id), 150) }}><Icon name="bell" size={18} />{tr('Open the reminder')}</button>}
      </>}
      {row && edit && <form onSubmit={(e) => { e.preventDefault(); void put(false) }} className="flex flex-col gap-3">
        {named && <FormField label={tr('What was done?')}><GrowBox className="box" value={title} onChange={(e) => setTitle(e.target.value)} /></FormField>}
        <Fields v={v} day={day} setDay={setDay} miles={miles} setMiles={setMiles} needMiles={row.kind === 'miles'} {...(row.kind !== 'miles' ? { cost, setCost } : {})} />
        {items.length > 0 && <div role="group" aria-label={tr('Used from your inventory')}>
          <span className="block text-sm text-muted mb-1">{tr('Used from your inventory')}</span>
          <ul className="flex flex-col gap-2">{items.map((x) => <li key={x.id} className="flex items-center gap-3"><span className="flex-1 min-w-0 break-words leading-snug">{x.name}</span>
            <input className="box tabular !w-20 shrink-0" inputMode="decimal" aria-label={tr('How much of {x}', { x: x.name })} value={used[x.id] ?? ''} onChange={(e) => setUsed({ ...used, [x.id]: amountTyped(e.target.value) })} /><span className="text-muted">{x.unit === 'pcs' ? tr('pcs') : x.unit}</span></li>)}</ul>
        </div>}
        <SaveButton disabled={row.kind === 'miles' ? !miles : named && !title.trim()} />
      </form>}
    </Sheet>
  )
}
