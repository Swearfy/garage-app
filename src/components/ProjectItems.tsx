import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router'
import { db, gbp, newId, now, today, type ExtraSpend, type Job, type JobPart, type Tool, type Vehicle } from '../db'
import { useBack } from '../lib/backStack'
import { isOpen } from '../lib/order'
import { daysBetween, loadDue } from '../lib/reminders'
import { fitsPatch, numberWords, numbersOf } from '../lib/fits'
import { partsOf, type PartGroup, type PartRow } from '../lib/parts'
import { matches, parseQuery } from '../lib/search'
import { addPartsTo } from './AddToProject'
import { PriceSheet } from '../pages/StuffPage'
import { amountText, buyLines, countText, isMeasure, keeper, kindOf, lineCost, linesByProject, matchStuff, moveItem, plannedOf, priceOf, priorityOf, priorityRank, ranOut, stockPlan, parseAmount, tracked, settled, unbuyLine, wantedCount, wasDeleted, type Need, type ShopLine } from '../lib/stuff'
import { savePaid, unbuy } from '../lib/itemActions'
import { oneCategories } from '../lib/kitManage'
import { typedMoney } from '../lib/typedMoney'
import { FactBox, FactCard, FactRow, TileBoxes, Tiles } from './Facts'
import { DatePickerSheet } from './DatePicker'
import { CategoryBox, TypeBox } from './ItemPage'
import { useLeaveGuard } from './Discard'
import { useBought } from './Bought'
import { Tap } from './Tap'
import { GrowBox } from './GrowBox'
import { Icon } from './Icon'
import { itemIcon } from './ItemIcon'
import { saveWithUndo, showToast } from './inplace'
import { AddButton, NoteBody, PageHead, SaveBar, SaveMore } from './note'
import { num, currencySign, shortDayFmt, tr } from '../i18n'

/**
 * The tools, materials and parts a project needs (PAGE-RULES 5, P2-Items): what is still to buy, then what is owned.
 * Old "tools needed" lists (job.toolIds) show here too.
 */

export type ItemKind = 'tool' | 'material' | 'part'
/** A line saved without an item remembers its own kind. */
export type NeedPart = JobPart & { kind?: ItemKind }
/** Two states only: anything a project needs and you don't own is on the wishlist. */
export type ItemState = 'owned' | 'wishlist'

const kindNames = (): Record<ItemKind, string> => ({ tool: tr('Tool'), material: tr('Material'), part: tr('Part') })
const kindFor = (n: Need): ItemKind => (n.item ? (n.item.part ? 'part' : kindOf(n.item)) : (n.part as NeedPart | undefined)?.kind ?? 'material')
/** Counted things get the number in front, "4 x bolts"; amounts with a unit come after, "Engine oil, 4 L". */
const nameOf = (n: Need) => (n.item?.unit && n.item.unit !== 'pcs' && n.qty > 0 ? `${n.name}, ${amountText(n.qty, n.item.unit)}` : n.qty > 1 ? `${num(n.qty)} x ${n.name}` : n.name)
/** You own some but not enough: only the shortage is still needed, "2 L more". */
const partShort = (n: Need) => !n.have && !!n.stock && !n.stock.enough && n.stock.short < n.qty
const number = (s: string) => Number(s.replace(',', '.')) || 0
const digits = (s: string) => s.replace(/[^\d.,]/g, '')

/** Expires within two months: said in amber, so it isn't a surprise. */
const SOON = 60
type Problem = 'lent' | 'expired' | 'low' | 'soon'
const problemOf = (t?: Tool): Problem | undefined => (t?.lentTo ? 'lent' : t?.useBy && t.useBy < today() ? 'expired' : t?.low ? 'low' : t?.useBy && daysBetween(today(), t.useBy) <= SOON ? 'soon' : undefined)

