import { useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, today, type Category, type ExtraSpend, type Job, type Tool } from '../db'
import { useBought } from '../components/Bought'
import { Icon } from '../components/Icon'
import { PickerList, Sheet, showToast } from '../components/inplace'
import { ItemIcon } from '../components/ItemIcon'
import { ItemPage } from '../components/ItemPage'
import { CheckGrid, FilterChips, FilterEnd, ListBar, SearchBox, Segments, SortSheet, useSort, type CheckOption, type SortOption } from '../components/ListBar'
import { ManageCategoriesSheet, ManagePlacesSheet } from '../components/ManageKit'
import { AddButton, DockSlot, FormField, NoteBody, PageHead, SaveButton } from '../components/note'
import { PageTabs, usePageTab } from '../components/PageTabs'
import { Tap } from '../components/Tap'
import { useBackCloses } from '../lib/backCloses'
import { buyMany, deleteItems, deleteLines, setLocation, setPlanned } from '../lib/itemActions'
import { oneCategories, placeCounts, usePlaces } from '../lib/kitManage'
import { filterCount, inPlaces, NONE, noFilter, samePlace, toggled, type KitFilter, type Only } from '../lib/kitFilter'
import { projectsInOrder } from '../lib/order'
import { numberWords } from '../lib/fits'
import { matches, parseQuery } from '../lib/search'
import { amountText, askedFor, buyLines, cartQty, countName, finished, isMeasure, kindOf, lineTotal, linesToGo, moreText, onHand, parseAmount, priceOf, priorityOf, ranOut, starLine, stockPlan, typeOf, type ItemType, type ShopLine } from '../lib/stuff'
import { typedMoney } from '../lib/typedMoney'
import { currency, currencySign, fmtDate, moneyOf, num, tr, trv } from '../i18n'

/**
 * Inventory (PAGE-RULES 6, L1 to L4, L9, L11, L12): Owned and the Wishlist, with the same search, filter, sort and select.
 * One item is a page of its own on this address: ?item=<id>, ?add=got|buy, or ?job=&part= for a project's own line.
 */
export function StuffPage() {
  const [params] = useSearchParams()
  const add = params.get('add'), item = params.get('item'), part = params.get('part')
  if (add || item || part) return <ItemPage key={`${item}-${part}-${add}-${params.get('n') ?? ''}`} add={add === 'buy' ? 'buy' : add ? 'got' : undefined} id={item ?? undefined} jobId={params.get('job') ?? undefined} partId={part ?? undefined} />
  return <Lists />
}

type Tab = 'got' | 'buy'
type OwnedSort = 'name' | 'quantity' | 'price' | 'added'
type WishSort = 'priority' | 'name' | 'price' | 'added'
const nameWays: [string, string] = [tr('A to Z'), tr('Z to A')], addedWays: [string, string] = [tr('Newest first'), tr('Oldest first')]
const ownedSorts: SortOption<OwnedSort>[] = [
  { value: 'name', label: tr('Name'), ways: nameWays }, { value: 'quantity', label: tr('Quantity'), ways: [tr('Least first'), tr('Most first')] },
  { value: 'price', label: tr('Price'), ways: [tr('Highest first'), tr('Lowest first')] }, { value: 'added', label: tr('Date added'), ways: addedWays },
]
const wishSorts: SortOption<WishSort>[] = [
  { value: 'priority', label: tr('Priority'), ways: [tr('Starred first'), tr('Starred last')] }, { value: 'name', label: tr('Name'), ways: nameWays },
  { value: 'price', label: tr('Price'), ways: [tr('Highest first'), tr('Lowest first')] }, { value: 'added', label: tr('Date added'), ways: addedWays },
]
const typeNames: Record<ItemType, string> = { tool: tr('Tools'), material: tr('Materials'), part: tr('Parts') }
const onlyNames: Record<Only, string> = { lent: tr('Lent out'), low: tr('Low stock'), details: tr('Needs details'), price: tr('No price') }

/** Search and filter of each list, for as long as the app is open: opening an item and coming back keeps them. */
const kept: Record<Tab, { q: string; filter: KitFilter }> = { got: { q: '', filter: noFilter }, buy: { q: '', filter: noFilter } }

/** Values that are missing go last, whichever way round. */
function by<T>(value: (x: T) => number | string | undefined, turned: boolean, start: 1 | -1 = 1) {
  const dir = (turned ? -1 : 1) * start
  return (a: T, b: T) => {
    const x = value(a), y = value(b)
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    return dir * (typeof x === 'string' ? x.localeCompare(y as string, undefined, { sensitivity: 'base', numeric: true }) : x - (y as number))
  }
}
const lowerFirst = (s?: string) => s && s[0].toLocaleLowerCase() + s.slice(1)

