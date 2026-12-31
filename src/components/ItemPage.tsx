import { Fragment, type ComponentProps, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, today, type Fit, type Job, type Photo, type Tool, type Vehicle } from '../db'
import { useBought } from './Bought'
import { DatePickerSheet } from './DatePicker'
import { useLeaveGuard } from './Discard'
import { EditBar, useEditMode } from './EditBar'
import { Fact, FactBox, FactCard, FactRow, Tile, TileBoxes, Tiles } from './Facts'
import { GrowBox } from './GrowBox'
import { Icon } from './Icon'
import { Sheet, saveWithUndo, showToast } from './inplace'
import { MenuButton } from './MenuButton'
import { MergeSheet } from './MergeSheet'
import { AddButton, FormField, MarkedPhoto, NoteBody, PageHead, SaveButton, SaveMore } from './note'
import { NoteBox } from './NoteBox'
import { PlaceField } from './PlaceField'
import { useBack } from '../lib/backStack'
import { fitsPatch, fitsShown, numbersOf, numbersPatch } from '../lib/fits'
import { GroupName } from '../pages/NewPartPage'
import { cn } from '../lib/utils'
import { cartsAfter, groupNames, needText, noBreak, oilHint, usedNowhere, wantForAll } from '../lib/parts'
import type { Reminder } from '../lib/reminders'
import { shrinkImageSized } from '../lib/image'
import { addPhotos, deleteItem, savePaid, unbuy } from '../lib/itemActions'
import { oneCategories } from '../lib/kitManage'
import { projectsInOrder, statusName, statusOf } from '../lib/order'
import { photoIdsOf } from '../lib/photoIds'
import { amountPlain, amountText, askedFor, buyLines, finished, inUnit, isMeasure, itemOfLine, keeper, kindOf, lastPurchase, linkOf, matchStuff, mergeItems, moreText, moveItem, parseAmount, perUnit, priceOf, priorityOf, priorityPatch, ranOut, settled, setUses, shopOf, staysAfterReturn, stockPlan, troubleOf, typeOf, typePatch, usesOf, wantedAgain, type ItemType, type MergePlace, type Purchase, type ShopLine } from '../lib/stuff'
import { typedMoney } from '../lib/typedMoney'
import { currencySign, fmtDate, num, shortDayFmt, tr, trv } from '../i18n'

/**
 * One item (PAGE-RULES 6, L5 L6 L8 L10): the one page for every tool, material and part, owned or on the wishlist, to read
 * and to edit. Reading: tiles, the main button, one card, note, photos. Edit puts boxes in the same places.
 */
export interface ItemPageFor { add?: 'buy' | 'got'; id?: string; jobId?: string; partId?: string }

type Shot = { blob: Blob; width: number; height: number; url: string }
type Vehicles = Pick<Vehicle, 'id' | 'nickname' | 'createdAt'>[]
type FitRow = { vehicleId: string; much: string; use: string }
interface Data { item?: Tool; purchase?: Purchase; tools: Tool[]; jobs: Job[]; vehicles: Vehicle[]; categories: ReturnType<typeof oneCategories>; photos: Photo[]; reminders: Reminder[] }

const typeWord: Record<ItemType, string> = { tool: tr('Tool'), material: tr('Material'), part: tr('Part') }
const isUrl = (s: string) => /^(https?:\/\/|www\.)/i.test(s)
const number = (s: string) => { const n = Number(s.replace(',', '.')); return s.trim() === '' || !Number.isFinite(n) ? undefined : n }
/** What several projects come to: a tool is shared, so the most any of them needs. Anything else adds up. */
const together = (list: number[], tool: boolean) => (tool ? Math.max(0, ...list) : list.reduce((x, y) => x + y, 0))
const cleanPrice = (s: string) => s.replace(/[^\d.,]/g, '')
const fullDay = (d: string) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '')

export function ItemPage(p: ItemPageFor) {
  const nav = useNavigate()
  // A project's own line opened here becomes an item first; the address then names the item.
  useEffect(() => {
    if (p.jobId && p.partId && !p.id) void itemOfLine(p.jobId, p.partId).then((id) => nav(id ? `/stuff?item=${id}` : '/stuff', { replace: true }))
  }, [p.jobId, p.partId, p.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const data = useLiveQuery(async (): Promise<Data> => {
    const item = p.id ? await db.tools.get(p.id) : undefined, tools = await db.tools.toArray()
    return {
      item, tools, purchase: item && item.state !== 'wishlist' ? await lastPurchase(item) : undefined, jobs: await db.jobs.toArray(), vehicles: await db.vehicles.toArray(),
      categories: oneCategories(await db.categories.orderBy('order').toArray(), tools), photos: (await db.photos.bulkGet(photoIdsOf(item))).filter((x) => x != null), reminders: await db.reminders.toArray(),
    }
  }, [p.id])
  // The last item's data can still be here for a moment after moving to another one.
  if (!data || (p.partId && !p.id) || (data.item && data.item.id !== p.id)) return null
  if (p.id && !data.item) return <PageHead back="/stuff" title={tr('Not found')} />
  return <Item p={p} {...data} />
}

function Item({ p, ...data }: Data & { p: ItemPageFor }) {
  const { item } = data, owned = item ? item.state === 'owned' : p.add === 'got'
  // On a vehicle's parts list only: neither owned nor wanted. A project that needs it puts it on the wishlist.
  const notOwned = item?.state === 'listed' && !buyLines(data.tools, data.jobs, data.vehicles).some((l) => l.item?.id === item.id)
  const [params] = useSearchParams()
  const list = `/stuff?tab=${owned ? 'got' : 'buy'}`, back = useBack(list), nav = useNavigate(), bought = useBought()
  const edit = useEditMode(!item || params.get('edit') === '1')
  useEffect(() => { scrollTo(0, 0) }, [])
  // A new item is never read here: Cancel and Back leave the page, and Save goes on by itself.
  const left = useRef(false)
  useEffect(() => { if (!item && !edit.on && !left.current) { left.current = true; back() } })
  const [ready, setReady] = useState(false)
  const [shots, setShots] = useState<Shot[]>([])
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  async function pickPhotos(files: FileList | null) {
    const list = await Promise.all([...(files ?? [])].map((f) => shrinkImageSized(f)))
    if (!list.length) return
    if (item) { const undo = await addPhotos(item.id, list); showToast(tr('{n} photos added', { n: list.length }), undo); return }
    edit.touch()
    setShots([...shots, ...list.map((s) => { const url = URL.createObjectURL(s.blob); urls.current.push(url); return { ...s, url } })])
  }
  const here = item ? `/stuff?item=${item.id}` : ''
  const thumb = 'relative w-[84px] h-[84px] shrink-0'
  const photos = <section>
    <h2 className="text-[18px] leading-tight mt-2 mb-2.5">{tr('Photos')}</h2>
    <div className="flex flex-wrap gap-2">
      {data.photos.map((x, i) => <Link key={x.id} to={`/jobs/-/photos/${x.id}?from=${encodeURIComponent(here)}`} aria-label={tr('Photo {n}', { n: i + 1 })} className={thumb}><MarkedPhoto p={x} className="w-full h-full" /></Link>)}
      {shots.map((s) => <span key={s.url} className={thumb}><img src={s.url} alt="" className="w-full h-full rounded-[10px] object-cover" />
        <button type="button" className="absolute top-0 end-0 w-11 h-11 flex items-start justify-end p-1" aria-label={tr('Remove photo')} onClick={() => setShots(shots.filter((x) => x !== s))}><span className="rounded-md bg-base-100 p-0.5 flex"><Icon name="close" size={18} /></span></button></span>)}
      <label className={`${thumb} rounded-[10px] border border-dashed border-muted text-primary flex items-center justify-center cursor-pointer focus-within:outline-2 focus-within:outline-primary`}>
        <Icon name="camera" size={22} /><span className="sr-only">{tr('Add photo')}</span><input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void pickPhotos(e.target.files); e.target.value = '' }} /></label>
    </div>
  </section>

  const starred = priorityOf(item) === 'high'
  return <>
    <PageHead back={list} title={item?.name ?? tr('New item')} sub={owned ? tr('Owned') : notOwned ? tr('Not owned') : tr('Wishlist')} action={item && !edit.on && <span className="flex items-center gap-2 shrink-0">
      {!owned && !notOwned && <button type="button" className={`w-11 h-11 flex items-center justify-center ${starred ? 'text-warning' : 'text-muted'}`} aria-pressed={starred} aria-label={tr('Priority')}
        onClick={() => void saveWithUndo(db.tools, item.id, priorityPatch(starred ? undefined : 'high', item), starred ? tr('Star removed') : tr('Starred'))}><Icon name={starred ? 'starFill' : 'star'} size={22} /></button>}
      <button type="button" className="add-btn min-w-11 justify-center" onClick={edit.start}><Icon name="edit" size={18} /><span className="max-[359px]:sr-only">{tr('Edit')}</span></button>
    </span>} />
    <NoteBody>
      {edit.on ? <Boxes key={item?.id ?? 'new'} p={p} {...data} owned={owned} notOwned={notOwned} edit={edit} shots={shots} shotRow={photos} onReady={setReady} onLeave={() => { left.current = true }} onGone={back} />
        : item && <Reading {...data} item={item} owned={owned} notOwned={notOwned} onEdit={edit.start} buy={bought.buy} shotRow={photos} onTab={(t) => nav(`/stuff?tab=${t}&hi=${item.id}`)} />}
    </NoteBody>
    {bought.sheet}
    <EditBar edit={edit} form="item-form" disabled={!ready} />
  </>
}