/** What this project paid for a line, when it was bought here. */
export function boughtFor(n: Need, j: Job, costs: ExtraSpend[]): { day?: string; amount?: number } | undefined {
  if (n.part?.bought) return { day: n.part.boughtAt, amount: n.part.price }
  const mine = n.item ? costs.filter((x) => x.projectId === j.id && x.itemId === n.item!.id) : []
  if (mine.length) return { day: mine.map((x) => x.day).sort().at(-1), amount: mine.reduce((a, x) => a + x.amount, 0) }
  return n.part?.unpaid ? { day: n.part.boughtAt } : undefined
}
/** Still to buy, starred first. */
export const toBuy = (needs: Need[]) => needs.filter((n) => !n.have).sort((a, b) => priorityRank(a.item) - priorityRank(b.item) || a.name.localeCompare(b.name))
/** The Wishlist's own line for something this project needs, so a tick does the same in both places. */
export function shopLine(j: Job, n: Need, lines: ShopLine[]): ShopLine {
  const short = n.stock && !n.stock.enough ? n.stock.short : undefined
  return lines.find((l) => l.job?.id === j.id && (n.item ? l.item?.id === n.item.id : l.partId === n.part?.id))
    ?? { key: n.key, name: n.name, sub: '', price: n.price, qty: short ? 1 : n.qty, item: n.item, job: j, partId: short ? undefined : n.part?.id, short, section: n.kind }
}
/** Read again at the tick: the page may be a moment behind. */
export async function wishlistNow() {
  const [t, x, v] = await Promise.all([db.tools.toArray(), db.jobs.toArray(), db.vehicles.toArray()])
  return linesByProject(buyLines(t, x, v), t, x, v)
}

export const Head = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="flex items-center gap-3 min-h-11"><h2 className="flex-1 min-w-0 py-2.5 text-[19px] leading-tight">{children}</h2>{action}</div>