/** What needs you, said in amber at the end of an Owned row. */
function alertOf(t: Tool): string | undefined {
  if (t.lentTo) return tr('Lent to {name}', { name: t.lentTo.name })
  if (ranOut(t)) return tr('None left')
  if (t.low) return tr('Low')
  const days = t.useBy ? (Date.parse(t.useBy) - Date.parse(today())) / 864e5 : Infinity
  return days < 0 ? tr('Out of date') : days <= 60 ? tr('Use by {x}', { x: fmtDate(t.useBy!, { day: 'numeric', month: 'short' }) }) : undefined
}
/** Never a number alone: one of something says nothing, more get their unit. */
const pieces = (n: number, unit = 'pcs') => (n === 1 && unit === 'pcs' ? '' : amountText(n, unit))
const amountOf = (t: Tool) => (kindOf(t) !== 'material' ? (t.amount ?? 1) > 1 ? pieces(t.amount!, t.unit) : '' : t.amount != null && t.trackAmount !== false ? pieces(t.amount, t.unit) : /^\d+$/.test(t.ownedDetail?.trim() ?? '') ? pieces(Number(t.ownedDetail)) : t.ownedDetail ?? '')

/** What was paid for each item last: on the item, or in the newest cost or project line that bought it. */
function paidFor(tools: Tool[], jobs: Job[], costs: ExtraSpend[]) {
  const last = new Map<string, { day: string; buy?: string; sum: number }>()
  const put = (id: string, day: string, sum: number, buy?: string) => {
    const x = last.get(id)
    if (x && buy && x.buy === buy) x.sum += sum
    else if (!x || day > x.day) last.set(id, { day, buy, sum })
  }
  for (const t of tools) if (t.paid != null) put(t.id, t.boughtAt ?? t.createdAt, t.paid)
  for (const c of costs) if (c.itemId) put(c.itemId, c.day, c.amount, c.buyId)
  for (const j of jobs) for (const p of j.parts) if (p.itemId && p.bought && p.price != null) put(p.itemId, p.boughtAt ?? j.createdAt, p.price, p.buyId)
  return last
}