// ---------- Reading ----------

function Reading({ item, purchase, tools, jobs, vehicles, categories, owned, notOwned, onEdit, buy, shotRow, onTab }: Data & { item: Tool; owned: boolean; notOwned: boolean; onEdit: () => void; buy: (l: ShopLine) => Promise<void>; shotRow: ReactNode; onTab: (tab: 'buy') => void }) {
  const type = typeOf(item), material = type !== 'tool'
  const line: ShopLine = buyLines(tools, jobs, vehicles).find((l) => l.item?.id === item.id) ?? { key: item.id, name: item.name, item, sub: '', qty: 1, price: priceOf(item), section: kindOf(item) }
  const add = <span className="text-primary">{tr('Add')}</span>
  const uses = usesOf(item, jobs)

  // ---- the four tiles
  const paid = purchase && purchase.amount > 0 ? purchase.amount : undefined
  const each = line.price, count = line.short == null ? line.qty : 1
  const price = notOwned ? <Tile icon="cart" label={tr('Price')} value={paid != null ? gbp(paid) : priceOf(item) != null ? gbp(priceOf(item)!) : add} sub={paid != null ? tr('last paid') : priceOf(item) != null ? tr('planned') : tr('not set')} onClick={paid == null && priceOf(item) == null ? onEdit : undefined} />
    : owned ? <Tile icon="cart" label={tr('Price')} value={paid != null ? gbp(paid) : add} sub={paid != null ? tr('paid') : tr('not set')} onClick={paid == null ? onEdit : undefined} />
    : <Tile icon="cart" label={tr('Price')} value={each != null ? gbp(each) : add} sub={each == null ? tr('not set') : count > 1 ? tr('planned, each. {x} in all', { x: gbp(each * count) }) : tr('planned')} onClick={each == null ? onEdit : undefined} />
  const amount = item.amount != null && item.trackAmount !== false ? amountText(item.amount, item.unit) : undefined
  // On the wishlist a project says how many; words like "Half a can" stay.
  const asked = uses.filter((u) => !u.fixed).reduce((a, u) => a + u.qty, 0), saidSo = material && !parseAmount(item.ownedDetail) ? item.ownedDetail : undefined
  const wished = !line.job ? (material ? !(line.qty > 1) && item.ownedDetail : amount) || amountText(line.qty, item.unit)
    : isMeasure(item.unit) ? asked > 1 || !item.ownedDetail ? amountText(asked || 1, item.unit) : item.ownedDetail
    : line.qty === 1 && saidSo ? saidSo : amountText(line.qty, item.unit)
  const much = owned ? amount ?? (material ? item.ownedDetail : '1') : wished
  const out = ranOut(item), low = !!item.low
  const setLow = () => saveWithUndo(db.tools, item.id, low ? { low: false } : { low: true, again: undefined, againQty: undefined, carts: undefined }, low ? tr('Back in stock') : tr('Running low, added to your wishlist'))
  const lowButton = <button type="button" aria-pressed={low} className={`inline-flex items-center gap-1 -my-3 min-h-11 font-semibold ${low ? 'text-warning' : 'text-primary'}`} onClick={() => void setLow()}>{low ? tr('running low') : tr('Running low?')}{low && <Icon name="close" size={15} />}</button>
  const quantity = notOwned ? <Tile icon="box" label={tr('Quantity')} value="0" sub={tr('owned')} /> : <Tile icon="box" label={tr('Quantity')} tone={owned && (low || out) ? 'warn' : undefined} value={much ? out ? tr('None left') : much : add} onClick={much ? undefined : onEdit}
    sub={!owned ? tr('to buy') : out ? undefined : !much ? tr('not set') : !material ? tr('owned') : low ? lowButton : <span className="flex flex-wrap items-center gap-x-2">{tr('owned')}{lowButton}</span>} />
  async function returned() { await saveWithUndo(db.tools, item.id, { lentTo: undefined }, tr('Returned')) }

  // ---- the main button
  const again = wantedAgain(item), short = owned && line.short != null ? stockPlan(jobs, tools, vehicles).short.get(item.id) : undefined
  /** For every vehicle it fits that is short; with none, one without saying for what. */
  async function want(plain: Partial<Tool>) {
    const all = await wantForAll(item, vehicles)
    if (!all) return void saveWithUndo(db.tools, item.id, plain, tr('Added to your wishlist'))
    showToast(noBreak(all.vehicles > 1 ? tr('On your wishlist: {x} for {n} vehicles', { x: all.text, n: all.vehicles }) : tr('On your wishlist: {x}', { x: all.text })), all.undo)
  }
  const setAgain = () => (again ? saveWithUndo(db.tools, item.id, { again: false, againQty: undefined, carts: undefined }, tr('Taken off your wishlist')) : want({ again: true, againQty: undefined, carts: undefined }))
  const main = notOwned ? <button type="button" className="btn btn-primary w-full !rounded-[10px]" onClick={() => void want({ state: 'wishlist', later: false })}>{tr('Add to wishlist')}</button>
    : !owned ? <button type="button" className="btn btn-primary w-full !rounded-[10px]" onClick={() => void buy(line)}>{tr('Bought')}</button>
    // Projects are short of it: it is on the wishlist for them, and leaves it once there is enough.
    : short ? <button type="button" className="more-btn" onClick={() => onTab('buy')}><span className="flex-1 min-w-0">{tr('On your wishlist')}<span className="block text-sm font-normal text-muted">{askedFor(item, jobs, vehicles) > short.amount ? moreText(line.short!, item) : moreText(short.amount, item, tr('{x} more for {y}', { x: amountText(short.amount, item.unit), y: [...new Set(short.jobs.map((j) => j.title))].join(', ') }))}</span></span><Icon name="chevron" size={20} /></button>
    : <button type="button" aria-pressed={again} className="btn choice w-full !flex-none gap-2" onClick={() => void setAgain()}>{again && <Icon name="check" size={19} className="text-success" />}{again ? tr('On your wishlist') : tr('Buy again')}</button>

  // ---- the card
  const link = linkOf(item), brand = !material ? item.ownedDetail : undefined
  const more: [string, ReactNode][] = [
    ...(owned ? [[tr('Expires'), <span className={item.useBy && item.useBy < today() ? 'text-warning' : ''}>{item.useBy ? fullDay(item.useBy) : tr('Not set')}</span>] as [string, ReactNode]] : []),
    [tr('Brand or model'), brand],
    [tr('Pack size'), item.packSize != null ? amountText(item.packSize, item.unit) : undefined],
    [tr('Shop'), link ? <a className="text-primary inline-flex items-center gap-1.5 min-h-11 -my-2.5" href={/^www/i.test(link) ? `https://${link}` : link} target="_blank" rel="noreferrer">{shopOf(item) ?? tr('Open the link')}<Icon name="chainLink" size={17} /></a> : item.shop],
    ...(item.fields ?? []).map((x): [string, ReactNode] => [x.label, x.value]),
  ]
  const facts = more.filter(([, v]) => v)
  const numbers = numbersOf(item), fits = fitsShown(item).flatMap((f) => { const v = vehicles.find((x) => x.id === f.vehicleId); return v ? [{ f, v }] : [] })
  const day = purchase?.day ?? item.boughtAt
  const words = encodeURIComponent([item.name, brand ?? numbers[0]?.number].filter(Boolean).join(' '))
  const saveNote = (notes: string) => saveWithUndo(db.tools, item.id, { notes: notes || undefined }, tr('Saved'))
  async function mistake() {
    const { undo, stays } = await unbuy(item)
    showToast(stays ? tr('Returned. {x} stays in Owned.', { x: amountText(stays, item.unit) }) : tr('Moved to Shopping'), undo)
  }
  return <div className="flex flex-col gap-2">
    <Tiles>
      {price}{quantity}
      {owned && <Tile icon="box" label={tr('Location')} value={item.where || add} onClick={item.where ? undefined : onEdit} />}
      {owned && <Tile icon="person" label={tr('Lent to')} tone={item.lentTo ? 'warn' : undefined} value={item.lentTo?.name ?? tr('Nobody')}
        sub={item.lentTo && <span className="flex flex-wrap items-center gap-x-3">{tr('since {date}', { date: shortDayFmt(item.lentTo.since) })}<button type="button" className="font-semibold text-primary min-h-11 -my-3" onClick={() => void returned()}>{tr('Returned')}</button></span>} />}
    </Tiles>
    {main}
    <FactCard>
      {numbers.length > 0 && <FactRow><div className="fact"><span className="fact-label">{tr('Part numbers')}</span>
        <ul>{numbers.map((n, i) => <li key={i} className="flex items-baseline gap-3 min-h-9 py-1.5"><span className="flex-1 min-w-0 font-semibold [overflow-wrap:anywhere]">{n.number}</span>{n.make && <span className="max-w-[45%] text-end text-[15px] text-muted [overflow-wrap:anywhere]">{n.make}</span>}</li>)}</ul></div></FactRow>}
      {fits.length > 0 && <FactRow><div className="fact"><span className="fact-label">{tr('Fits')}</span>
        <ul>{fits.map(({ f, v }) => <li key={v.id}><Link to={`/garage/${v.id}?tab=parts`} className="flex items-center gap-3 min-h-11"><span className="flex-1 min-w-0 font-semibold break-words">{[v.nickname, needText(item, f, v)].filter(Boolean).join(', ')}</span>
          {item.fits && <span className="max-w-[45%] text-end text-[15px] text-muted break-words">{f.use || tr('Other')}</span>}</Link></li>)}</ul></div></FactRow>}
      <FactRow><Fact label={tr('Category')} value={trv(categories.find((c) => c.ids.includes(item.categoryId))?.name) || tr('None')} /></FactRow>
      <FactRow><Fact label={tr('Type')} value={typeWord[type]} />{owned && <Fact label={tr('Bought')} value={day ? fullDay(day) : tr('Not set')} />}</FactRow>
      {twos(facts, () => false).map((two) => <FactRow key={two[0][0]}>{two.map(([l, v]) => <Fact key={l} label={l} value={v} />)}</FactRow>)}
      {(!notOwned || uses.length > 0) && <FactRow><Fact label={tr('For projects')} value={!uses.length ? tr('None') : <span className="flex flex-wrap gap-x-2 -mb-1.5">{uses.map((u) => (
        <Link key={u.jobId} to={`/jobs/${u.jobId}`} className="min-h-11 flex items-center"><span className="rounded-lg bg-base-300 px-2.5 py-1.5 text-[15px]">{[u.title, u.qty > 1 && amountText(u.qty), u.done && tr('completed')].filter(Boolean).join(', ')}</span></Link>))}</span>} /></FactRow>}
    </FactCard>
    <NoteBox value={item.notes} onSave={saveNote} />
    {shotRow}
    {!owned ? <div className="flex flex-wrap gap-x-6 gap-y-2 mt-1">
      <a className="link-btn !gap-2" href={`https://www.google.co.uk/search?tbm=shop&q=${words}`} target="_blank" rel="noreferrer"><Icon name="search" size={18} />{tr('Find on Google')}</a>
      <a className="link-btn !gap-2" href={`https://www.amazon.co.uk/s?k=${words}`} target="_blank" rel="noreferrer"><Icon name="search" size={18} />{tr('Amazon')}</a>
    </div> : purchase && <button type="button" className="link-btn !gap-2 self-start mt-1 text-start" onClick={() => void mistake()}><Icon name="undo" size={18} />{tr('Bought by mistake? Back to wishlist')}</button>}
  </div>
}