/** The Items tab: tick what you bought, untick what goes back. A row opens the item itself. */
export function ProjectItems({ j, needs, jobs, costs, over, cash }: { j: Job; needs: Need[]; jobs: Job[]; costs: ExtraSpend[]; over: boolean; cash: (n: number) => string }) {
  const nav = useNavigate(), buying = useBought()
  const [pricing, setPricing] = useState<ShopLine>()
  const categories = useLiveQuery(async () => new Map((await db.categories.toArray()).map((c) => [c.id, c])))
  const need = over ? [] : toBuy(needs), total = plannedOf(need)
  const owned = needs.filter((n) => !need.includes(n))
    .sort((a, b) => Number(!!problemOf(b.item)) - Number(!!problemOf(a.item)) || Number(!!boughtFor(b, j, costs)) - Number(!!boughtFor(a, j, costs)) || a.name.localeCompare(b.name))
  const add = <AddButton label={tr('Add item')} onClick={() => nav(`/jobs/${j.id}?tab=items&add=item`)}>{tr('Item')}</AddButton>
  const open = (n: Need) => nav(n.item ? `/stuff?item=${n.item.id}` : `/stuff?job=${j.id}&part=${n.part!.id}`)
  /** Bought here and deleted from the inventory since: there is nothing to open. */
  const gone = (n: Need) => !n.item && wasDeleted(n.part)
  const alsoFor = (id?: string) => (id ? jobs.filter((x) => x.id !== j.id && isOpen(x) && (x.toolIds.includes(id) || x.parts.some((p) => p.itemId === id && !p.bought && p.used === undefined))) : [])

  const tick = (n: Need, on: boolean, onClick: () => void) => (
    <button type="button" role="checkbox" aria-checked={on} aria-label={tr('{x} is bought', { x: n.name })} className="shrink-0 w-11 h-12 -ms-[9px] flex items-center justify-center" onClick={onClick}>
      <span className={`tick ${on ? '!border-success' : ''}`}>{on && <Icon name="check" size={18} />}</span>
    </button>
  )
  const line = 'flex-1 min-w-0 min-h-14 flex items-center gap-3 py-1.5'
  /** `onPrice`: the price is its own button, for the small box; the rest of the row still opens the item. */
  const row = (n: Need, lead: ReactNode, name: ReactNode, sub: ReactNode, price: ReactNode, end: ReactNode, onPrice?: () => void) => {
    const body = <>
        <span className="flex-1 min-w-0"><span className="block leading-snug break-words">{name}</span>{sub && <span className="block mt-0.5 text-sm leading-snug text-muted">{sub}</span>}</span>
        {price && !onPrice && <span className="text-[15px] tabular shrink-0">{price}</span>}
        {!end && !onPrice && (gone(n) ? <span className="w-5 shrink-0" /> : <Icon name="chevron" size={20} className="text-muted shrink-0" />)}
    </>
    return <li key={n.key} className="note-line flex items-center gap-1">
      {lead}
      {gone(n) ? <div className={line}>{body}</div> : <Tap className={line} onClick={() => open(n)}>{body}</Tap>}
      {onPrice && <span className="shrink-0 flex items-center gap-2">
        <button type="button" className="min-h-11 min-w-11 text-end text-[15px] tabular" aria-label={`${n.name}: ${lineCost(n) == null ? tr('Add price') : cash(lineCost(n)!)}`} onClick={onPrice}>{price}</button>
        {/* The arrow opens the item, as the row does: one way in for a screen reader. */}
        <button type="button" tabIndex={-1} aria-hidden="true" className="w-7 min-h-14 -me-1 flex items-center justify-center text-muted" onClick={() => open(n)}><Icon name="chevron" size={20} /></button>
      </span>}
      {end}
    </li>
  }

  function wanted(n: Need) {
    const also = alsoFor(n.item?.id), cost = lineCost(n)
    const sub = [kindNames()[kindFor(n)], numbersOf(n.item)[0]?.number, partShort(n) ? tr('{x} more', { x: countText(n.stock!.short, n.item?.unit) }) : '', also.length === 1 ? tr('also for {x}', { x: also[0].title }) : also.length ? tr('also for {n} projects', { n: also.length }) : '']
    const star = priorityOf(n.item) === 'high' && <span className="inline-block align-[-3px] ms-1.5 text-warning" role="img" aria-label={tr('Buy first')}><Icon name="starFill" size={16} /></span>
    return row(n, tick(n, false, () => void wishlistNow().then((lines) => buying.buy(shopLine(j, n, lines)))), <>{partShort(n) ? n.name : nameOf(n)}{star}</>, sub.filter(Boolean).join(', '), cost != null ? cash(cost) : <span className="text-primary">{tr('Add price')}</span>, null,
      () => void wishlistNow().then((lines) => setPricing(shopLine(j, n, lines))))
  }
  function had(n: Need) {
    const paid = boughtFor(n, j, costs), problem = over ? undefined : problemOf(n.item), t = n.item
    const amber = problem === 'lent' ? tr('Lent to {x}', { x: t!.lentTo!.name }) : problem === 'expired' ? tr('expired') : problem === 'low' ? tr('low') : problem === 'soon' ? tr('expires {x}', { x: shortDayFmt(t!.useBy!) }) : ''
    const plain = paid?.day ? tr('Bought {day}', { day: shortDayFmt(paid.day) }) : (!over && !t?.lentTo && t?.where) || (amber ? '' : [kindNames()[kindFor(n)], numbersOf(t)[0]?.number].filter(Boolean).join(', '))
    const lead = paid && !over ? tick(n, true, () => void (t ? putBack(t) : unbuyLine(j.id, n.part!.id).then((undo) => showToast(tr('Back on the wishlist'), undo))))
      : <span className="shrink-0 w-11 h-12 -ms-[9px] flex items-center justify-center text-success">{over ? n.have && <Icon name="check" size={20} /> : <Icon name={itemIcon(categories?.get(t?.categoryId ?? '')?.name, t)} size={20} className="text-muted" />}</span>
    const cross = !paid && !over && <button type="button" className="shrink-0 w-11 h-11 -me-3 flex items-center justify-center text-muted" aria-label={tr('Take {x} off this project', { x: n.name })} onClick={() => void remove(n)}><Icon name="close" size={18} /></button>
    return row(n, lead, nameOf(n), <>{plain}{gone(n) && `, ${tr('no longer in Inventory')}`}{amber && <span className="text-warning">{plain ? ', ' : ''}{amber}</span>}</>, paid?.amount != null ? cash(paid.amount) : '', cross)
  }
  async function putBack(t: Tool) {
    const { undo, stays } = await unbuy(t)
    showToast(stays ? tr('Returned. {x} stays in Owned.', { x: amountText(stays, t.unit) }) : tr('Back on the wishlist'), undo)
  }
  const remove = (n: Need) => saveWithUndo(db.jobs, j.id, n.part ? { parts: j.parts.filter((p) => p.id !== n.part!.id) } : { toolIds: j.toolIds.filter((x) => x !== n.item!.id) }, tr('Removed'))

  return (
    <>
      {buying.sheet}
      <PriceSheet line={pricing} onClose={() => setPricing(undefined)} />
      {!over && <Head action={add}>{!needs.length ? tr('Items') : !need.length ? tr('Nothing left to buy') : total > 0 ? tr('To buy, {x}', { x: cash(total) }) : tr('Items to buy')}</Head>}
      {!needs.length && <p className="text-muted py-2">{over ? tr('No items') : tr('No items yet')}</p>}
      {need.length > 0 && <ul>{need.map(wanted)}</ul>}
      {owned.length > 0 && <div className={over ? '' : 'mt-4'}>
        <Head>{over ? tr('Items') : tr('Owned, {n}', { n: owned.length })}</Head>
        <ul>{owned.map(had)}</ul>
        {!over && owned.some((n) => boughtFor(n, j, costs)) && <p className="text-sm text-muted pt-2.5">{tr('Untick to put it back on the wishlist.')}</p>}
      </div>}
    </>
  )
}