function Lists() {
  const [params] = useSearchParams(), nav = useNavigate(), bought = useBought()
  const [tab, setTab] = usePageTab<Tab>(['got', 'buy'], 'got', ['hi', 'q'])
  const [state, setState] = useState(() => { const q = params.get('q'); if (q != null) kept[tab] = { q, filter: noFilter }; return kept })
  const { q, filter } = state[tab]
  const change = (x: Partial<{ q: string; filter: KitFilter }>) => { kept[tab] = { ...kept[tab], ...x }; setState({ ...kept }) }
  const setFilter = (x: Partial<KitFilter>) => change({ filter: { ...filter, ...x } })
  const ownedSort = useSort<OwnedSort, 'place' | 'cat' | 'none'>('stuff.owned', 'name', 'none')
  const wishSort = useSort<WishSort, 'project' | 'cat' | 'none'>('stuff.wish', 'priority', 'project')
  const [sheet, setSheet] = useState<null | 'filter' | 'sort' | 'cats' | 'places' | 'where'>(null)
  const [pricing, setPricing] = useState<ShopLine>()
  /** The screen width at which the two tabs didn't fit beside the word Add. */
  const [noRoom, setNoRoom] = useState(0)
  const [picked, setPicked] = useState<Set<string> | null>(null)
  useBackCloses(!!picked, () => setPicked(null))
  const data = useLiveQuery(async () => ({
    tools: await db.tools.toArray(), jobs: await db.jobs.toArray(), vehicles: await db.vehicles.toArray(), costs: await db.spends.toArray(),
    categories: await db.categories.orderBy('order').toArray(),
  }), [])
  // Other pages add something and land here with ?hi=<id>: show it.
  const hi = params.get('hi')
  useEffect(() => {
    if (!hi || !data) return
    const t = setTimeout(() => { const el = document.getElementById(`kit-${hi}`); el?.scrollIntoView({ block: 'center' }); el?.classList.add('kit-new') }, 120)
    return () => clearTimeout(t)
  }, [hi, !data]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <PageHead title={tr('My stuff')} />
  const { tools, jobs, vehicles } = data
  const categories = oneCategories(data.categories, tools), known = new Set(categories.flatMap((c) => c.ids))
  const catOf = (t?: Tool) => categories.find((c) => c.ids.includes(t?.categoryId ?? ''))
  const catName = (t?: Tool) => trv(catOf(t)?.name)
  // One spelling per location in the rows too.
  const spelled = new Map([...placeCounts(tools.map((t) => t.where)).keys()].map((w) => [w.toLocaleLowerCase(), w]))
  const placeOf = (t: Tool) => spelled.get(t.where?.trim().toLocaleLowerCase() ?? '')

  // ---------- What is in each list ----------
  const owned = tools.filter((t) => t.state === 'owned')
  const lines = buyLines(tools, jobs, vehicles), order = projectsInOrder(jobs, vehicles), stock = stockPlan(jobs, tools, vehicles)
  /** The projects a line is for, the one you get to first in front. */
  const projectsOf = (l: ShopLine): Job[] => {
    const t = l.item
    if (!t) return l.job ? [l.job] : []
    const ids = new Set(l.short != null ? stock.short.get(t.id)?.jobs.map((j) => j.id)
      : t.state === 'owned' ? [] : jobs.filter((j) => !finished(j) && (j.toolIds.includes(t.id) || j.parts.some((p) => p.itemId === t.id && !p.bought && typeof p.used !== 'number'))).map((j) => j.id))
    return order.filter((j) => ids.has(j.id))
  }
  const forWhat = new Map(lines.map((l) => [l.key, projectsOf(l)]))
  const typeFor = (l: ShopLine): ItemType => (l.item ? typeOf(l.item) : (jobs.flatMap((j) => j.parts).find((x) => x.id === l.partId) as { kind?: ItemType } | undefined)?.kind ?? 'material')

  const query = parseQuery(q)
  const found = (t: Tool | undefined, name: string, more: string[] = []) => !query.words.length || matches(query, name, catName(t), t?.where, t?.notes, numberWords(t), t?.ownedDetail, t?.lentTo?.name, ...more)
  const inCats = (t?: Tool) => !filter.cats.length || filter.cats.some((c) => (c === NONE ? !known.has(t?.categoryId ?? '') : categories.find((x) => x.id === c)?.ids.includes(t?.categoryId ?? '')))
  const has: Record<Only, (t?: Tool, l?: ShopLine) => boolean> = { lent: (t) => !!t?.lentTo, low: (t) => !!t && (!!t.low || ranOut(t)), details: (t) => !!t?.needsDetails, price: (_, l) => !!l && lineTotal(l) == null }
  const inOnly = (t?: Tool, l?: ShopLine) => !filter.only.length || filter.only.some((o) => has[o](t, l))

  const paid = paidFor(tools, jobs, data.costs)
  const byName = by<{ name: string }>((x) => x.name, false)
  const ownedBy = {
    name: by<Tool>((t) => t.name, ownedSort.turned), quantity: by<Tool>((t) => (t.low ? 0 : kindOf(t) === 'tool' ? t.amount ?? 1 : t.amount), ownedSort.turned),
    price: by<Tool>((t) => paid.get(t.id)?.sum, ownedSort.turned, -1), added: by<Tool>((t) => t.createdAt, ownedSort.turned, -1),
  }[ownedSort.by]
  const got = owned.filter((t) => found(t, t.name) && (!filter.type || typeOf(t) === filter.type) && inCats(t) && inPlaces(t, filter.places) && inOnly(t)).sort((a, b) => ownedBy(a, b) || byName(a, b))
  const wishBy = {
    priority: by<ShopLine>((l) => Number(priorityOf(l.item) === 'high'), wishSort.turned, -1), name: by<ShopLine>((l) => l.name, wishSort.turned),
    price: by<ShopLine>(lineTotal, wishSort.turned, -1), added: by<ShopLine>((l) => l.item?.createdAt ?? l.job?.createdAt, wishSort.turned, -1),
  }[wishSort.by]
  const wish = lines.filter((l) => { const on = forWhat.get(l.key)!; return found(l.item, l.name, on.map((j) => j.title)) && (!filter.type || typeFor(l) === filter.type) && inCats(l.item) && inOnly(l.item, l)
    && (!filter.projects.length || filter.projects.some((p) => (p === NONE ? !on.length : on.some((j) => j.id === p)))) }).sort((a, b) => wishBy(a, b) || byName(a, b))

  // The total always shows, in whole pounds. Where it needs the room, + Add is only a plus.
  const togo = linesToGo(lines), whole = togo > 0 ? moneyOf(Math.round(togo), currency) : '', withSum = tab === 'buy' && whole ? `${lines.length}, ${whole}` : ''
  const tight = tab === 'buy' && !!whole && innerWidth < (whole.length > 5 ? 420 : 390)

  const shownCount = tab === 'got' ? got.length : wish.length, allCount = tab === 'got' ? owned.length : lines.length
  const loose = owned.filter((t) => t.needsDetails).length

  // ---------- Groups ----------
  interface Group<T> { key: string; title?: string; to?: string; right?: string; rows: T[] }
  function grouped<T>(rows: T[], keyOf: (x: T) => string, titleOf: (k: string) => string, rank: (k: string) => number | string, right?: (rows: T[]) => string, to?: (k: string) => string | undefined): Group<T>[] {
    return [...new Set(rows.map(keyOf))].sort((a, b) => Number(a === NONE) - Number(b === NONE) || by<string>(rank, false)(a, b))
      .map((key) => { const mine = rows.filter((x) => keyOf(x) === key); return { key, title: titleOf(key), rows: mine, right: right?.(mine), to: key === NONE ? undefined : to?.(key) } })
  }
  const catTitle = (k: string) => (k === NONE ? tr('No category') : trv(categories.find((c) => c.id === k)?.name)), count = (x: unknown[]) => String(x.length)
  const sum = (x: ShopLine[]) => (x.some((l) => lineTotal(l) != null) ? gbp(linesToGo(x)) : '')
  const gotGroups: Group<Tool>[] = ownedSort.group === 'none' ? [{ key: '', rows: got }]
    : ownedSort.group === 'cat' ? grouped(got, (t) => catOf(t)?.id ?? NONE, catTitle, catTitle, count)
    : grouped(got, (t) => placeOf(t) ?? NONE, (k) => (k === NONE ? tr('No location') : k), (k) => k, count)
  const wishGroups: Group<ShopLine>[] = wishSort.group === 'none' ? [{ key: '', rows: wish }]
    : wishSort.group === 'cat' ? grouped(wish, (l) => catOf(l.item)?.id ?? NONE, catTitle, catTitle, sum)
    : grouped(wish, (l) => forWhat.get(l.key)![0]?.id ?? NONE, (k) => jobs.find((j) => j.id === k)?.title ?? tr('No project'), (k) => order.findIndex((j) => j.id === k), sum, (k) => `/jobs/${k}?tab=items`)

  // ---------- Filter ----------
  const inTab: { t?: Tool; l?: ShopLine }[] = tab === 'got' ? owned.map((t) => ({ t })) : lines.map((l) => ({ t: l.item, l }))
  const n = (test: (x: { t?: Tool; l?: ShopLine }) => boolean) => inTab.filter(test).length
  const keep = (list: CheckOption[], on: string[]) => list.filter((o) => o.count || on.includes(o.value)).sort((a, b) => b.count - a.count)
  const catOptions = [...keep(categories.map((c) => ({ value: c.id, label: trv(c.name), count: n(({ t }) => c.ids.includes(t?.categoryId ?? '')) })), filter.cats), { value: NONE, label: tr('No category'), count: n(({ t }) => !known.has(t?.categoryId ?? '')) }]
  const noPlace = n(({ t }) => !t?.where?.trim())
  const placeOptions = [...keep([...spelled.values()].map((w) => ({ value: w, label: w, count: n(({ t }) => samePlace(t?.where, w)) })), filter.places), ...(noPlace ? [{ value: NONE, label: tr('No location'), count: noPlace }] : [])]
  const noProject = lines.filter((l) => !forWhat.get(l.key)!.length).length
  const projectOptions = [...order.map((j) => ({ value: j.id, label: j.title, count: lines.filter((l) => forWhat.get(l.key)!.includes(j)).length })).filter((o) => o.count || filter.projects.includes(o.value)), ...(noProject ? [{ value: NONE, label: tr('No project'), count: noProject }] : [])]
  const onlyOptions = (tab === 'got' ? ['lent', 'low', 'details'] as const : ['price'] as const).map((o) => ({ value: o, label: onlyNames[o], count: n(({ t, l }) => has[o](t, l)) }))
  const label = (list: CheckOption[], v: string) => list.find((o) => o.value === v)?.label ?? v
  const chips = [
    ...(filter.type ? [{ key: 'type', label: typeNames[filter.type], off: () => setFilter({ type: '' }) }] : []),
    ...filter.cats.map((x) => ({ key: `c${x}`, label: label(catOptions, x), off: () => setFilter({ cats: toggled(filter.cats, x) }) })),
    ...filter.places.map((x) => ({ key: `p${x}`, label: label(placeOptions, x), off: () => setFilter({ places: toggled(filter.places, x) }) })),
    ...filter.projects.map((x) => ({ key: `j${x}`, label: label(projectOptions, x), off: () => setFilter({ projects: toggled(filter.projects, x) }) })),
    ...filter.only.map((x) => ({ key: x, label: onlyNames[x], off: () => setFilter({ only: toggled(filter.only, x) }) })),
  ]
  const clear = () => change({ filter: noFilter })
  /** One sheet after another: the closing one takes its step out of Back first. */
  const then = (s: typeof sheet) => { setSheet(null); setTimeout(() => setSheet(s), 150) }

  // ---------- Select ----------
  const keys = tab === 'got' ? got.map((t) => t.id) : wish.map((l) => l.key)
  const chosen = picked ? keys.filter((k) => picked.has(k)) : []
  const pick = (k: string) => setPicked((s) => { const next = new Set(s ?? []); if (!next.delete(k)) next.add(k); return next })
  const chosenItems = owned.filter((t) => chosen.includes(t.id)), chosenLines = lines.filter((l) => chosen.includes(l.key))
  async function act(text: string, what: Promise<() => Promise<void>>) { const undo = await what; setPicked(null); showToast(text, undo) }

  const rowProps = (k: string) => ({ selecting: !!picked, on: !!picked?.has(k), onPick: () => pick(k) })
  const empty = (none: string) => <p className="text-muted py-4">{allCount ? tr('Nothing matches') : none}</p>

  return (
    <>
      <NoteBody>
        <h1 className="sr-only">{tr('My stuff')}</h1>
        {picked ? <>
          <div className="flex items-center gap-1 pt-[calc(8px+env(safe-area-inset-top))] pb-2">
            <button type="button" className="w-11 h-11 -ms-2.5 shrink-0 flex items-center justify-center" aria-label={tr('Stop selecting')} onClick={() => setPicked(null)}><Icon name="close" /></button>
            <h2 aria-live="polite" className="flex-1 min-w-0 text-[21px] leading-tight">{tr('{n} selected', { n: chosen.length })}</h2>
            <button type="button" className="link-btn" onClick={() => setPicked(new Set(keys))}>{tr('Select all')}</button>
          </div>
          <div className="flex"><SearchBox value={q} onChange={(x) => change({ q: x })} /></div>
        </> : <>
          <div className="flex items-start gap-2 pt-[calc(8px+env(safe-area-inset-top))] mb-3">
            <div className="flex-1 min-w-0 [&_.page-tabs]:!p-0 [&_.page-tabs]:!m-0 [&_.page-tabs]:!border-0 [&_.page-tab]:!text-[20px] [&_.page-tab]:!min-h-11 max-[359px]:[&_.page-tab]:!text-[17px]"><StuffTabs value={tab} onChange={setTab} owned={owned.length} wished={lines.length} sum={withSum} onNoRoom={() => setNoRoom(innerWidth)} /></div>
            <AddButton label={tr('Add')} onClick={() => nav(`/stuff?add=${tab}`)}>{!tight && noRoom !== innerWidth && tr('Add')}</AddButton>
          </div>
          <ListBar q={q} onSearch={(x) => change({ q: x })} filters={filterCount(filter)} onFilter={() => setSheet('filter')} sort={(tab === 'got' ? ownedSorts : wishSorts).find((s) => s.value === (tab === 'got' ? ownedSort.by : wishSort.by))!.label} onSort={() => setSheet('sort')} onSelect={allCount ? () => setPicked(new Set()) : undefined} />
          <FilterChips chips={chips} onClear={clear} left={tr('{a} of {n}', { a: shownCount, n: allCount })} />
          {tab === 'got' && loose > 0 && !q.trim() && !filter.only.includes('details') && <button type="button" className="w-full min-h-12 mt-2 px-3.5 rounded-[10px] border border-warning flex items-center gap-2.5 text-[15px] font-semibold" onClick={() => change({ q: '', filter: { ...noFilter, only: ['details'] } })}>
            <Icon name="warn" size={19} className="text-warning" /><span className="flex-1 text-start">{tr('{n} items need details', { n: loose })}</span><span className="text-primary">{tr('Show')}</span></button>}
        </>}

        <div className="@container mt-1.5">
          {tab === 'got' ? got.length === 0 ? empty(tr('Nothing here yet. Add the tools, oils and bits you already have.'))
            : gotGroups.map((g) => <GroupBox key={g.key} title={g.title} right={g.right}>{g.rows.map((t) => {
              const alert = alertOf(t), price = ownedSort.by === 'price' ? paid.get(t.id)?.sum : undefined
              // The group's own name isn't said again on every row.
              const cat = ownedSort.group === 'cat' ? undefined : catName(t), where = ownedSort.group === 'place' ? undefined : placeOf(t)
              const missing = [tr('Price'), !t.where && tr('Location'), kindOf(t) === 'material' && !amountOf(t) && tr('Quantity')].filter(Boolean).join(', ')
              return <Row key={t.id} id={t.id} to={`/stuff?item=${t.id}`} {...rowProps(t.id)} item={t} category={catOf(t)} name={t.name}
                sub={t.needsDetails ? missing[0] + missing.slice(1).toLocaleLowerCase() : [price == null && !alert && amountOf(t).length > 12 ? amountOf(t) : '', price == null && !alert && amountOf(t).length > 12 ? lowerFirst(cat) : cat, cat ? lowerFirst(where) : where].filter(Boolean).join(', ')} alert={price == null && !t.needsDetails ? alert : undefined}
                end={t.needsDetails && !picked ? <button type="button" className="shrink-0 min-h-11 flex items-center" onClick={(e) => { e.stopPropagation(); nav(`/stuff?item=${t.id}&edit=1`) }}><span className="rounded-[7px] border border-warning text-warning px-2.5 py-1 text-sm font-semibold">{tr('Add details')}</span></button>
                  : price == null && alert ? undefined : price == null && amountOf(t).length > 12 ? undefined : <span className="max-w-[45%] text-end text-[0.94rem] leading-snug tabular text-muted">{price != null ? gbp(price) : amountOf(t)}</span>} chevron />
            })}</GroupBox>)
          : wish.length === 0 ? empty(tr('Nothing to buy. Things projects need show here too.'))
            : wishGroups.map((g) => <GroupBox key={g.key} title={g.title} right={g.right} to={picked ? undefined : g.to}>{g.rows.map((l) => <WishRow key={l.key} l={l} category={catOf(l.item)} projects={forWhat.get(l.key)!} byProject={wishSort.group === 'project'} byCat={wishSort.group === 'cat'} needed={l.item && (cartQty(l.item) ? Math.max(askedFor(l.item, data.jobs, data.vehicles), stock.short.get(l.item.id)?.amount ?? 0) : stock.short.get(l.item.id)?.amount)} buy={bought.buy} onPrice={setPricing} {...rowProps(l.key)} />)}</GroupBox>)}
        </div>
      </NoteBody>

      {picked && <Actions note={tab === 'buy' && chosen.length > 0 ? tr('Bought items move to Owned with their planned price. You can fill in the rest there.') : undefined}>
        {tab === 'got' ? <>
          <button type="button" data-savebar disabled={!chosen.length} className="btn choice disabled:opacity-45" onClick={() => setSheet('where')}>{tr('Set location')}</button>
          <DeleteButton disabled={!chosen.length} wide onClick={() => void act(tr('{n} items deleted', { n: chosen.length }), deleteItems(chosenItems))}>{chosen.length ? tr('Delete {n}', { n: chosen.length }) : tr('Delete')}</DeleteButton>
        </> : <>
          <button type="button" data-savebar disabled={!chosen.length} className="btn btn-primary flex-1 !px-3 !rounded-[10px] disabled:opacity-45" onClick={() => void act(tr('{n} items bought', { n: chosen.length }), buyMany(chosenLines))}>{!chosen.length ? tr('Bought') : [tr('Bought {n}', { n: chosen.length }), sum(chosenLines)].filter(Boolean).join(', ')}</button>
          <DeleteButton disabled={!chosen.length} onClick={() => void act(chosenLines.every((l) => l.item?.fits?.length && l.item.state !== 'owned') ? tr('Off your wishlist, still in Parts') : tr('{n} items deleted', { n: chosen.length }), deleteLines(chosenLines))}>{tr('Delete')}</DeleteButton>
        </>}
      </Actions>}

      {bought.sheet}
      <Sheet open={sheet === 'filter'} title={tr('Filter')} onClose={() => setSheet(null)}>
        <h3 className="text-[15px] mb-2">{tr('Type')}</h3>
        <Segments<KitFilter['type']> label={tr('Type')} value={filter.type} onChange={(type) => setFilter({ type })} options={[{ value: '', label: tr('All') }, ...(['tool', 'material', 'part'] as const).map((v) => ({ value: v, label: typeNames[v] }))]} />
        <div className="flex flex-col gap-1 mt-2">
          <CheckGrid title={tr('Category')} options={catOptions} on={filter.cats} onToggle={(v) => setFilter({ cats: toggled(filter.cats, v) })} action={<button type="button" className="link-btn" onClick={() => then('cats')}>{tr('Edit categories')}</button>} />
          {tab === 'got' ? <CheckGrid title={tr('Location')} options={placeOptions} on={filter.places} onToggle={(v) => setFilter({ places: toggled(filter.places, v) })} action={<button type="button" className="link-btn" onClick={() => then('places')}>{tr('Edit locations')}</button>} />
            : <CheckGrid title={tr('Project')} options={projectOptions} on={filter.projects} onToggle={(v) => setFilter({ projects: toggled(filter.projects, v) })} />}
          <CheckGrid title={tr('Only show')} options={onlyOptions} on={filter.only} onToggle={(v) => setFilter({ only: toggled(filter.only, v as Only) })} />
        </div>
        <FilterEnd text={tr('Show {n} items', { n: shownCount })} onClear={clear} onShow={() => setSheet(null)} />
      </Sheet>
      {tab === 'got' ? <SortSheet open={sheet === 'sort'} onClose={() => setSheet(null)} sort={ownedSort} options={ownedSorts} groups={[{ value: 'place', label: tr('Location') }, { value: 'cat', label: tr('Category') }, { value: 'none', label: tr('None') }]} />
        : <SortSheet open={sheet === 'sort'} onClose={() => setSheet(null)} sort={wishSort} options={wishSorts} groups={[{ value: 'project', label: tr('Project') }, { value: 'cat', label: tr('Category') }, { value: 'none', label: tr('None') }]} />}
      <WhereSheet open={sheet === 'where'} onClose={() => setSheet(null)} onPick={(where) => { setSheet(null); void act(where ? tr('Moved to {x}', { x: where }) : tr('Location removed'), setLocation(chosenItems, where)) }} />
      <PriceSheet line={pricing} onClose={() => setPricing(undefined)} />
      <ManageCategoriesSheet open={sheet === 'cats'} onClose={() => setSheet(null)} />
      <ManagePlacesSheet open={sheet === 'places'} onClose={() => setSheet(null)} />
    </>
  )
}

function GroupBox({ title, right, to, children }: { title?: string; right?: string; to?: string; children: ReactNode }) {
  if (!title) return <ul>{children}</ul>
  const head = <><span className="flex-1 min-w-0 font-display font-bold text-[17px] leading-tight break-words">{title}</span>{right && <span className="text-sm text-muted tabular">{right}</span>}</>
  return <section className="mt-2 first:mt-0"><h2 className="font-body font-normal">{to ? <Tap to={to} className="flex items-center gap-3 min-h-11">{head}</Tap> : <span className="flex items-center gap-3 min-h-11">{head}</span>}</h2><ul>{children}</ul></section>
}

interface Pickable { selecting: boolean; on: boolean; onPick: () => void }
/** Holding a row starts selecting with it. Moving the finger is scrolling, not holding. */
function useHold(onHold: () => void) {
  const timer = useRef(0), at = useRef([0, 0]), held = useRef(false)
  const stop = () => clearTimeout(timer.current)
  useEffect(() => stop, [])
  return {
    onPointerDown: (e: React.PointerEvent) => {
      held.current = false; at.current = [e.clientX, e.clientY]; stop()
      if (e.button || (e.target as HTMLElement).closest('button')) return
      timer.current = window.setTimeout(() => { held.current = true; getSelection()?.removeAllRanges(); onHold() }, 500)
    },
    onPointerMove: (e: React.PointerEvent) => { if (Math.hypot(e.clientX - at.current[0], e.clientY - at.current[1]) > 8) stop() },
    onPointerUp: stop, onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => { if (held.current) e.preventDefault() },
    // Letting go is not a tap as well.
    onClickCapture: (e: React.MouseEvent) => { if (held.current) { held.current = false; e.stopPropagation(); e.preventDefault() } },
  }
}

function Row({ id, to, item, category, name, sub, alert, lead, end, chevron, roomy, selecting, on, onPick }: Pickable & { id: string; to: string; item: Pick<Tool, 'kind' | 'part' | 'photoId'> & { name?: string }; category?: Category; name: string; sub: ReactNode; /** amber: at the end of the row, or on a line of its own when it is long or the phone narrow */ alert?: string; lead?: ReactNode; end?: ReactNode; chevron?: boolean; /** much on the line: no picture on a narrow phone or with larger text */ roomy?: boolean }) {
  const hold = useHold(onPick)
  const body = <>
    <span className={roomy ? '@max-[20.4rem]:hidden' : ''}><ItemIcon item={item} category={category} /></span>
    <span className="flex-1 min-w-0"><span className="block font-semibold leading-snug break-words">{name}</span>{sub && <span className="block text-sm leading-snug text-muted break-words">{sub}</span>}{alert && <span className={`block text-sm leading-snug text-warning ${alert.length > 12 ? '' : 'min-[360px]:hidden'}`}>{alert}</span>}</span>
    {alert && alert.length <= 12 && <span className="shrink-0 text-[15px] text-warning max-[359px]:hidden">{alert}</span>}
  </>
  const row = 'flex items-center gap-2.5 min-h-[58px] py-1.5 border-b border-neutral'
  if (selecting) return (
    <li id={`kit-${id}`}><button type="button" role="checkbox" aria-checked={on} className={`${row} w-[calc(100%+2rem)] -mx-4 px-4 text-start ${on ? 'bg-base-300' : ''}`} onClick={onPick}>
      <span className={`w-[26px] h-[26px] shrink-0 rounded-full border-2 flex items-center justify-center ${on ? 'border-primary bg-primary text-primary-content' : 'border-muted'}`}>{on && <Icon name="check" size={18} />}</span>
      {body}{end}</button></li>
  )
  return <li id={`kit-${id}`} className={`${row} ${roomy ? 'flex-wrap' : ''}`} {...hold}>
    {lead}
    <Tap to={to} className="flex-1 min-w-0 @max-[15.5rem]:basis-32 flex items-center gap-2.5 [-webkit-touch-callout:none]">{body}{chevron && <>{end}<Icon name="chevron" size={20} className="text-muted -me-1" /></>}</Tap>
    {!chevron && end}
  </li>
}

/** Owned and Wishlist. Words and prices are longer in some languages: the total only shows when all of it fits. */
function StuffTabs({ value, onChange, owned, wished, sum, onNoRoom }: { value: Tab; onChange: (t: Tab) => void; owned: number; wished: number; sum: string; /** still cut without the total: + Add gives up its word */ onNoRoom: () => void }) {
  const box = useRef<HTMLDivElement>(null), room = `${sum} ${innerWidth}`, [cut, setCut] = useState('')
  useLayoutEffect(() => {
    const measure = () => { const el = box.current?.firstElementChild; if (el && el.scrollWidth > el.clientWidth) { if (sum && cut !== room) setCut(room); else onNoRoom() } }
    measure(); void document.fonts?.ready.then(measure)
  })
  return <div ref={box}><PageTabs<Tab> label={tr('My stuff')} value={value} onChange={onChange} tabs={[
    { value: 'got', label: tr('Got'), count: owned }, { value: 'buy', label: tr('To buy'), count: cut === room ? wished : sum || wished }]} /></div>
}

function WishRow({ l, category, projects, byProject, byCat, needed, buy, onPrice, ...pick }: Pickable & { l: ShopLine; category?: Category; projects: Job[]; byProject: boolean; byCat: boolean; /** what the projects are short of; a pack can hold more */ needed?: number; buy: (l: ShopLine) => Promise<void>; /** the small box for the planned price */ onPrice: (l: ShopLine) => void }) {
  const t = l.item, starred = priorityOf(t) === 'high', total = lineTotal(l)
  const own = t?.ownedDetail && !/^\d+$/.test(t.ownedDetail.trim()) ? t.ownedDetail : ''
  // A word of your own, "3 sheets", says how many under the name.
  const unit = t?.unit ?? parseAmount(t?.ownedDetail)?.unit, word = l.short == null && l.qty > 1 && !!unit && unit !== 'pcs' ? amountText(l.qty, unit) : ''
  // "2 L" of a measured thing is written on the projects that want it.
  const wants = t && isMeasure(t.unit) ? projects.flatMap((j) => j.parts).reduce((a, p) => a + (p.itemId === t.id && !p.bought ? p.qty ?? 0 : 0), 0) : 0
  // Pieces you have none of are counted in front of the name, as everywhere.
  const pcs = l.short != null && !(t && onHand(t)) && (!t?.unit || t.unit === 'pcs') ? needed ?? l.short : undefined
  // "more" only when you have some. "8 x studs" doesn't need "8" again underneath.
  const much = word || (l.short != null && t ? moreText(needed ?? l.short, t, onHand(t) > 0 ? undefined : pcs ? '' : amountText(needed ?? l.short, t.unit)).replace(/^, /, '') : t && t.state !== 'owned' && kindOf(t) === 'material' && l.qty === 1 ? (wants ? amountText(wants, t.unit) : own) : '')
  const sub = [!byCat && trv(category?.name), much, projects.length > 1 ? tr('{n} projects', { n: projects.length }) : !byProject && projects[0]?.title].filter(Boolean).join(', ')
  async function star() { const undo = await starLine(l, !starred); showToast(starred ? tr('Star removed') : tr('Starred'), undo) }
  const price = <span className={`shrink-0 tabular text-[0.94rem] ${total == null ? pick.selecting ? 'text-muted' : 'text-primary' : ''}`}>{total == null ? pick.selecting ? tr('No price') : tr('Add price') : gbp(total)}</span>
  const to = t ? `/stuff?item=${t.id}` : `/stuff?job=${l.job!.id}&part=${l.partId}`
  return <Row {...pick} roomy id={t?.id ?? l.key} to={to} item={t ?? { kind: l.section, name: l.name }} category={category} name={countName(l.name, pcs ?? (l.short == null && !word ? l.qty : 1))}
    sub={(sub || l.low) && <>{sub}{l.low && <>{sub && ', '}<span className="text-warning">{tr('low stock')}</span></>}</>}
    lead={<button type="button" className="shrink-0 w-11 h-12 -ms-2.5 -me-2 flex items-center justify-center" aria-label={tr('Bought {x}', { x: l.name })} onClick={() => void buy(l)}><span className="tick" /></button>}
    end={pick.selecting ? price : <span className="shrink-0 flex items-center gap-2 @max-[15.5rem]:basis-full @max-[15.5rem]:justify-between @max-[15.5rem]:ps-[46px] @max-[15.5rem]:-my-1.5">
      <button type="button" className="min-h-11 min-w-11 text-end @max-[15.5rem]:text-start" aria-label={`${l.name}: ${total == null ? tr('Add price') : gbp(total)}`} onClick={() => onPrice(l)}>{price}</button>
      <button type="button" className={`w-11 h-11 -me-2.5 flex items-center justify-center ${starred ? 'text-warning' : 'text-muted'}`} aria-pressed={starred} aria-label={`${tr('Priority')}: ${l.name}`} onClick={() => void star()}><Icon name={starred ? 'starFill' : 'star'} size={21} /></button>
    </span>} />
}

// ---------- Selecting: what can be done, in the bottom bar's place ----------
function Actions({ note, children }: { note?: string; children: ReactNode }) {
  const slot = useContext(DockSlot)
  return slot && createPortal(<>{note && <p className="text-sm leading-snug text-muted mb-2.5">{note}</p>}<div className="flex gap-2.5 py-1">{children}</div></>, slot)
}
const DeleteButton = ({ children, onClick, disabled, wide }: { children: ReactNode; onClick: () => void; disabled: boolean; wide?: boolean }) => (
  <button type="button" disabled={disabled} className={`btn bg-transparent !border-error text-error !px-4 !rounded-[10px] !gap-2 !font-semibold disabled:opacity-45 ${wide ? 'flex-1' : ''}`} onClick={onClick}><Icon name="trash" size={19} />{children}</button>
)

/** The planned price of a line on the Wishlist, always for one. */
export function PriceSheet({ line, onClose }: { line?: ShopLine; onClose: () => void }) {
  const [text, setText] = useState('')
  // What a shortage costs is a sum already: the box holds the price of one, or of one pack.
  const short = line?.item && line.short, tool = !!line?.item && kindOf(line.item) === 'tool', count = !line ? 1 : short == null ? line.qty : line.item!.packSize ? Math.ceil(short / line.item!.packSize) : line.item!.priceEach || tool ? short : 1
  useEffect(() => { if (line) setText(String((short == null ? line.price : tool ? line.price == null ? undefined : Number((line.price / short).toFixed(2)) : priceOf(line.item!) ?? (count === 1 ? line.price : undefined)) ?? '')) }, [line]) // eslint-disable-line react-hooks/exhaustive-deps
  async function save(e: FormEvent) {
    e.preventDefault()
    const n = Number(text)
    onClose()
    showToast(tr('Saved'), await setPlanned(line!, text && n >= 0 ? n : undefined))
  }
  return (
    <Sheet open={!!line} title={line?.name ?? ''} onClose={onClose}>
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
        <FormField label={count > 1 ? `${tr('Price each')}, ${currencySign()}` : tr('Planned price ({c})', { c: currencySign() })} hint={count > 1 && Number(text) ? `${num(count)} x ${gbp(Number(text))} = ${gbp(count * Number(text))}` : undefined}><input autoFocus className="box tabular" inputMode="decimal" value={text} onChange={(e) => setText(typedMoney(e.target.value))} /></FormField>
        <SaveButton />
      </form>
    </Sheet>
  )
}

function WhereSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (where: string | undefined) => void }) {
  const places = usePlaces() ?? [], [text, setText] = useState('')
  useEffect(() => { if (open) setText('') }, [open])
  const add = (e: FormEvent) => { e.preventDefault(); if (text.trim()) onPick(text.trim()) }
  return (
    <Sheet open={open} title={tr('Set location')} onClose={onClose}>
      <PickerList value={'\u0000'} options={[...places.map((p) => ({ value: p.name, label: p.name })), { value: '', label: tr('No location') }]} onPick={(v) => onPick(v || undefined)} />
      <form className="flex gap-2 mt-3" onSubmit={add}>
        <input className="box flex-1 min-w-0" aria-label={tr('New location')} placeholder={tr('New location')} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn btn-primary !rounded-[10px]" disabled={!text.trim()}>{tr('Save')}</button>
      </form>
    </Sheet>
  )
}