// ---------- Editing ----------

type Extra = 'brand' | 'pack' | 'link'

function Boxes({ p, item, purchase, tools, jobs, vehicles, categories, reminders, owned, notOwned, edit, shots, shotRow, onReady, onLeave, onGone }: Data & { p: ItemPageFor; owned: boolean; notOwned: boolean; edit: ReturnType<typeof useEditMode>; shots: Shot[]; shotRow: ReactNode; /** there is enough to save */ onReady: (ok: boolean) => void; onLeave: () => void; onGone: () => void }) {
  /** What "Save and add another" carries over to the next one. */
  const keep = useLocation().state as { cat?: string; where?: string } | null
  const nav = useNavigate(), [params] = useSearchParams(), guard = useLeaveGuard(), form = useRef<HTMLFormElement>(null)
  const startType: ItemType = item ? typeOf(item) : 'tool'
  const startUses = item ? usesOf(item, jobs) : jobs.filter((j) => j.id === p.jobId).map((j) => ({ jobId: j.id, title: j.title, qty: 1, fixed: false, done: false }))
  const [first] = useState(() => {
    const line = item && !owned ? jobs.filter((j) => !finished(j)).flatMap((j) => j.parts).find((x) => x.itemId === item.id && !x.bought) : undefined
    // On the wishlist the projects say how many: the Quantity box shows the same number.
    const lines = item && !owned ? jobs.filter((j) => !finished(j)).flatMap((j) => j.parts).filter((x) => x.itemId === item.id && !settled(x)) : []
    const wants = lines.length && lines.every((x) => x.qty != null) ? together(lines.map((x) => x.qty!), startType === 'tool') : 0
    const own = notOwned ? '0' : item?.amount != null && (owned || startType === 'tool') ? amountPlain(item.amount, item.unit) : startType !== 'tool' ? item?.ownedDetail ?? '' : ''
    const price = owned ? purchase?.amount || undefined : line?.price ?? (item && priceOf(item)) ?? (notOwned ? purchase?.amount || undefined : undefined)
    return {
      name: item?.name ?? '', price: price != null ? String(price) : '', much: (wants > 1 || (wants && own)) && (!own || parseAmount(own)) ? amountPlain(wants, startType === 'tool' ? undefined : item?.unit ?? parseAmount(own)?.unit) : own, own,
      where: item ? item.where ?? '' : keep?.where ?? '', lent: item?.lentTo?.name ?? '', lentSince: item?.lentTo?.since ?? '', cat: categories.find((c) => c.ids.includes(item?.categoryId ?? ''))?.id ?? item?.categoryId ?? keep?.cat ?? '',
      type: startType, day: purchase?.day ?? item?.boughtAt?.slice(0, 10) ?? '', useBy: item?.useBy ?? '', notes: item?.notes ?? '', fields: item?.fields ?? [],
      numbers: numbersOf(item).map((n) => ({ number: n.number, make: n.make ?? '' })),
      fits: (item ? fitsShown(item) : []).map((x): FitRow => ({ vehicleId: x.vehicleId, much: x.qty == null ? '' : amountPlain(x.qty, item!.unit), use: x.use ?? '' })),
      brand: item && startType === 'tool' ? item.ownedDetail ?? '' : '', pack: item?.packSize != null ? amountPlain(item.packSize, item.unit) : '', link: (item && (linkOf(item) ?? item.shop)) ?? '',
      uses: startUses.map((u) => ({ ...u, qtyText: String(u.qty) })),
    }
  })
  const [f, setF] = useState(first)
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState<null | 'field' | 'merge' | 'project' | 'day' | 'useBy' | 'lentSince' | 'toTool' | 'nowhere'>(null)
  /** Which vehicle line gets a new "For what". */
  const [newUse, setNewUse] = useState<number>()
  const [refund, setRefund] = useState<number>()
  const patch = (x: Partial<typeof f>) => { edit.touch(); setF((old) => ({ ...old, ...x })) }
  // ---- Quantity and the projects' own numbers are one thing while it is on the wishlist.
  const open = (uses: typeof f.uses) => (owned ? [] : uses.filter((u) => !u.fixed && !u.done))
  const setMuch = (e: { target: { value: string } }) => {
    const much = e.target.value, q = parseAmount(much), one = open(f.uses).length === 1 ? open(f.uses)[0] : undefined
    patch({ much, ...(one && (q || !much.trim()) ? { uses: f.uses.map((u) => (u === one ? { ...u, qtyText: q ? amountPlain(q.amount) : '' } : u)) } : {}) })
  }
  const setProjects = (uses: typeof f.uses) => {
    const mine = open(uses), sum = together(mine.map((u) => number(u.qtyText) ?? 0), tool), q = parseAmount(f.much)
    patch({ uses, ...(mine.length && (sum > 1 || q) && sum && (q || !f.much.trim()) ? { much: amountPlain(sum, tool ? undefined : q?.unit ?? item?.unit) } : {}) })
  }
  const setFit = (i: number, x: Partial<FitRow>) => patch({ fits: f.fits.map((y, k) => (k === i ? { ...y, ...x } : y)) })
  const setNumber = (i: number, x: { number?: string; make?: string }) => patch({ numbers: f.numbers.map((y, k) => (k === i ? { ...y, ...x } : y)) })
  /** Taking the last vehicle off something that then is nowhere at all asks first. */
  function dropFit(i: number) {
    if (item && f.fits.length === 1 && notOwned && usedNowhere(item, jobs) && !f.uses.some((u) => !u.fixed)) setSheet('nowhere')
    else patch({ fits: f.fits.filter((_, k) => k !== i) })
  }
  /** Tools have no numbers and fit nothing, so changing to one asks first. */
  const setType = (type: ItemType) => { if (type === 'tool' && f.type !== 'tool' && (f.fits.length || f.numbers.some((n) => n.number.trim()))) setSheet('toTool'); else patch({ type }) }
  const set = (k: 'name' | 'lent' | 'cat' | 'notes' | Extra) => (e: { target: { value: string } }) => patch({ [k]: e.target.value })

  const tool = f.type === 'tool', material = !tool
  const quantity = parseAmount(f.much), pack = parseAmount(f.pack)
  const unit = quantity?.unit ?? (f.much.trim() ? undefined : item?.unit)
  const packWrong = !!f.pack.trim() && (!pack || (!!unit && !!pack.unit && unit.toLowerCase() !== pack.unit.toLowerCase()))
  const ok = !!f.name.trim() && !busy && !packWrong
  useEffect(() => onReady(ok), [ok]) // eslint-disable-line react-hooks/exhaustive-deps
  const have = !owned || !item ? (f.name.trim().length > 2 ? matchStuff(tools.filter((t) => t.state === 'owned' && !ranOut(t) && t.id !== item?.id), f.name) : []) : []
  const needs = item?.needsDetails
  // From two up, the price on the wishlist is for one.
  const count = !owned && (tool || ((!item || perUnit({ ...item, ...typePatch(f.type) })) && !isMeasure(quantity?.unit) && !pack))
    ? Math.max(quantity?.amount ?? 0, together(f.uses.filter((u) => !u.fixed && !u.done).map((u) => number(u.qtyText) ?? 0), tool)) : 0

  /** What the item would hold with these boxes. Every box is kept, whatever the type, so nothing typed is lost. */
  function fieldsFor(x: typeof f): Partial<Tool> {
    const tool = x.type === 'tool', link = x.link.trim(), much = x.much.trim(), lent = x.lent.trim(), brand = x.brand.trim()
    const q = parseAmount(much), size = parseAmount(x.pack), extra = x.fields.filter((y) => y.value.trim())
    // A tool's brand and a material's typed quantity share one place, so the other one moves to a field of its own.
    if (tool && much && !q) extra.push({ label: tr('Quantity'), value: much })
    if (!tool && brand) extra.push({ label: tr('Brand or model'), value: brand })
    const counted = !!q && (owned || tool)
    const amount: Partial<Tool> = counted ? { amount: q.amount, unit: q.unit ?? item?.unit } : owned || tool ? { amount: undefined, unit: item?.unit } : { unit: item?.unit }
    if (!amount.unit && size?.unit) amount.unit = size.unit
    // A part's amounts per vehicle are in the item's unit; with none yet, the first one typed sets it.
    if (!amount.unit && !tool) amount.unit = x.fits.map((y) => parseAmount(y.much)?.unit).find(Boolean)
    const fits = x.fits.map((y): Fit => {
      const was = item && fitsShown(item).find((z) => z.vehicleId === y.vehicleId), n = parseAmount(y.much)
      return { ...was, vehicleId: y.vehicleId, qty: n ? inUnit(n.amount, n.unit, amount.unit) : undefined, use: y.use.trim() || undefined }
    })
    return {
      name: x.name.trim(), categoryId: x.cat, ...typePatch(x.type), ownedDetail: tool ? brand || undefined : counted ? undefined : much || undefined, ...amount,
      ...fitsPatch(fits), ...numbersPatch(x.numbers), packSize: size?.amount,
      lentTo: lent ? { name: lent, since: x.lentSince || today() } : undefined, where: x.where.trim() || undefined, useBy: x.useBy || undefined,
      url: isUrl(link) ? link : undefined, shop: isUrl(link) ? item?.shop : link || undefined, fields: extra.length ? extra : undefined,
      ...(owned ? {} : { price: number(x.price) }), ...(item ? {} : { notes: x.notes.trim() || undefined }),
    }
  }
  /** Writes the boxes. A saved item only gets what you changed. */
  async function persist(): Promise<Tool> {
    const t = now(), next = fieldsFor(f), was = fieldsFor({ ...first, much: first.own })
    const differs = (k: keyof Tool) => JSON.stringify(next[k]) !== JSON.stringify(was[k])
    const change: Partial<Tool> = item ? Object.fromEntries((Object.keys(next) as (keyof Tool)[]).filter(differs).map((k) => [k, next[k]])) : next
    if (differs('amount') || differs('ownedDetail')) change.trackAmount = undefined
    if (owned && differs('amount') && (next.amount ?? 0) > 0) change.low = false
    // The old pinned deal held a link and a price; once either is changed, both live on the item itself.
    if (item?.deal && (differs('url') || differs('price'))) Object.assign(change, { deal: undefined, url: next.url, price: owned ? priceOf(item) : next.price })
    // Only what changed is written, so a material from before the parts list joins it only when its vehicle lines are changed.
    // The carts follow what the vehicles take now and what is owned. A quantity typed on the wishlist is the new total.
    if (item?.carts && (tool || differs('fits') || differs('amount'))) {
      const cart = tool ? { carts: undefined, againQty: undefined } : cartsAfter({ ...item, ...change }, next.fits, vehicles)
      Object.assign(change, differs('ownedDetail') ? { carts: cart.carts } : cart)
    }
    if (item?.state === 'listed') {
      const got = parseAmount(f.much)
      // A number in "Quantity owned": it is in the inventory now. Nothing was bought, so nothing goes in Spending.
      if (notOwned && f.much.trim() !== first.much && f.much.trim() && !(got && got.amount <= 0))
        Object.assign(change, { state: 'owned', low: false, ...(got ? { amount: got.amount, unit: got.unit ?? next.unit ?? (tool ? undefined : 'pcs'), ownedDetail: undefined } : {}) })
      // Off every list it would be nowhere.
      else if (tool || !next.fits) change.state = 'wishlist'
    }
    const id = item?.id ?? newId()
    if (item) await db.tools.update(id, { ...change, needsDetails: undefined, updatedAt: t })
    else await db.tools.add({ ...change, id, name: next.name!, categoryId: f.cat, state: owned ? 'owned' : 'wishlist', createdAt: t, updatedAt: t })
    // Everything there was came from the last purchase, and the number was wrong: then it bought this many.
    if (item && owned && purchase?.qty && differs('amount') && !staysAfterReturn(item, purchase) && (next.amount ?? 0) > purchase.qty) await purchase.setQty(next.amount!)
    if (shots.length) await addPhotos(id, shots)
    if (owned && (f.price !== first.price || f.day !== first.day)) await savePaid(id, number(f.price) || undefined, f.day || undefined)
    const saved = (await db.tools.get(id))!
    const priced = !owned && (!item || f.price !== first.price)
    if (priced || differs('name') || differs('url') || JSON.stringify(f.uses) !== JSON.stringify(first.uses))
      await setUses(saved, f.uses.filter((u) => !u.done).map((u) => ({ jobId: u.jobId, qty: number(u.qtyText) || 1 })), priced ? { each: number(f.price) } : undefined)
    return saved
  }
  /** Save, then whatever comes after it, with one Undo for all of it. */
  async function run(text: string, then?: (saved: Tool) => Promise<unknown>): Promise<Tool | undefined> {
    if (!ok) return
    setBusy(true)
    const undo = await keeper()
    const saved = await persist()
    await then?.(saved)
    onLeave(); guard.release(); edit.done()
    showToast(text, async () => { const made = item ? [] : photoIdsOf(await db.tools.get(saved.id)); await undo(); await db.photos.bulkDelete(made) })
    return saved
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    // A sheet's own form sends its event through here as well.
    if (e.target !== e.currentTarget) return
    // Filling in what's missing starts from the list, so the next one is right there again.
    const next = !item || (needs && params.get('edit') === '1')
    // A number in "Quantity owned" moves it to Owned: say so.
    const moved = notOwned && !!f.much.trim() && f.much.trim() !== first.much && !(parseAmount(f.much)?.amount! <= 0)
    if ((await run(moved ? tr('Moved to Owned') : tr('Saved'))) && next) onGone()
  }
  const addAnother = async () => { if (await run(tr('Saved'))) nav(`/stuff?add=${p.add}&n=${Date.now()}`, { replace: true, state: { cat: f.cat, where: f.where } }) }
  const alreadyMine = () => run(tr('Moved to Owned'), (saved) => moveItem(saved, 'owned'))
  async function merge(into: Tool, place: MergePlace) {
    setSheet(null)
    if (await run(tr('Merged into {x}', { x: into.name }), (saved) => mergeItems(saved, into, place))) setTimeout(() => nav(`/stuff?item=${into.id}`, { replace: true }), 150)
  }
  async function remove() {
    const paid = owned && item ? await lastPurchase(item) : undefined
    // A price without a day was never in Spending, so there is nothing to ask.
    if (paid?.day && paid.amount > 0) setRefund(paid.amount)
    else await drop(false)
  }
  async function drop(gotBack: boolean) {
    setRefund(undefined)
    onLeave(); edit.done()
    const paid = gotBack ? await lastPurchase(item!) : undefined, stays = paid ? staysAfterReturn(item!, paid) : 0
    // "I got it back" on a top-up: only what was bought goes, the rest stays.
    if (stays) { const { undo } = await unbuy(item!); showToast(tr('Returned. {x} stays in Owned.', { x: amountText(stays, item!.unit) }), undo) }
    else showToast(tr('Deleted'), await deleteItem(item!, gotBack))
    onGone()
  }

  // ---------- The boxes ----------
  const names: Record<Extra, string> = { brand: tr('Brand or model'), pack: tr('Pack size'), link: tr('Shop or link') }
  const all: Extra[] = ['brand', 'pack', 'link']
  // Per type, what can be added. A box that holds something is always there, and stays until you save.
  const fits: Extra[] = tool ? ['brand', 'link'] : ['pack', 'link']
  const [opened, setOpened] = useState<Extra[]>(() => all.filter((k) => first[k].trim()))
  function openBox(k: Extra) {
    // Shown at once, so the tap can put the cursor in it and a phone brings up its keyboard.
    flushSync(() => setOpened([...opened, k]))
    form.current?.querySelector<HTMLElement>(`[data-box="${k}"]`)?.focus()
  }
  const box = (k: Extra) => <GrowBox data-box={k} className="box-in !py-[10px]" value={f[k]} placeholder={k === 'link' ? tr('Paste a link') : k === 'pack' ? `5 ${unit && unit !== 'pcs' ? unit : ''}`.trim() : undefined} onChange={set(k)} />
  const dayBox = (which: 'day' | 'useBy' | 'lentSince', label: string, empty = tr('Not set')) => <FactBox label={label} as="div"><button type="button" className="box-in" aria-label={`${label}: ${f[which] ? fullDay(f[which]) : empty}`} onClick={() => setSheet(which)}><span className="flex items-center justify-between gap-1.5">{f[which] ? fullDay(f[which]) : <span className="text-muted font-normal">{empty}</span>}<Icon name="event" size={19} className="text-muted shrink-0 max-[359px]:!hidden" /></span></button></FactBox>
  const trouble = have.length === 1 ? troubleOf(have[0]) : have.map(troubleOf).find(Boolean)
  const plus = 'min-h-11 px-3 rounded-[10px] border border-neutral flex items-center gap-1.5 text-[15px] font-semibold'
  /** What was paid is for the whole purchase. */
  const paidFor = !owned || isMeasure(quantity?.unit ?? item?.unit) ? 0 : (item ? purchase?.qty : quantity?.amount) ?? 0
  const priceLabel = `${owned ? tr('Price paid') : count > 1 ? tr('Price each') : tr('Price')}, ${currencySign()}`
  const vName = (id?: string) => vehicles.find((v) => v.id === id)?.nickname
  const jobLabel = (j: Job) => [vName(j.vehicleId), j.title].filter(Boolean).join(', ')
  const each = number(f.price)
  const unused = vehicles.filter((v) => !f.fits.some((x) => x.vehicleId === v.id))
  const cross = 'w-11 h-11 -me-2.5 shrink-0 flex items-center justify-center text-muted'
  // A tool keeps what it already has, but gets no new lines.
  const numberLines = (!tool || f.numbers.length > 0) && <FactRow><FactBox label={tr('Part numbers, and whose')} as="div">
    <ul className="flex flex-col gap-2 max-[359px]:gap-4">{f.numbers.map((n, i) => (
      <li key={i} className="flex flex-wrap items-center gap-2">
        <input className="box-in !flex-1 basis-0" autoFocus={!n.number && !n.make} aria-label={tr('Number (part)')} value={n.number} onChange={(e) => setNumber(i, { number: e.target.value })} />
        <input className="box-in !w-[111px] shrink-0 max-[359px]:order-last max-[359px]:!w-[calc(100%-2.625rem)]" aria-label={tr('Make')} placeholder={tr('Make')} value={n.make} onChange={(e) => setNumber(i, { make: e.target.value })} />
        <button type="button" className={cross} aria-label={tr('Remove {x}', { x: n.number || tr('Number (part)') })} onClick={() => patch({ numbers: f.numbers.filter((_, k) => k !== i) })}><Icon name="close" size={19} /></button>
      </li>))}</ul>
    {!tool && <div><AddButton onClick={() => patch({ numbers: [...f.numbers, { number: '', make: '' }] })}>{tr('Number (part)')}</AddButton></div>}
  </FactBox></FactRow>
  // A long vehicle name doesn't fit beside the amount: each vehicle gets its own line, as on a narrow screen.
  const longFit = vehicles.some((v) => (unused.includes(v) || f.fits.some((x) => x.vehicleId === v.id)) && v.nickname.length > 14)
  const fitLines = (!tool || f.fits.length > 0) && vehicles.length > 0 && <FactRow><FactBox label={tr('Fits, how much, and for what')} as="div">
    {/* No room beside each other, on a narrow phone or with larger text: the amount and what it is for go under the vehicle. */}
    <div className="@container"><ul className={cn('flex flex-col gap-2 @max-[18.75rem]:gap-4', longFit && 'fit-long')}>{f.fits.map((x, i) => {
      const v = vehicles.find((y) => y.id === x.vehicleId), uses = groupNames(x.vehicleId, tools, reminders)
      if (x.use && !uses.some((u) => u.toLowerCase() === x.use.toLowerCase())) uses.push(x.use)
      return <li key={x.vehicleId} className="flex flex-wrap items-center gap-2">
        <span className="fit-vehicle flex-1 basis-0 min-w-0 @max-[18.75rem]:!flex-none @max-[18.75rem]:!basis-[calc(100%-2.625rem)] [&_select]:!ps-2 [&_select]:!pe-7 [&_svg]:!end-1.5"><MenuButton label={tr('Vehicle')} value={x.vehicleId} className="box-in pick-box !px-2 !gap-1 font-semibold [overflow-wrap:anywhere]" options={[...(v ? [v] : []), ...unused].map((y) => ({ value: y.id, label: y.nickname }))} onPick={(id) => setFit(i, { vehicleId: id })} /></span>
        <input className="fit-much box-in tabular !w-[4.5rem] !px-2 shrink-0 @max-[18.75rem]:order-last" aria-label={tr('How much for {x}', { x: v?.nickname ?? '' })} placeholder={oilHint(f.name, v) ?? '1'} value={x.much} onChange={(e) => setFit(i, { much: e.target.value })} />
        <span className="fit-use flex-1 basis-0 min-w-0 @max-[18.75rem]:order-last @max-[18.75rem]:!basis-[calc(100%-5rem)] @max-[18.75rem]:!flex-none">
          <MenuButton label={tr('For what')} value={x.use || OTHER} className="box-in pick-box !px-2 !gap-1 [overflow-wrap:anywhere]" options={[...uses.map((u) => ({ value: u, label: u })), { value: OTHER, label: tr('Other') }, { value: NEW, label: tr('New group…') }]}
            onPick={(u) => (u === NEW ? setNewUse(i) : setFit(i, { use: u === OTHER ? '' : u }))} /></span>
        <button type="button" className={cross} aria-label={tr('Remove {x}', { x: v?.nickname ?? '' })} onClick={() => dropFit(i)}><Icon name="close" size={19} /></button>
      </li>
    })}</ul></div>
    {unused.length > 0 && !tool && <div><AddButton onClick={() => patch({ fits: [...f.fits, { vehicleId: unused[0].id, much: '', use: '' }] })}>{tr('Vehicle')}</AddButton></div>}
  </FactBox></FactRow>

  /** Several projects want it: each has its own number, and this box is what they come to. */
  const shared = open(f.uses).length > 1
  const figures = <Tiles>
        <TileBoxes icon="cart" label={priceLabel} note={count > 1 && each ? `${num(count)} x ${gbp(each)} = ${gbp(count * each)}` : paidFor > 1 ? tr('for all {n}', { n: paidFor }) : undefined}><input className={`box-in tabular ${needs && !f.price ? 'todo' : ''}`} inputMode="decimal" aria-label={priceLabel} value={f.price} onChange={(e) => patch({ price: typedMoney(e.target.value) })} /></TileBoxes>
        <TileBoxes icon="box" label={notOwned ? tr('Quantity owned') : tr('Quantity')} note={shared ? tr('Set for each project below') : undefined}>{shared ? <span className="min-h-11 flex items-center font-semibold tabular">{grouped(f.much) || num(count)}</span> : <GrowBox className={`box-in !py-[10px] ${needs && material && !f.much ? 'todo' : ''}`} aria-label={notOwned ? tr('Quantity owned') : tr('Quantity')} value={f.much} placeholder={tool ? String(count || 1) : tr('e.g. 4 L')} onChange={setMuch} />}</TileBoxes>
        {owned && <TileBoxes icon="box" label={tr('Location')}><PlaceField inTile label={tr('Location')} value={f.where} todo={needs && !f.where} placeholder={tr('Choose')} onChange={(where) => patch({ where })} /></TileBoxes>}
        {owned && <TileBoxes icon="person" label={tr('Lent to')}><GrowBox className="box-in !py-[10px]" aria-label={tr('Lent to')} value={f.lent} placeholder={tr('Nobody')} onChange={set('lent')} /></TileBoxes>}
      </Tiles>
  const naming = <>
        <FactRow><FactBox label={tr('Name')}><GrowBox className="box-in !py-[10px]" autoFocus={!item} value={f.name} onChange={set('name')} /></FactBox></FactRow>
        {have.length > 0 && <div role="status" className="flex items-center gap-2 text-[15px] text-success -mt-1 mb-1"><Icon name="check" size={18} className="shrink-0" />
          <span className="flex-1 min-w-0 leading-snug">{have.length > 1 ? tr('You have {n} like this', { n: have.length }) : tr('You have {x}', { x: describe(have[0], vName(have[0].vehicleId)) })}{trouble && <span className="block text-warning">{trouble}</span>}</span>
          <Link className="link-btn shrink-0" to={have.length > 1 ? `/stuff?tab=got&q=${encodeURIComponent(f.name.trim())}` : `/stuff?item=${have[0].id}`}>{tr('Open')}</Link></div>}
        {item && numberLines}
        {item && fitLines}
        <FactRow><CategoryBox value={f.cat} categories={categories} onChange={(cat) => patch({ cat })} /></FactRow>
        <FactRow pair><TypeBox value={f.type} onChange={setType} />{owned ? dayBox('day', tr('Bought')) : <div className="fact" />}</FactRow>
        {owned && !f.day && !!number(f.price) && <p className="text-sm text-muted -mt-1 mb-2">{tr("Without a date it isn't in Spending.")}</p>}
  </>

  return <div className="flex flex-col gap-2">
    <form ref={form} id="item-form" className="flex flex-col gap-2" onSubmit={(e) => void save(e)}>
      {/* A new item starts with what it is; the page of a saved one keeps its figures on top. */}
      {!item && <FactCard>{naming}</FactCard>}
      {figures}
      {needs && first.price && <p className="text-[15px] leading-snug text-muted">{tr('{x} was the planned price. Change it if you paid something else.', { x: gbp(number(first.price)!) })}</p>}
      <FactCard>
        {item && naming}
        {!item && numberLines}
        {!item && fitLines}
        {owned && !!f.lent.trim() && <FactRow>{dayBox('lentSince', tr('Lent since'), tr('Today'))}</FactRow>}
        {twos<Extra | 'useBy'>([...(owned ? ['useBy' as const] : []), ...all.filter((k) => opened.includes(k))], () => false).map((two) => <FactRow key={two.join()} pair={two.length === 2 || two[0] === 'useBy'}>{two.map((k) => k === 'useBy' ? <Fragment key={k}>{dayBox('useBy', tr('Expires'))}</Fragment> : <FactBox key={k} label={names[k]}>{box(k)}</FactBox>)}{two.length === 1 && two[0] === 'useBy' && <div className="fact" />}</FactRow>)}
        {packWrong && <p role="status" className="text-sm text-warning mb-2">{pack && unit ? tr('Pack size: use {x}, the same as the quantity.', { x: unit }) : tr('Pack size: write a number, like 5 L.')}</p>}
        {f.fields.map((x, i) => <FactRow key={i}><FactBox label={x.label}><GrowBox className="box-in !py-[10px]" value={x.value} onChange={(e) => patch({ fields: f.fields.map((y, k) => (k === i ? { ...y, value: e.target.value } : y)) })} /></FactBox></FactRow>)}
        <FactRow><FactBox label={tr('For projects')} as="div">
          <ul className="flex flex-col gap-2">{f.uses.map((u) => (
            <li key={u.jobId} className="flex items-center gap-2 min-h-11">
              <span className="flex-1 min-w-0 break-words leading-snug font-semibold">{u.title}{u.done && <span className="font-normal text-muted">, {tr('completed')}</span>}</span>
              {!u.done && <input className="box-in tabular !w-24 shrink-0 text-center" inputMode="decimal" aria-label={tr('How many for {x}', { x: u.title })} value={u.qtyText} onChange={(e) => setProjects(f.uses.map((y) => (y === u ? { ...y, qtyText: cleanPrice(e.target.value) } : y)))} />}
              {!u.fixed && <button type="button" className="w-11 h-11 -me-2.5 shrink-0 flex items-center justify-center text-muted" aria-label={tr('Remove {x}', { x: u.title })} onClick={() => setProjects(f.uses.filter((y) => y !== u))}><Icon name="close" size={19} /></button>}
            </li>))}</ul>
          <div><AddButton onClick={() => setSheet('project')}>{tr('Project')}</AddButton></div>
        </FactBox></FactRow>
      </FactCard>
      {!item && <label className="note-box note-box-on !border-neutral block"><span className="fact-label mb-1">{tr('Note')}</span><textarea rows={2} className="box-in !font-normal" value={f.notes} onChange={set('notes')} /></label>}
    </form>
    {item && <NoteBox value={item.notes} onSave={(notes) => saveWithUndo(db.tools, item.id, { notes: notes || undefined }, tr('Saved'))} />}
    {shotRow}
    <h2 className="text-[18px] leading-tight mt-3">{tr('Add more')}</h2>
    <div className="flex flex-wrap gap-2">
      {fits.filter((k) => !opened.includes(k)).map((k) => <button key={k} type="button" className={plus} onClick={() => openBox(k)}><Icon name="add" size={18} className="text-primary" />{names[k]}</button>)}
      <button type="button" className={plus} onClick={() => setSheet('field')}><Icon name="add" size={18} className="text-primary" />{tr('Own field')}</button>
    </div>
    {item ? <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-2">
      <button type="button" className="link-btn !gap-2" disabled={!ok} onClick={() => setSheet('merge')}><Icon name="merge" size={19} />{tr('Merge')}</button>
      {!owned && !notOwned && <button type="button" className="link-btn !gap-2" disabled={!ok} onClick={() => void alreadyMine()}><Icon name="box" size={19} />{tr('Move to owned')}</button>}
      <button type="button" className="link-btn !gap-2 !text-error" onClick={() => void remove()}><Icon name="trash" size={19} />{tr('Delete item')}</button>
    </div> : !p.jobId && <div className="mt-2"><SaveMore disabled={!ok} onClick={() => void addAnother()} /></div>}

    {(['day', 'useBy', 'lentSince'] as const).map((k) => <DatePickerSheet key={k} open={sheet === k} title={k === 'day' ? tr('Bought') : k === 'useBy' ? tr('Expires') : tr('Lent since')} value={f[k] || undefined} max={k === 'useBy' ? undefined : today()} onPick={(d) => patch({ [k]: d ?? '' })} onClose={() => setSheet(null)} />)}
    <Sheet open={sheet === 'field'} title={tr('Add field')} onClose={() => setSheet(null)}>{sheet === 'field' && <FieldForm onAdd={(x) => { patch({ fields: [...f.fields, x] }); setSheet(null) }} />}</Sheet>
    {item && <MergeSheet item={item} tools={tools} jobs={jobs.filter((j) => !finished(j))} jobLabel={jobLabel} open={sheet === 'merge'} onClose={() => setSheet(null)} onMerge={(into, place) => void merge(into, place)} />}
    <Sheet open={sheet === 'toTool'} title={tr('Change it to Tool?')} onClose={() => setSheet(null)}>
      <p className="text-[15px] text-muted mb-3">{[tr("Tools don't have part numbers or Fits, so these are removed."), notOwned && tr('It goes on your wishlist.')].filter(Boolean).join(' ')}</p>
      <div className="flex flex-col gap-3">
        <button type="button" className="btn btn-primary min-h-12" onClick={() => { patch({ type: 'tool', numbers: [], fits: [] }); setSheet(null) }}>{tr('Change to Tool')}</button>
        <button type="button" className="btn min-h-12" onClick={() => setSheet(null)}>{tr('Cancel')}</button>
      </div>
    </Sheet>
    <Sheet open={sheet === 'nowhere'} title={tr("This part isn't used anywhere else. Delete it?")} onClose={() => setSheet(null)}>
      <div className="flex flex-col gap-3">
        <button type="button" className="btn btn-primary min-h-12" onClick={() => { setSheet(null); void drop(false) }}>{tr('Delete')}</button>
        <button type="button" className="btn min-h-12" onClick={() => setSheet(null)}>{tr('Cancel')}</button>
      </div>
    </Sheet>
    <GroupName open={newUse != null ? 'new' : null} was="" onClose={() => setNewUse(undefined)} onSave={(use) => { setFit(newUse!, { use }); setNewUse(undefined) }} />
    <Sheet open={refund != null} title={refund != null ? tr('Take {x} off Spending too?', { x: gbp(refund) }) : ''} onClose={() => setRefund(undefined)}>
      <div className="flex flex-col gap-3">
        <button type="button" className="btn btn-primary min-h-12" onClick={() => void drop(true)}>{tr('Yes, I got it back')}</button>
        <button type="button" className="btn min-h-12" onClick={() => void drop(false)}>{tr('No, leave it in Spending')}</button>
      </div>
    </Sheet>
    <ProjectPicker open={sheet === 'project'} jobs={projectsInOrder(jobs, vehicles).filter((j) => !f.uses.some((u) => u.jobId === j.id))} vehicles={vehicles} onClose={() => setSheet(null)}
      onPick={(j) => { const n = !owned && !open(f.uses).length && parseAmount(f.much)?.amount || 1; setProjects([...f.uses, { jobId: j.id, title: j.title, qty: n, qtyText: amountPlain(n), fixed: false, done: false }]); setSheet(null) }} />
  </div>
}

