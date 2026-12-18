import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, today, type Tool } from '../db'
import { TopBar, Tabs, FilterChips, EmptyState, useRemembered } from '../components/ui'
import { Icon } from '../components/Icon'
import { KitItemSheet } from '../components/KitItemSheet'
import { IconTile } from '../components/IconTile'
import { addAmount, buyItem, buyLines, kindOf, lookOf, priceOf, shoppingTotal, statusOf, toneClass, tracked, type ShopLine } from '../lib/stuff'
import { tr } from '../i18n'
import { similarName } from '../lib/dupes'

type Tab = 'buy' | 'have'
type HaveKind = 'all' | 'tool' | 'material'
type Line = ShopLine

/** A line on the To buy list. `short` = an amount still to get for open jobs (shared stock); `low` = Running low. */

/**
 * Stuff (research/tools-vs-materials.md): Have splits into Tools and Materials, each with its own fields.
 * To buy is one shopping list with a Tools and a Materials section, each with a subtotal, and the total on top.
 */
export function StuffPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [remembered, setTab] = useRemembered<Tab>('stuff.tab', 'buy')
  const tab: Tab = (params.get('tab') as Tab) || remembered
  const [rememberedKind, setHaveKind] = useRemembered<HaveKind>('stuff.haveKind', 'all')
  // A link from Save names the kind just saved, so the new item is on screen.
  const haveKind: HaveKind = (params.get('kind') as HaveKind) || rememberedKind
  const [cat, setCat] = useRemembered<string>('stuff.cat', 'all')
  const [q, setQ] = useState('')
  const [maybeKind, setMaybeKind] = useState<'all' | HaveKind>('all')
  const [toJob, setToJob] = useState('')
  const [sheet, setSheet] = useState<{ line: Line; paid: string; amount: string; sure?: boolean } | null>(null)
  const [itemId, setItemId] = useState<string | null>(null)
  const tools = useLiveQuery(() => db.tools.toArray(), [])
  const jobs = useLiveQuery(() => db.jobs.toArray(), [])
  const vehicles = useLiveQuery(() => db.vehicles.toArray(), [])
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), [])
  if (!tools || !jobs || !vehicles || !categories) return <TopBar title={tr('Kit')} />

  const pick = (t: Tab) => { setTab(t); if (params.get('tab')) navigate('/stuff', { replace: true }) }
  const needle = q.trim().toLowerCase()
  const hit = (name: string) => !needle || name.toLowerCase().includes(needle)
  const allLines = buyLines(tools, jobs, vehicles)
  const maybe = allLines.filter((l) => l.maybe && hit(l.name))
  const lines = allLines.filter((l) => !l.maybe && hit(l.name))
  const total = shoppingTotal(lines)
  // Anya 18 Dec: one scrolling list. Filter chips (All · each vehicle · General), grouped by vehicle, then by job.
  const vf = params.get('v') ?? ''
  const later = vf === 'later'
  const vKey = (l: Line) => { const id = l.job ? l.job.vehicleId : l.item?.vehicleId; return id && vehicles.some((v) => v.id === id) ? id : 'general' }
  const jKey = (l: Line) => l.job?.id ?? 'none'
  const vehicleRows = [...vehicles.map((v) => ({ key: v.id, label: v.nickname })), { key: 'general', label: tr('General') }]
    .map((r) => ({ ...r, lines: lines.filter((l) => vKey(l) === r.key) })).filter((r) => r.lines.length)
  const filter = vf && !later && vehicleRows.some((r) => r.key === vf) ? vf : 'all'
  const setFilter = (k: string) => navigate(k === 'all' ? '/stuff?tab=buy' : `/stuff?tab=buy&v=${k}`, { replace: true })
  const groups = vehicleRows.filter((r) => filter === 'all' || r.key === filter).map((r) => ({
    ...r,
    jobs: [...new Set(r.lines.map(jKey))].map((k) => ({ key: k, label: k === 'none' ? tr('Not for a job') : r.lines.find((l) => jKey(l) === k)!.job!.title, lines: r.lines.filter((l) => jKey(l) === k) }))
      .sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.label.localeCompare(b.label))),
  }))
  const searching = !!needle && !later
  const sumText = (ls: Line[]) => (ls.length && ls.every((l) => l.price == null) ? '' : gbp(ls.reduce((s, l) => s + (l.price ?? 0) * l.qty, 0)))
  const unpriced = lines.filter((l) => l.price == null).length

  // ---- Have: Tools (lent-out first, category filter) or Materials (by vehicle they fit, then Any vehicle).
  const owned = tools.filter((t) => t.state === 'owned')
  // Anya 18 Dec: Owned is one A to Z list with sticky letters. Kind chips narrow it; categories only for tools.
  const haveItems = owned.filter((t) => (haveKind === 'all' || kindOf(t) === haveKind) && (haveKind !== 'tool' || cat === 'all' || t.categoryId === cat) && hit(t.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  const letterOf = (n: string) => { const c = n.trim().charAt(0).toLocaleUpperCase(); return /\p{L}/u.test(c) ? c : '#' }
  const letters = [...new Set(haveItems.map((t) => letterOf(t.name)))].map((L) => ({ L, items: haveItems.filter((t) => letterOf(t.name) === L) }))
  const twins = (t: Tool) => owned.filter((x) => similarName(x.name, t.name)).length
  const countsTab = { buy: allLines.filter((l) => !l.maybe).length, have: owned.length }

  async function bought(l: Line, paidText: string, amountIn: string) {
    const paid = paidText === '' ? undefined : Number(paidText)
    const amount = amountIn === '' ? undefined : Number(amountIn)
    if (l.job && l.partId && !l.short) {
      // Bought for a job: the job's line holds the price paid (counts once in Spending).
      await db.jobs.update(l.job.id, { parts: l.job.parts.map((p) => (p.id === l.partId ? { ...p, bought: true, price: paid, boughtAt: today() } : p)), updatedAt: now() })
      if (l.item) { await db.tools.update(l.item.id, { state: 'owned', wishStatus: undefined, updatedAt: now() }); await addAmount(l.item, amount) }
    } else if (l.item) await buyItem(l.item, paid, amount)
    setSheet(null)
  }
  async function removeLine(l: Line) {
    if (l.low && l.item) await db.tools.update(l.item.id, { low: false, updatedAt: now() })
    else if (l.item && !l.job) await db.tools.delete(l.item.id)
    else if (l.job && l.partId) await db.jobs.update(l.job.id, { parts: l.job.parts.filter((p) => p.id !== l.partId), updatedAt: now() })
    else if (l.item) await db.tools.delete(l.item.id)
    setSheet(null)
  }

  const rowBody = (t: Tool | undefined, name: string, sub: string, tone: keyof typeof toneClass, price?: number, qty = 1) => {
    const look = lookOf(t)
    return (
      <>
        <IconTile name={look[0]} tint={look[1]} />
        <span className="flex-1 min-w-0"><span className="block">{name}{qty > 1 ? ` × ${qty}` : ''}</span><span className={`block text-sm ${toneClass[tone]}`}>{sub}</span></span>
        {price != null && <span className="tabular">{gbp(price * qty)}</span>}
      </>
    )
  }
  const haveRow = (t: Tool) => {
    const st = statusOf(t)
    return (
      <li key={t.id}>
        {/* Mark (Anya 22:45): a Kit item opens as a sheet; details edit in place. */}
        <button type="button" onClick={() => setItemId(t.id)} className="w-full text-left flex items-center gap-3 min-h-16 py-2">
          {rowBody(t, t.name, [st.text, t.ownedDetail].filter(Boolean).join(' · '), st.tone)}
          {twins(t) > 1 && <span className="shrink-0 rounded-md bg-base-300 px-2 py-0.5 text-sm font-bold">{tr('{n} of these', { n: twins(t) })}</span>}
          <Icon name="chevron" />
        </button>
      </li>
    )
  }

  return (
    <>
      <TopBar title={tr('Kit')} search={false} back={tab === 'buy' && later ? '/stuff?tab=buy' : undefined} add={{ to: `/stuff/new?state=${tab === 'buy' ? 'wishlist' : 'owned'}&kind=${tab === 'have' && haveKind !== 'all' ? haveKind : 'tool'}`, label: tr('Add') }} />
      <Tabs label={tr('Show')} value={tab} onChange={pick} options={[{ value: 'buy', label: tr('Shopping'), count: countsTab.buy }, { value: 'have', label: tr('Owned'), count: countsTab.have }]} />
      {tab === 'have' && <FilterChips label={tr('Kind')} value={haveKind} onChange={(k) => { setHaveKind(k); if (params.get('kind')) navigate(`/stuff?tab=${tab}`, { replace: true }) }} options={[{ value: 'all', label: tr('All') }, { value: 'tool', label: tr('Tools') }, { value: 'material', label: tr('Materials') }]} />}
      <div className={`px-4 mb-3 grid gap-2 ${tab === 'have' && haveKind === 'tool' ? 'grid-cols-[1fr_auto]' : ''}`}>
        <label className="input w-full flex items-center gap-2 min-h-12">
          <Icon name="search" /><span className="sr-only">{tr('Search stuff')}</span>
          <input type="search" className="grow" placeholder={tr('Search')} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {tab === 'have' && haveKind === 'tool' && (
          <label><span className="sr-only">{tr('Category')}</span>
            <select className="select min-h-12 max-w-[11rem]" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="all">{tr('All categories')}</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {tab === 'buy' && (
        <>
          {!later && (
            <div className="card bg-base-200 mx-4 mb-3 p-4 flex-row items-center gap-3">
              {/* QA CH16/AN12: same label and figure as Spending; AN10: no off-theme amber tile. */}
              <span className="flex-1">
                <span className="block text-sm font-bold text-primary">{tr('Shopping list')}</span>
                <span className="block text-3xl font-bold tabular">{lines.length && unpriced === lines.length ? tr("No prices yet") : gbp(total)}</span>
                <span className="block text-sm text-muted">{lines.length}{' '}{tr('to get')}{unpriced && unpriced < lines.length ? tr(', {n} of them without a price', { n: unpriced }) : ''}</span>
              </span>
            </div>
          )}
          {lines.length === 0 && <EmptyState title={searching ? tr("Nothing matches") : tr("Nothing to get")} text={tr('Things you need go here, from jobs, Running low, or added by hand.')} />}
          {!searching && !later && filter === 'all' && maybe.length > 0 && (
            <ul className="card bg-base-200 mx-4 px-4 mb-4">
              <li>
                <Link to="/stuff?tab=buy&v=later" className="flex items-center gap-3 min-h-16 py-2">
                  <IconTile name="schedule" tint="grey" />
                  <span className="flex-1 min-w-0"><span className="block font-bold">{tr('Maybe someday')}</span><span className="block text-sm text-muted">{tr('{n} things', { n: maybe.length })}{' '}{tr('· not on Shopping')}</span></span>
                  <Icon name="chevron" />
                </Link>
              </li>
            </ul>
          )}
          {!searching && later && (
            <>
              <h2 className="text-xl font-bold px-4 mb-1">{tr('Maybe someday')}</h2>
              <FilterChips label={tr('Kind')} value={maybeKind} onChange={setMaybeKind} options={[{ value: 'all', label: tr('All') }, { value: 'tool', label: tr('Tools') }, { value: 'material', label: tr('Materials') }]} />
              <p className="text-muted px-4 mb-2">{tr('Your starting list of ideas and wishes. Tap one to add it to a job or to Shopping.')}</p>
              <ul className="card bg-base-200 mx-4 px-4 divide-y divide-neutral mb-4">
                {maybe.filter((l) => maybeKind === 'all' || l.section === maybeKind).map((l) => (
                  <li key={l.key}>
                    <button type="button" className="w-full flex items-center gap-3 min-h-16 py-2 text-left" onClick={() => setSheet({ line: l, paid: l.price != null ? String(l.price) : '', amount: '' })}>
                      {rowBody(l.item, l.name, l.sub, 'buy', l.price)}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!later && !searching && vehicleRows.length > 1 && (
            <FilterChips label={tr('Show')} value={filter} onChange={setFilter} options={[{ value: 'all', label: tr('All') }, ...vehicleRows.map((r) => ({ value: r.key, label: r.label }))]} />
          )}
          {!later && groups.map((g) => (
            <section key={g.key} aria-labelledby={`kv-${g.key}`} className="mb-4">
              {/* Sticky headers sit under the top bar (64 px). */}
              <h2 id={`kv-${g.key}`} className="sticky top-16 z-[5] bg-base-100 px-4 py-2 flex items-baseline gap-2 text-xl font-bold">
                <span className="flex-1 min-w-0 truncate">{g.label}</span><span className="tabular text-muted font-normal text-base">{sumText(g.lines)}</span>
              </h2>
              {g.jobs.map((j) => (
                <div key={j.key} className="mb-3">
                  <h3 className="flex items-center gap-2 px-4 min-h-11">
                    <span className="flex-1 min-w-0 font-bold text-muted">{j.label}{sumText(j.lines) && <span className="tabular font-normal"> · {sumText(j.lines)}</span>}</span>
                    {j.key !== 'none' && <Link to={`/jobs/${j.key}?tab=ready`} className="btn btn-ghost btn-sm min-h-11" aria-label={tr('Open the job')}><Icon name="chevron" /></Link>}
                  </h3>
                  <ul className="card bg-base-200 mx-4 px-4 divide-y divide-neutral">
                    {j.lines.map((l) => (
                      <li key={l.key}>
                        <button type="button" className="w-full flex items-center gap-3 min-h-16 py-2 text-left"
                          onClick={() => setSheet({ line: l, paid: l.price != null ? String(Number((l.price * l.qty).toFixed(2))) : '', amount: l.short != null ? String(l.short) : l.item && tracked(l.item) ? String(l.qty) : '' })}>
                          {rowBody(l.item, l.name, l.sub.replace(/^For [^·]*(· )?/, '') || tr('Need to get'), 'buy', l.price, l.qty)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </>
      )}

      {tab === 'have' && (
        haveItems.length === 0
          ? <EmptyState title={needle ? tr("Nothing matches") : haveKind === 'material' ? tr("No materials yet") : tr("No tools yet")} text={haveKind === 'material' ? tr('Oil, filters, sprays, cable ties. Amounts are optional; rough is fine.') : tr('Add the tools you have, and where they live.')} />
          : letters.map((g) => (
            <section key={g.L} aria-label={g.L} className="mb-2">
              <h2 className="sticky top-16 z-[5] bg-base-100 px-4 py-1 section-label">{g.L}</h2>
              <ul className="card bg-base-200 mx-4 px-4 divide-y divide-neutral">{g.items.map(haveRow)}</ul>
            </section>
          ))
      )}

      {sheet && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/50" onClick={() => setSheet(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="sheet-h" className="w-full max-w-2xl mx-auto bg-base-200 rounded-t-[28px] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <h2 id="sheet-h" className="text-xl font-bold">{sheet.line.name}</h2>
            <p className="text-muted mb-3">{sheet.line.sub}</p>
            <form className="flex flex-wrap items-end gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); void bought(sheet.line, sheet.paid, sheet.amount) }}>
              <label className="block"><span className="block text-sm font-bold mb-1">{tr('Price paid £')}</span>
                <input className="input w-28 tabular" type="number" step="0.01" min="0" inputMode="decimal" autoFocus value={sheet.paid} onChange={(e) => setSheet({ ...sheet, paid: e.target.value })} />
              </label>
              {sheet.line.item && tracked(sheet.line.item) && (
                <label className="block"><span className="block text-sm font-bold mb-1">{tr('Amount bought')}{sheet.line.item.unit ? ` (${sheet.line.item.unit})` : ''}</span>
                  <input className="input w-24 tabular" type="number" step="any" min="0" inputMode="decimal" value={sheet.amount} onChange={(e) => setSheet({ ...sheet, amount: e.target.value })} />
                </label>
              )}
              <button className="btn btn-primary"><Icon name="check" />{tr('Bought')}</button>
            </form>
            <div className="flex flex-wrap gap-2">
              {sheet.line.maybe && sheet.line.item && (
                <form className="flex gap-2 w-full mb-1" onSubmit={async (e) => {
                  e.preventDefault()
                  const j = jobs.find((x) => x.id === toJob), t = sheet.line.item!
                  if (!j) return
                  if (!j.toolIds.includes(t.id) && !j.parts.some((p) => p.itemId === t.id)) await db.jobs.update(j.id, { parts: [...j.parts, { id: newId(), itemId: t.id, name: t.name, price: priceOf(t), url: t.url, bought: false, qty: 1 }], updatedAt: now() })
                  await db.tools.update(t.id, { later: undefined, updatedAt: now() })
                  setSheet(null); setToJob('')
                }}>
                  <label className="flex-1"><span className="sr-only">{tr('Add to which job')}</span>
                    <select className="select w-full" value={toJob} onChange={(e) => setToJob(e.target.value)}>
                      <option value="">{tr('Add to a job…')}</option>
                      {jobs.filter((x) => x.status !== 'Done' && x.status !== 'Sent to a shop').map((x) => <option key={x.id} value={x.id}>{[vehicles.find((v) => v.id === x.vehicleId)?.nickname ?? 'General', x.title].join(': ')}</option>)}
                    </select>
                  </label>
                  <button className="btn btn-primary" disabled={!toJob}>{tr('Add')}</button>
                </form>
              )}
              {sheet.line.maybe && sheet.line.item && <button type="button" className="btn btn-tonal" onClick={async () => { await db.tools.update(sheet.line.item!.id, { later: false, updatedAt: now() }); setSheet(null) }}><Icon name="cart" />{tr('Move to Shopping')}</button>}
              {!sheet.line.maybe && sheet.line.item?.state === 'wishlist' && !sheet.line.short && <button type="button" className="btn btn-tonal" onClick={async () => { await db.tools.update(sheet.line.item!.id, { later: true, updatedAt: now() }); setSheet(null) }}>{tr('Maybe someday')}</button>}
              {sheet.line.item && <button type="button" className="btn btn-tonal" onClick={() => { const i = sheet.line.item!.id; setSheet(null); setItemId(i) }}>{tr('Item details')}</button>}
              {sheet.line.job && <Link to={`/jobs/${sheet.line.job.id}?tab=ready`} className="btn btn-tonal">{tr('Open job')}</Link>}
              {sheet.line.short == null && (sheet.line.low
                ? <button type="button" className="btn btn-ghost" onClick={() => removeLine(sheet.line)}>{tr('Not low any more')}</button>
                : <button type="button" className="btn btn-ghost text-error" onClick={() => (sheet.sure ? removeLine(sheet.line) : setSheet({ ...sheet, sure: true }))}>{sheet.sure ? tr("Tap again to remove") : tr("Remove")}</button>)}
              <button type="button" className="btn btn-ghost ms-auto" onClick={() => setSheet(null)}>{tr('Cancel')}</button>
            </div>
          </div>
        </div>
      )}
      <KitItemSheet id={itemId} onClose={() => setItemId(null)} />
    </>
  )
}

/**
 * Everything to buy. Tools: on the wish list. Materials: what open jobs are short of (needs add up, rule 1),
 * Running low, on the list by hand, and job lines not linked to Stuff yet. A job's own price wins for its line.
 * Lent tools are never put here (rule 5).
 */