function StateMark({ state }: { state: ItemState | 'listed' }) {
  if (state === 'listed') return <span className="shrink-0 text-[15px] font-semibold text-muted">{tr('Not owned')}</span>
  const look = {
    owned: { icon: 'check' as const, text: tr('Owned'), tone: 'text-success' },
    wishlist: { icon: 'cart' as const, text: tr('Wishlist'), tone: 'text-primary' },
  }[state]
  return <span className={`shrink-0 flex items-center gap-1.5 text-[15px] font-semibold ${look.tone}`}><Icon name={look.icon} size={17} />{look.text}</span>
}

const newItem = async (name: string, kind: ItemKind, categoryId: string, price: number | undefined, vehicleId: string | undefined, qty?: number): Promise<Tool> => {
  const t = now()
  const item: Tool = { id: newId(), name, kind: kind === 'tool' ? 'tool' : 'material', part: kind === 'part' || undefined, categoryId, state: 'wishlist', price, vehicleId: kind === 'tool' ? undefined : vehicleId, createdAt: t, updatedAt: t }
  // A new part also goes on the vehicle's parts list; the project's need is what puts it on the wishlist.
  if (kind === 'part' && vehicleId) Object.assign(item, { state: 'listed' }, fitsPatch([{ vehicleId, qty }]))
  await db.tools.add(item)
  return item
}
/** "I already own it" keeps how many: 4 clips stay "4 pcs", 4 clamps are 4. */
async function keepQty(id: string, qty: number) {
  const t = await db.tools.get(id)
  if (t && kindOf(t) === 'tool') { if (qty > 1 && t.amount == null) await db.tools.update(id, { amount: qty }) }
  else if (t && qty > 0 && t.amount == null && !t.ownedDetail) await db.tools.update(id, { amount: qty, unit: t.unit ?? 'pcs' })
}
/** Words of a title that say what is done, not to what: "Change front brakes" is about brakes. */
const FILLER = new Set(['change', 'replace', 'new', 'fix', 'fit', 'check', 'and', 'the', 'for', 'front', 'rear', 'left', 'right', 'schimb', 'schimbat', 'inlocuire', 'inlocuit', 'repara', 'fata', 'spate', 'stanga', 'dreapta', 'nou', 'noi'])
const words = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !FILLER.has(w))
/** "brake" is "brakes", "frane" is "frana". */
const alike = (a: string, b: string) => { const n = Math.min(a.length, b.length); return a === b || (n > 3 && Math.abs(a.length - b.length) < 2 && a.slice(0, n - 1) === b.slice(0, n - 1)) }
/** The group named like the project comes first, the others keep their order. */
function forProject(groups: PartGroup[], title: string) {
  const mine = words(title), hit = (g: PartGroup) => Number(!!g.key && words(g.title).some((w) => mine.some((m) => alike(w, m))))
  return [...groups].sort((a, b) => hit(b) - hit(a))
}