const OTHER = '\u0001', NEW = '\u0000'
/** A quantity with its thousands separator, for reading: "12500 pcs" → "12,500 pcs". */
const grouped = (s: string) => s.replace(/^\d{4,}/, (n) => num(Number(n)))

/** Two beside each other; on a narrow phone a long one has the line to itself. */
function twos<T>(list: T[], long: (x: T) => boolean): T[][] {
  const out: T[][] = [], alone = (x: T) => innerWidth < 360 && long(x)
  for (const x of list) { const last = out.at(-1); if (last?.length === 1 && !alone(last[0]) && !alone(x)) last.push(x); else out.push([x]) }
  return out
}

/** "Engine oil, 0W-20 for the Polo: 2 L, van": the name, what tells it apart, how much and where. */
function describe(t: Tool, vehicle?: string) {
  const note = t.notes?.split(/[\n.;]/)[0].trim() ?? ''
  const which = [kindOf(t) === 'tool' ? t.ownedDetail || note : note, vehicle && tr('for the {name}', { name: vehicle })].filter(Boolean).join(' ')
  const much = kindOf(t) === 'tool' ? '' : t.amount != null ? amountText(t.amount, t.unit) : t.ownedDetail
  const rest = [much, t.lentTo ? '' : t.where].filter(Boolean).join(', ')
  return [t.name, which.length > 40 ? `${which.slice(0, 38)}…` : which].filter(Boolean).join(', ') + (rest ? `: ${rest}` : '')
}

