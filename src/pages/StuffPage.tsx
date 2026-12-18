import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, today, type Job, type Tool, type Vehicle } from '../db'
import { TopBar, Tabs, FilterChips, EmptyState, useRemembered } from '../components/ui'
import { Icon } from '../components/Icon'
import { KitItemSheet } from '../components/KitItemSheet'
import { IconTile } from '../components/IconTile'
import { kindIcon } from '../lib/vehicles'
import { addAmount, amountText, buyItem, counts, kindOf, lookOf, priceOf, shopOf, statusOf, stockPlan, toneClass, tracked } from '../lib/stuff'

type Tab = 'buy' | 'have'
type HaveKind = 'tool' | 'material'

/** A line on the To buy list. `short` = an amount still to get for open jobs (shared stock); `low` = Running low. */
interface Line { key: string; name: string; sub: string; price?: number; qty: number; item?: Tool; job?: Job; partId?: string; short?: number; low?: boolean; maybe?: boolean; section: HaveKind }

/**
 * Stuff (research/tools-vs-materials.md): Have splits into Tools and Materials, each with its own fields.
 * To buy is one shopping list with a Tools and a Materials section, each with a subtotal, and the total on top.
 */
export function StuffPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [remembered, setTab] = useRemembered<Tab>('stuff.tab', 'buy')
  const tab: Tab = (params.get('tab') as Tab) || remembered
  const [rememberedKind, setHaveKind] = useRemembered<HaveKind>('stuff.haveKind', 'tool')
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
  if (!tools || !jobs || !vehicles || !categories) return <TopBar title="Kit" />

  const pick = (t: Tab) => { setTab(t); if (params.get('tab')) navigate('/stuff', { replace: true }) }
  const needle = q.trim().toLowerCase()
  const hit = (name: string) => !needle || name.toLowerCase().includes(needle)
  const allLines = buyLines(tools, jobs, vehicles)
  const maybe = allLines.filter((l) => l.maybe && hit(l.name))
  const lines = allLines.filter((l) => !l.maybe && hit(l.name))
  const total = lines.reduce((s, l) => s + (l.price ?? 0) * l.qty, 0)
  // Drill-down keys: vehicle (or 'general') and job (or 'none').
  const level = { v: params.get('v') ?? '', job: params.get('job') ?? '' }
  const vKey = (l: Line) => { const id = l.job ? l.job.vehicleId : l.item?.vehicleId; return id && vehicles.some((v) => v.id === id) ? id : 'general' }
  const jKey = (l: Line) => l.job?.id ?? 'none'
  const vehicleLabel = (k: string) => (k === 'general' ? 'General' : vehicles.find((v) => v.id === k)?.nickname ?? 'Vehicle')
  const vehicleRows = [...vehicles.map((v) => ({ key: v.id, label: v.nickname, icon: kindIcon[v.kind] })), { key: 'general', label: 'General', icon: 'toolbox' as const }]
    .map((r) => { const ls = lines.filter((l) => vKey(l) === r.key); return { ...r, lines: ls, jobs: new Set(ls.filter((l) => l.job).map(jKey)).size } }).filter((r) => r.lines.length)
  const inVehicle = lines.filter((l) => vKey(l) === level.v)
  const jobRows = [...new Set(inVehicle.map(jKey))].map((k) => ({ key: k, label: k === 'none' ? 'Not for a job' : inVehicle.find((l) => jKey(l) === k)!.job!.title, lines: inVehicle.filter((l) => jKey(l) === k) }))
    .sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.label.localeCompare(b.label)))
  const searching = !!needle && level.v !== 'later'
  const shown = searching ? lines : inVehicle.filter((l) => jKey(l) === level.job)
  const jobLabel = level.job === 'none' ? `${vehicleLabel(level.v)}: not for a job` : shown[0]?.job?.title ?? 'Job'
  const sumText = (ls: Line[]) => (ls.length && ls.every((l) => l.price == null) ? '' : gbp(ls.reduce((s, l) => s + (l.price ?? 0) * l.qty, 0)))
  const unpriced = lines.filter((l) => l.price == null).length

  // ---- Have: Tools (lent-out first, category filter) or Materials (by vehicle they fit, then Any vehicle).
  const owned = tools.filter((t) => t.state === 'owned')
  const haveTools = owned.filter((t) => kindOf(t) === 'tool' && (cat === 'all' || t.categoryId === cat) && hit(t.name))
    .sort((a, b) => (a.lentTo ? 0 : 1) - (b.lentTo ? 0 : 1) || a.name.localeCompare(b.name))
  const haveMats = owned.filter((t) => kindOf(t) === 'material' && hit(t.name)).sort((a, b) => a.name.localeCompare(b.name))
  const matGroups = [...vehicles.filter((v) => haveMats.some((t) => t.vehicleId === v.id)).map((v) => ({ label: `Fits ${v.nickname}`, items: haveMats.filter((t) => t.vehicleId === v.id) })),
    { label: 'Any vehicle', items: haveMats.filter((t) => !t.vehicleId || !vehicles.some((v) => v.id === t.vehicleId)) }].filter((g) => g.items.length)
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
          <Icon name="chevron" />
        </button>
      </li>
    )
  }

  return (
    <>
      <TopBar title="Kit" back={tab === 'buy' && level.v ? (level.job ? `/stuff?tab=buy&v=${level.v}` : '/stuff?tab=buy') : undefined} add={{ to: `/stuff/new?state=${tab === 'buy' ? 'wishlist' : 'owned'}&kind=${tab === 'have' ? haveKind : 'tool'}`, label: 'Add' }} />
      <Tabs label="Show" value={tab} onChange={pick} options={[{ value: 'buy', label: 'Shopping', count: countsTab.buy }, { value: 'have', label: 'Owned', count: countsTab.have }]} />
      {tab === 'have' && <FilterChips label="Kind" value={haveKind} onChange={(k) => { setHaveKind(k); if (params.get('kind')) navigate(`/stuff?tab=${tab}`, { replace: true }) }} options={[{ value: 'tool', label: 'Tools' }, { value: 'material', label: 'Materials' }]} />}
      <div className={`px-4 mb-3 grid gap-2 ${tab === 'have' && haveKind === 'tool' ? 'grid-cols-[1fr_auto]' : ''}`}>
        <label className="input w-full flex items-center gap-2 min-h-12">
          <Icon name="search" /><span className="sr-only">Search stuff</span>
          <input type="search" className="grow" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {tab === 'have' && haveKind === 'tool' && (
          <label><span className="sr-only">Category</span>
            <select className="select min-h-12 max-w-[11rem]" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="all">All categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {tab === 'buy' && (
        <>
          {!level.v && (
            <div className="card bg-base-200 mx-4 mb-3 p-4 flex-row items-center gap-3">
              <IconTile name="cart" tint="amber" size={48} />
              <span className="flex-1">
                <span className="block text-3xl font-bold tabular">{lines.length && unpriced === lines.length ? 'No prices yet' : gbp(total)}</span>
                <span className="block text-sm text-muted">{lines.length} to get{unpriced && unpriced < lines.length ? `, ${unpriced} of them without a price` : ''}</span>
              </span>
            </div>
          )}
          {lines.length === 0 && <EmptyState title={searching ? 'Nothing matches' : 'Nothing to get'} text="Things you need go here, from jobs, Running low, or added by hand." />}
          {/* Kit 22:12: one level per screen. Vehicles (and General), then a vehicle's jobs, then the items. Search lists items straight away. */}
          {!searching && !level.v && vehicleRows.length > 0 && (
            <ul className="card bg-base-200 mx-4 px-4 divide-y divide-neutral mb-4">
              {vehicleRows.map((r) => (
                <li key={r.key}>
                  <Link to={`/stuff?tab=buy&v=${r.key}`} className="flex items-center gap-3 min-h-16 py-2">
                    <IconTile name={r.icon} tint={r.key === 'general' ? 'grey' : 'blue'} />
                    <span className="flex-1 min-w-0"><span className="block font-bold">{r.label}</span><span className="block text-sm text-muted">{plural(r.lines.length, 'thing')}{/* Anya 22:12 #2: never item names in a summary row. */}{r.jobs ? ` · ${plural(r.jobs, 'job')}` : ''}</span></span>
                    <span className="tabular">{sumText(r.lines)}</span>
                    <Icon name="chevron" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {!searching && !level.v && maybe.length > 0 && (
            <ul className="card bg-base-200 mx-4 px-4 mb-4">
              <li>
                <Link to="/stuff?tab=buy&v=later" className="flex items-center gap-3 min-h-16 py-2">
                  <IconTile name="schedule" tint="grey" />
                  <span className="flex-1 min-w-0"><span className="block font-bold">Maybe someday</span><span className="block text-sm text-muted">{plural(maybe.length, 'thing')} · not on Shopping</span></span>
                  <Icon name="chevron" />
                </Link>
              </li>
            </ul>
          )}
          {!searching && level.v === 'later' && (
            <>
              <h2 className="text-xl font-bold px-4 mb-1">Maybe someday</h2>
              <FilterChips label="Kind" value={maybeKind} onChange={setMaybeKind} options={[{ value: 'all', label: 'All' }, { value: 'tool', label: 'Tools' }, { value: 'material', label: 'Materials' }]} />
              <p className="text-muted px-4 mb-2">Your starting list of ideas and wishes. Tap one to add it to a job or to Shopping.</p>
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
          {!searching && level.v && level.v !== 'later' && !level.job && (
            <>
              <h2 className="text-xl font-bold px-4 mb-2">{vehicleLabel(level.v)} <span className="tabular text-muted font-normal">{sumText(inVehicle)}</span></h2>
              <p className="px-4 mb-2"><Link className="link" to={level.v === 'general' ? '/garage/general' : `/garage/${level.v}`}>Open the {vehicleLabel(level.v)} board</Link></p>
              <ul className="card bg-base-200 mx-4 px-4 divide-y divide-neutral mb-4">
                {jobRows.map((r) => (
                  <li key={r.key}>
                    <Link to={`/stuff?tab=buy&v=${level.v}&job=${r.key}`} className="flex items-center gap-3 min-h-16 py-2">
                      <IconTile name={r.key === 'none' ? 'cart' : 'build'} tint={r.key === 'none' ? 'grey' : 'amber'} />
                      <span className="flex-1 min-w-0"><span className="block font-bold">{r.label}</span><span className="block text-sm text-muted">{plural(r.lines.length, 'thing')}</span></span>
                      <span className="tabular">{sumText(r.lines)}</span>
                      <Icon name="chevron" />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {(searching || (level.v && level.job)) && (
            <>
              {!searching && <h2 className="text-xl font-bold px-4 mb-2">{jobLabel} <span className="tabular text-muted font-normal">{sumText(shown)}</span></h2>}
              {shown.length > 0 && (
                <ul className="card bg-base-200 mx-4 px-4 divide-y divide-neutral mb-4">
                  {shown.map((l) => (
                    <li key={l.key}>
                      <button type="button" className="w-full flex items-center gap-3 min-h-16 py-2 text-left"
                        onClick={() => setSheet({ line: l, paid: l.price != null ? String(Number((l.price * l.qty).toFixed(2))) : '', amount: l.short != null ? String(l.short) : l.item && tracked(l.item) ? String(l.qty) : '' })}>
                        {rowBody(l.item, l.name, needle ? l.sub : l.sub.replace(/^For [^·]*(· )?/, '') || 'Need to get', 'buy', l.price, l.qty)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!searching && level.job && level.job !== 'none' && <p className="px-4 mb-4"><Link className="link" to={`/jobs/${level.job}?tab=ready`}>Open the job</Link></p>}
            </>
          )}
        </>
      )}

      {tab === 'have' && haveKind === 'tool' && (
        haveTools.length === 0
          ? <EmptyState title={needle ? 'Nothing matches' : 'No tools yet'} text="Add the tools you have, and where they live." />
          : <ul className="card bg-base-200 mx-4 px-4 divide-y divide-neutral mb-4">{haveTools.map(haveRow)}</ul>
      )}
      {tab === 'have' && haveKind === 'material' && (
        matGroups.length === 0
          ? <EmptyState title={needle ? 'Nothing matches' : 'No materials yet'} text="Oil, filters, sprays, cable ties. Amounts are optional; rough is fine." />
          : matGroups.map((g) => (
            <section key={g.label} aria-label={g.label} className="mb-3">
              <h2 className="section-label px-4 mb-1">{g.label}</h2>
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
              <label className="block"><span className="block text-sm font-bold mb-1">Price paid £</span>
                <input className="input w-28 tabular" type="number" step="0.01" min="0" inputMode="decimal" autoFocus value={sheet.paid} onChange={(e) => setSheet({ ...sheet, paid: e.target.value })} />
              </label>
              {sheet.line.item && tracked(sheet.line.item) && (
                <label className="block"><span className="block text-sm font-bold mb-1">Amount bought{sheet.line.item.unit ? ` (${sheet.line.item.unit})` : ''}</span>
                  <input className="input w-24 tabular" type="number" step="any" min="0" inputMode="decimal" value={sheet.amount} onChange={(e) => setSheet({ ...sheet, amount: e.target.value })} />
                </label>
              )}
              <button className="btn btn-primary"><Icon name="check" />Bought</button>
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
                  <label className="flex-1"><span className="sr-only">Add to which job</span>
                    <select className="select w-full" value={toJob} onChange={(e) => setToJob(e.target.value)}>
                      <option value="">Add to a job…</option>
                      {jobs.filter((x) => x.status !== 'Done' && x.status !== 'Sent to a shop').map((x) => <option key={x.id} value={x.id}>{[vehicles.find((v) => v.id === x.vehicleId)?.nickname ?? 'General', x.title].join(': ')}</option>)}
                    </select>
                  </label>
                  <button className="btn btn-primary" disabled={!toJob}>Add</button>
                </form>
              )}
              {sheet.line.maybe && sheet.line.item && <button type="button" className="btn btn-tonal" onClick={async () => { await db.tools.update(sheet.line.item!.id, { later: false, updatedAt: now() }); setSheet(null) }}><Icon name="cart" />Move to Shopping</button>}
              {!sheet.line.maybe && sheet.line.item?.state === 'wishlist' && !sheet.line.short && <button type="button" className="btn btn-tonal" onClick={async () => { await db.tools.update(sheet.line.item!.id, { later: true, updatedAt: now() }); setSheet(null) }}>Maybe someday</button>}
              {sheet.line.item && <button type="button" className="btn btn-tonal" onClick={() => { const i = sheet.line.item!.id; setSheet(null); setItemId(i) }}>Item details</button>}
              {sheet.line.job && <Link to={`/jobs/${sheet.line.job.id}?tab=ready`} className="btn btn-tonal">Open job</Link>}
              {sheet.line.short == null && (sheet.line.low
                ? <button type="button" className="btn btn-ghost" onClick={() => removeLine(sheet.line)}>Not low any more</button>
                : <button type="button" className="btn btn-ghost text-error" onClick={() => (sheet.sure ? removeLine(sheet.line) : setSheet({ ...sheet, sure: true }))}>{sheet.sure ? 'Tap again to remove' : 'Remove'}</button>)}
              <button type="button" className="btn btn-ghost ms-auto" onClick={() => setSheet(null)}>Cancel</button>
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
function buyLines(tools: Tool[], jobs: Job[], vehicles: Vehicle[]): Line[] {
  const open = jobs.filter((j) => counts(j, vehicles))
  const stock = stockPlan(jobs, tools, vehicles)
  const vName = (id?: string) => vehicles.find((v) => v.id === id)?.nickname
  const forJob = (j?: Job) => (j ? `For ${[vName(j.vehicleId), j.title].filter(Boolean).join(': ')}` : '')
  const jobFor = new Map<string, Job>()
  for (const j of open) { for (const id of j.toolIds) if (!jobFor.has(id)) jobFor.set(id, j); for (const p of j.parts) if (p.itemId && !p.bought && !jobFor.has(p.itemId)) jobFor.set(p.itemId, j) }
  const out: Line[] = []
  for (const t of tools) {
    const section = kindOf(t)
    const short = stock.short.get(t.id)
    if (tracked(t) && short) {
      // Pack size (optional): "2 × 5 L" instead of "3 L more"; the usual price is per pack.
      const packs = t.packSize ? Math.ceil(short.amount / t.packSize) : 1
      out.push({ key: t.id, name: t.name, item: t, section, qty: packs, short: t.packSize ? packs * t.packSize : short.amount, job: short.jobs[0],
        sub: `${t.packSize ? `${packs} × ${amountText(t.packSize, t.unit)} (short ${amountText(short.amount, t.unit)})` : `${amountText(short.amount, t.unit)} more`} · ${short.jobs.map((j) => j.title).join(', ')}`, price: priceOf(t) }) // usual price, as a rough figure
      continue
    }
    if (t.state === 'owned') {
      if (section === 'material' && t.low) out.push({ key: t.id, name: t.name, item: t, section, qty: 1, low: true, price: priceOf(t), sub: ['Running low', shopOf(t)].filter(Boolean).join(' · ') })
      continue
    }
    if (tracked(t) && jobFor.has(t.id)) continue // an open job needs it and there is enough on hand
    // QA U3: Maybe later = set aside, or only wanted by ideas / paused jobs. "Move to Shopping" sets later = false.
    const wantedBy = jobs.filter((x) => x.toolIds.includes(t.id) || x.parts.some((p) => p.itemId === t.id && !p.bought))
    if (t.later !== false && (t.later || (wantedBy.length && !wantedBy.some((x) => counts(x, vehicles))))) {
      out.push({ key: t.id, name: t.name, item: t, section, qty: 1, price: priceOf(t), maybe: true,
        sub: wantedBy.length ? `For ${wantedBy.map((x) => [vName(x.vehicleId), x.title].filter(Boolean).join(': ')).join(', ')}` : shopOf(t) ?? 'Maybe someday' })
      continue
    }
    const j = jobFor.get(t.id)
    const part = j?.parts.find((p) => p.itemId === t.id && !p.bought)
    out.push({ key: t.id, name: t.name, item: t, section, job: j, partId: part?.id, price: part?.price ?? priceOf(t), qty: part?.qty && !t.unit ? part.qty : 1,
      sub: [forJob(j), shopOf(t)].filter(Boolean).join(' · ') || 'Need to get' })
  }
  for (const j of open) for (const p of j.parts) {
    if (p.itemId || p.bought) continue
    out.push({ key: `${j.id}-${p.id}`, name: p.name, job: j, partId: p.id, price: p.price, qty: p.qty ?? 1, section: 'material', sub: forJob(j) })
  }
  return out
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