/** The vehicle's parts, to tick (E3-Pick). */
function PartPicks({ title, groups, picked, onPick }: { title: string; groups: PartGroup[]; picked: Set<string>; onPick: (id: string) => void }) {
  const tone = { enough: 'text-success', wishlist: 'text-primary', some: 'text-warning', low: 'text-warning', none: '' }
  return (
    <section className="mt-1">
      <h2 className="text-[19px] leading-snug break-words">{title}</h2>
      {groups.map((g) => <div key={g.key}>
        <h3 className="text-sm font-semibold text-muted pt-3.5 pb-1.5">{g.title}</h3>
        <ul className="-mx-4">{g.rows.map((r) => {
          const on = picked.has(r.item.id)
          return <li key={r.item.id} className={on ? 'bg-base-300' : ''}>
            <button type="button" role="checkbox" aria-checked={on} className="w-full min-h-[60px] px-4 flex items-center gap-3 text-start" onClick={() => onPick(r.item.id)}>
              <span className={`w-[26px] h-[26px] shrink-0 rounded-full border-2 flex items-center justify-center ${on ? 'border-primary bg-primary text-primary-content' : 'border-muted'}`}>{on && <Icon name="check" size={18} />}</span>
              <span className="note-line flex-1 min-w-0 self-stretch flex items-center gap-3 py-2">
                <span className="flex-1 min-w-0"><span className="block font-semibold leading-snug break-words">{r.name}</span>{r.number && <span className="block mt-0.5 text-sm leading-snug text-muted break-all">{r.number}</span>}</span>
                {r.text && <span className={`shrink-0 max-w-[40%] text-end text-sm font-semibold ${tone[r.state]}`}>{r.text}</span>}
              </span>
            </button>
          </li>
        })}</ul>
      </div>)}
    </section>
  )
}