/** The open projects under their vehicle. Search shows once the list gets long. */
function ProjectPicker({ open, jobs, vehicles, onPick, onClose }: { open: boolean; jobs: Job[]; vehicles: Vehicles; onPick: (j: Job) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  useEffect(() => { if (open) setQ('') }, [open])
  const name = (id?: string) => vehicles.find((v) => v.id === id)?.nickname
  const shown = jobs.filter((j) => q.toLowerCase().split(/\s+/).every((w) => `${name(j.vehicleId) ?? ''} ${j.title}`.toLowerCase().includes(w)))
  const cars = [...[...vehicles].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')).map((v) => v.id), undefined]
  return (
    <Sheet open={open} title={tr('Project')} onClose={onClose}>
      {jobs.length >= 8 && <label className="box flex items-center gap-2 !py-0 mb-2 focus-within:!border-primary"><Icon name="search" size={20} className="text-muted shrink-0" />
        <input type="search" aria-label={tr('Search')} placeholder={tr('Search')} value={q} onChange={(e) => setQ(e.target.value)} className="flex-1 min-w-0 bg-transparent !outline-none min-h-11" /></label>}
      {cars.map((c) => {
        const list = shown.filter((j) => (c ? j.vehicleId === c : !name(j.vehicleId)))
        return list.length > 0 && <section key={c ?? 'none'}><h3 className="text-sm text-muted !font-normal font-body mt-2.5">{name(c) ?? tr('No vehicle')}</h3><ul>{list.map((j) => (
          <li key={j.id}><button type="button" className="note-row note-line" onClick={() => onPick(j)}><span className="flex-1 min-w-0 break-words">{j.title}</span><span className="text-[15px] text-muted">{statusName[statusOf(j)]}</span></button></li>))}</ul></section>
      })}
      {!shown.length && <p className="text-muted py-3">{q ? tr('Nothing matches') : tr('No other projects')}</p>}
    </Sheet>
  )
}

function FieldForm({ onAdd }: { onAdd: (x: { label: string; value: string }) => void }) {
  const [label, setLabel] = useState(''), [value, setValue] = useState('')
  const ok = label.trim() && value.trim()
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) onAdd({ label: label.trim(), value: value.trim() }) }} className="flex flex-col gap-3">
      <FormField label={tr('Name')}><input autoFocus className="box" value={label} onChange={(e) => setLabel(e.target.value)} /></FormField>
      <FormField label={tr('Value')}><input className="box" value={value} onChange={(e) => setValue(e.target.value)} /></FormField>
      <SaveButton disabled={!ok} />
    </form>
  )
}

/** Category on a line of its own, as names can be long, and Type: the same in every place an item is added or changed. */
export const CategoryBox = ({ value, categories, onChange }: { value: string; categories: Data['categories']; onChange: (cat: string) => void }) => (
    <label className="fact"><span className="fact-label mb-1">{tr('Category')}</span><Select value={value} onChange={(e) => onChange(e.target.value)}><option value="">{tr('None')}</option>{categories.map((c) => <option key={c.id} value={c.id}>{trv(c.name)}</option>)}</Select></label>
)
export const TypeBox = ({ value, onChange }: { value: ItemType; onChange: (type: ItemType) => void }) => (
    <FactBox label={tr('Type')} as="div"><MenuButton<ItemType> label={tr('Type')} value={value} className="box-in pick-box" options={(['tool', 'material', 'part'] as const).map((x) => ({ value: x, label: typeWord[x] }))} onPick={onChange} /></FactBox>
)

/** The phone's own list, with the same arrow as the other boxes. */
function Select(props: ComponentProps<'select'>) {
  return <span className="relative block"><select {...props} className="box-in appearance-none !pe-9 text-ellipsis" /><Icon name="expand" size={19} className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" /></span>
}