/** N4: looks through what you own and your wishlist first, so nothing is bought twice. */
export function AddItemPage({ j, tools, needs, jobs, vehicles }: { j: Job; tools: Tool[]; needs: Need[]; jobs: Job[]; vehicles: Vehicle[] }) {
  const back = useBack(`/jobs/${j.id}?tab=items`)
  const guard = useLeaveGuard(), nameBox = useRef<HTMLTextAreaElement>(null)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<ItemKind>('tool'), [qty, setQty] = useState(''), [cat, setCat] = useState(''), [price, setPrice] = useState(''), [own, setOwn] = useState(false), [day, setDay] = useState(''), [dayOpen, setDayOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<Tool>(), [much, setMuch] = useState('')
  const [ticked, setTicked] = useState(new Set<string>())
  const due = useLiveQuery(() => loadDue(j.vehicleId), [j.vehicleId])
  useEffect(() => { scrollTo(0, 0) }, [])
  const typed = name.trim(), categories = useLiveQuery(async () => oneCategories(await db.categories.orderBy('order').toArray(), await db.tools.toArray()))
  const same = tools.find((t) => t.name.toLowerCase() === typed.toLowerCase())
  // The parts of this vehicle that aren't on the project yet.
  const vehicle = vehicles.find((v) => v.id === j.vehicleId)
  const onProject = (id: string) => j.toolIds.includes(id) || j.parts.some((p) => p.itemId === id)
  const parts = vehicle ? forProject(partsOf(vehicle, { tools: tools.filter((t) => !onProject(t.id)), jobs, vehicles, due }), j.title) : []
  const partRows = parts.flatMap((g) => g.rows), hasParts = partRows.length > 0
  const query = parseQuery(typed)
  // A ticked part stays in sight while typing.
  const shown = typed ? parts.map((g) => ({ ...g, rows: g.rows.filter((r) => ticked.has(r.item.id) || matches(query, `${r.item.name} ${numberWords(r.item)}`)) })).filter((g) => g.rows.length) : parts
  const found = typed.length > 1 ? matchStuff(tools, typed).filter((t) => !partRows.some((r) => r.item.id === t.id)).slice(0, 4) : []
  const samePart = same && partRows.find((r) => r.item.id === same.id)
  const count = ticked.size + (typed && !(samePart && ticked.has(samePart.item.id)) ? 1 : 0)
  const onWishlist = new Set(buyLines(tools, jobs, vehicles).flatMap((l) => (l.item ? [l.item.id] : [])))
  const stateOf = (t: Tool): ItemState | 'listed' => (t.state === 'owned' && !ranOut(t) ? 'owned' : t.state === 'listed' && !onWishlist.has(t.id) ? 'listed' : 'wishlist')
  function toggle(id: string) {
    guard.touch()
    setTicked((was) => { const next = new Set(was); if (!next.delete(id)) next.add(id); return next })
  }

  const counts = (t: Tool) => !isMeasure(t.unit)
  /** The first project of something on the wishlist needs as many as it says there. */
  const wantedFor = (t: Tool) => (jobs.some((x) => isOpen(x) && (x.toolIds.includes(t.id) || x.parts.some((p) => p.itemId === t.id && !settled(p)))) ? 1 : wantedCount(t) || 1)
  const asks = (t: Tool) => kindOf(t) === 'material'
  /** A tool goes straight on. A material or part first asks how much (N6). */
  function tap(t: Tool) {
    if (!asks(t) || needs.some((x) => x.item?.id === t.id && !x.part?.bought)) return void add(t)
    guard.touch()
    setPicked(t)
    setMuch(counts(t) ? String(wantedFor(t)) : '')
  }
  /** What would still have to be bought, with what other projects already need of it taken into account. */
  function shortOf(t: Tool) {
    if (!tracked(t) || !(number(much) > 0)) return 0
    const line: JobPart = { id: 'new-line', itemId: t.id, name: t.name, bought: false, qty: number(much) }
    const all = jobs.map((x) => (x.id === j.id ? { ...x, parts: [...x.parts, line] } : x))
    return stockPlan(all, tools, vehicles).byPart.get(line.id)?.short ?? 0
  }

  /** The Quantity box of a new item: a number, or a number with its unit. */
  const read = kind === 'tool' ? undefined : parseAmount(qty.trim())
  const much_ = { amount: read?.amount ?? (number(qty.replace(/[^\d.,]/g, '')) || 1), unit: read?.unit === 'pcs' ? undefined : read?.unit }
  /** Still to buy, the price is for one. Paid is for all of it, as in Owned. */
  const several = !isMeasure(much_.unit) && much_.amount > 1, eachPrice = several && !own

  const priceLabel = `${eachPrice ? tr('Price each') : own ? tr('Price paid') : tr('Price')}, ${currencySign()}`

  /** Puts on the project: one you have already or a new one, and whatever is ticked. One Undo for all of it. */
  async function add(item: Tool | undefined, more = false) {
    if (busy) return
    setBusy(true)
    guard.release()
    const undo = await keeper()
    // A part of this vehicle typed in full is the same as ticking it.
    const asPart = partRows.find((r) => r.item.id === item?.id)
    const extra: PartRow[] = partRows.filter((r) => ticked.has(r.item.id) || r === asPart)
    const main = asPart ? undefined : item
    const there = main && needs.some((x) => x.item?.id === main.id && !x.part?.bought)
    if (there && !extra.length) { showToast(tr('{x} is already on this project', { x: main.name })); back(); return }
    if (!there && (main || (typed && !asPart))) {
      const n = !main ? much_.amount : !asks(main) ? wantedFor(main) : number(much) || (tracked(main) ? 0 : 1)
      const cost = main || price === '' ? undefined : Number(price)
      const made = main ? undefined : await newItem(typed, kind, cat, own ? undefined : cost, j.vehicleId, qty.trim() ? much_.amount : undefined)
      // "4 L" keeps its unit.
      if (made && much_.unit) { made.unit = much_.unit; await db.tools.update(made.id, { unit: much_.unit }) }
      if (made && own) { await moveItem(made, 'owned'); await keepQty(made.id, n); if (cost) await savePaid(made.id, cost, day || undefined) }
      const use = (main ?? made)!
      const line: NeedPart = { id: newId(), itemId: use.id, name: use.name, price: own && !main ? undefined : cost ?? priceOf(use), url: use.url, bought: false, qty: n > 0 || main ? n : 1 }
      const fresh = await db.jobs.get(j.id)
      await db.jobs.update(j.id, { parts: [...(fresh?.parts ?? j.parts), line], updatedAt: now() })
    }
    await addPartsTo(j.id, extra)
    showToast(tr('Saved'), undo)
    if (!more) { back(); return }
    // Type and Category stay for the next one.
    setName(''); setQty(''); setPrice(''); setOwn(false); setDay(''); setPicked(undefined); setTicked(new Set()); setBusy(false)
    nameBox.current?.focus(); scrollTo(0, 0)
  }
  function submit() {
    if (picked) void add(picked)
    else if (samePart) void add(samePart.item)
    else if (same) tap(same)
    else if (typed || ticked.size) void add(undefined)
  }

  const fresh = !same && !picked && (!hasParts || !!typed)
  const newBoxes = fresh && <>
    {typed && found.length > 0 && <h2 className="text-[17px] leading-snug break-words mt-3">{tr('Or add "{x}" as new', { x: typed })}</h2>}
    <FactRow><CategoryBox value={cat} categories={categories ?? []} onChange={(c) => { guard.touch(); setCat(c) }} /></FactRow>
    <FactRow><TypeBox value={kind} onChange={(k) => { guard.touch(); setKind(k) }} />{own ? <FactBox label={tr('Bought')} as="div"><button type="button" className="box-in" aria-label={`${tr('Bought')}: ${day ? shortDayFmt(day) : tr('Not set')}`} onClick={() => setDayOpen(true)}><span className="flex items-center justify-between gap-2">{day ? shortDayFmt(day) : <span className="text-muted font-normal">{tr('Not set')}</span>}<Icon name="event" size={19} className="text-muted shrink-0 max-[359px]:!hidden" /></span></button></FactBox> : <div className="fact" />}</FactRow>
    {own && !day && number(price) > 0 && <p className="text-sm text-muted -mt-1 mb-2">{tr("Without a date it isn't in Spending.")}</p>}
  </>
  const picks = shown.length > 0 && <PartPicks title={tr('Parts for {x}', { x: vehicle!.nickname })} groups={shown} picked={ticked} onPick={toggle} />

  return (
    <>
      <PageHead back={`/jobs/${j.id}?tab=items`} title={tr('Add item')} sub={j.title} />
      <NoteBody>
        <form id="item-form" onSubmit={(e) => { e.preventDefault(); submit() }} onChange={guard.touch} className="flex flex-col gap-2">
          <FactCard><FactRow><FactBox label={tr('Name')}><GrowBox box={nameBox} className="box-in" autoFocus={!hasParts} placeholder={hasParts ? tr('Type a name, or pick below') : undefined} value={name} onChange={(e) => { setName(e.target.value); setPicked(undefined) }} /></FactBox></FactRow>
          {found.length > 0 && <div role="group" className={same ? 'pb-2' : ''} aria-label={tr('Already in your list, tap to add')}>
            <span className="block text-sm text-muted">{tr('Already in your list, tap to add')}</span>
            <ul>{found.map((t) => {
              const sub = [t.state === 'owned' ? [tracked(t) ? amountText(t.amount!, t.unit) : '', t.where].filter(Boolean).join(', ') : kindNames()[t.part ? 'part' : kindOf(t)], t.lentTo ? tr('Lent to {x}', { x: t.lentTo.name }) : ''].filter(Boolean).join(', ')
              const open = picked?.id === t.id, short = open ? shortOf(t) : 0
              return (
                <li key={t.id} className={open ? 'bg-base-300 rounded-[10px] px-2.5 pb-2 -mx-2.5' : ''}>
                  <button type="button" aria-expanded={asks(t) ? open : undefined} className={`note-row ${open ? '' : 'note-line'}`} onClick={() => tap(t)}>
                    <span className="flex-1 min-w-0 py-1"><span className="block font-semibold leading-snug break-words">{t.name}</span>{sub && <span className="block text-sm text-muted">{sub}</span>}</span>
                    <StateMark state={stateOf(t)} />
                  </button>
                  {open && <>
                    <label className="block text-sm text-muted pb-1" htmlFor="much">{tr('How much does this project need?')}</label>
                    <div className="flex items-center gap-3">
                      <input id="much" autoFocus className="box tabular !w-24" inputMode="decimal" value={much} onChange={(e) => setMuch(digits(e.target.value))} />
                      <span className="flex-1">{t.unit ?? ''}</span>
                      <button type="submit" className="btn btn-primary min-h-12 px-6" disabled={busy}>{tr('Add')}</button>
                    </div>
                    {short > 0 && <p className="text-warning text-[15px] pt-2">{tr('{x} short. That goes on your wishlist.', { x: amountText(short, t.unit) })}</p>}
                  </>}
                </li>
              )
            })}</ul>
          </div>}
          {!hasParts && newBoxes}
          </FactCard>
          {picks}
          {hasParts && newBoxes && <FactCard>{newBoxes}</FactCard>}
          {fresh && <>
            <Tiles>
              <TileBoxes icon="cart" label={priceLabel} note={eachPrice && number(price) > 0 ? `${num(much_.amount)} x ${gbp(number(price))} = ${gbp(much_.amount * number(price))}` : own && several ? tr('for all {n}', { n: much_.amount }) : undefined}><input className="box-in tabular" inputMode="decimal" aria-label={priceLabel} value={price} onChange={(e) => setPrice(typedMoney(e.target.value))} /></TileBoxes>
              <TileBoxes icon="box" label={tr('Quantity')}><input className="box-in" aria-label={tr('Quantity')} value={qty} placeholder={kind === 'tool' ? '1' : tr('e.g. 4 L')} onChange={(e) => setQty(e.target.value.replace(/[^\d.,\p{L} ]/gu, ''))} /></TileBoxes>
            </Tiles>
            <div role="group" aria-label={tr('Add to wishlist')} className="flex gap-2">
              <button type="button" className="choice" aria-pressed={!own} onClick={() => setOwn(false)}>{tr('Add to wishlist')}</button>
              <button type="button" className="choice" aria-pressed={own} onClick={() => { guard.touch(); setOwn(true) }}>{tr('I already own it')}</button>
            </div>
            <SaveMore disabled={!typed || busy} onClick={() => void add(undefined, true)} />
          </>}
        </form>
      </NoteBody>
      <DatePickerSheet open={dayOpen} title={tr('Bought')} value={day || undefined} max={today()} onPick={(d) => { guard.touch(); setDay(d ?? '') }} onClose={() => setDayOpen(false)} />
      <SaveBar form="item-form" disabled={!count || busy} label={ticked.size ? tr('Add {n}', { n: count }) : hasParts && !typed ? tr('Add') : undefined} back={`/jobs/${j.id}?tab=items`} />
    </>
  )
}
