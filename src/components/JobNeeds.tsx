import { useState, type FormEvent } from 'react'
import { OpenLink } from './FormSheet'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, today, type Job, type JobPart, type StuffKind, type Tool } from '../db'
import { IconTile } from './IconTile'
import { Icon } from './Icon'
import { addAmount, amountText, specWarning, counts, kindWord, lookOf, matchStuff, needsOf, priceOf, statusOf, stockPlan, toBuyTotal, toneClass, shortDay, tracked, type Need } from '../lib/stuff'
import { tr } from '../i18n'

export { needsCount } from '../lib/stuff'

/**
 * A job's needs (Anya v3 #5): "To buy for this job" with a per-job price box, then "Already have".
 * Adding a need searches Stuff first and says "You already have this (where)".
 * A need's price belongs to this job only: editing it never changes the item's default price.
 */
export function JobNeeds({ job }: { job: Job }) {
  const tools = useLiveQuery(() => db.tools.toArray(), [])
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), [])
  // Shared stock needs every open job (two cars, same oil: rule 1).
  const others = useLiveQuery(() => Promise.all([db.jobs.toArray(), db.vehicles.toArray()]), [])
  const [q, setQ] = useState('')
  const [newKind, setNewKind] = useState<StuffKind>('material')
  const [newPrice, setNewPrice] = useState('')
  const [editing, setEditing] = useState<{ key: string; name: string; qty: string; price: string; url: string } | null>(null)
  const [buying, setBuying] = useState<{ key: string; paid: string; amount: string } | null>(null)
  const [saved, setSaved] = useState('')
  if (!tools || !categories || !others) return null

  const j = job
  const [jobs, vehicles] = others
  const vehicle = vehicles.find((v) => v.id === j.vehicleId)
  const stock = stockPlan(jobs.map((x) => (x.id === j.id ? j : x)), tools, vehicles)
  const counted = counts(j, vehicles)
  const needs = needsOf(j, tools, stock)
  const toBuy = needs.filter((n) => !n.have)
  const have = needs.filter((n) => n.have)
  const { total, unpriced } = toBuyTotal(needs)
  const save = async (patch: Partial<Job>) => { await db.jobs.update(j.id, { ...patch, updatedAt: now() }); setSaved('Saved just now') }

  /** Old tool links become part lines with itemId when they get their own price or qty. */
  const asPart = (n: Need, patch: Partial<JobPart>): Partial<Job> => n.part
    ? { parts: j.parts.map((x) => (x.id === n.part!.id ? { ...x, ...patch } : x)) }
    : { toolIds: j.toolIds.filter((id) => id !== n.item!.id), parts: [...j.parts, { id: newId(), itemId: n.item!.id, name: n.item!.name, price: priceOf(n.item!), url: n.item!.url, bought: false, qty: 1, ...patch }] }
  const remove = (n: Need): Partial<Job> => n.part ? { parts: j.parts.filter((x) => x.id !== n.part!.id) } : { toolIds: j.toolIds.filter((id) => id !== n.item!.id) }

  async function bought(n: Need, paidText: string, amountTextIn: string) {
    const paid = paidText === '' ? undefined : Number(paidText)
    await save(asPart(n, { bought: true, price: paid, boughtAt: today() }))
    // Materials pool: what you bought adds to the item's amount, for any job (rule 7).
    if (amountTextIn !== '') await addAmount(n.item, Number(amountTextIn))
    // You have it now. The job's line carries the price, so the item gets no second "paid" (no double count).
    if (n.item && n.item.state === 'wishlist') await db.tools.update(n.item.id, { state: 'owned', wishStatus: undefined, updatedAt: now() })
    setBuying(null)
  }
  async function addExisting(t: Tool) {
    if (needs.some((n) => n.item?.id === t.id)) { setQ(''); return }
    await save({ parts: [...j.parts, { id: newId(), itemId: t.id, name: t.name, price: priceOf(t), url: t.url, bought: false, qty: 1 }] })
    setQ('')
  }
  async function addNew(e: FormEvent) {
    e.preventDefault()
    const name = q.trim()
    if (!name) return
    const cat = categories!.find((c) => /consumable/i.test(c.name) && newKind !== 'tool') ?? categories![0]
    // A material added on a car's job lands in Materials, tagged to fit that car (rule 12).
    const item: Tool = { id: newId(), name, kind: newKind, categoryId: cat.id, state: 'wishlist', price: newPrice ? Number(newPrice) : undefined, vehicleId: newKind === 'material' ? j.vehicleId : undefined, createdAt: now(), updatedAt: now() }
    await db.tools.add(item)
    await save({ parts: [...j.parts, { id: newId(), itemId: item.id, name, price: item.price, bought: false, qty: 1 }] })
    setQ(''); setNewPrice('')
  }

  const matches = matchStuff(tools, q)
  const owned = matches.find((t) => t.state === 'owned')

  /** Shared amounts, in words: "Have, enough", "Short 3 L, shared with Polo oil change". */
  const stockLine = (n: Need): { text: string; tone: 'buy' | 'have' } | undefined => {
    if (!tracked(n.item)) return undefined
    const t = n.item!
    if (!counted) return { text: `${amountText(t.amount!, t.unit)} on hand · not counted while ${j.status === 'Paused' ? 'paused' : 'not planned'}`, tone: 'have' }
    if (!n.stock) return undefined
    const shared = n.stock.sharedWith.filter((x) => x.id !== j.id).map((x) => x.title)
    const sw = shared.length ? `, shared with ${shared.join(', ')}` : ''
    return n.stock.enough ? { text: `Enough · ${amountText(t.amount!, t.unit)} on hand${sw}`, tone: 'have' } : { text: `Short ${amountText(n.stock.short, t.unit)}${sw}`, tone: 'buy' }
  }

  const row = (n: Need) => {
    const look = lookOf(n.item ?? { kind: n.kind } as Tool)
    const st = n.item ? statusOf(n.item) : undefined
    const unit = n.item?.unit
    const sv = stockLine(n)
    const line = sv ? sv : n.part?.bought ? { text: `Bought${n.part.boughtAt ? ` · ${shortDay(n.part.boughtAt)}` : ''}${n.price != null ? ` · ${gbp(n.price)}` : ''}`, tone: 'have' as const }
      : n.have && st ? st : !n.have ? { text: st?.text ?? 'Need to get', tone: 'buy' as const } : { text: tr('Owned'), tone: 'have' as const }
    if (editing?.key === n.key) {
      return (
        <li key={n.key} className="py-3">
          <form className="grid gap-2" onSubmit={async (e) => {
            e.preventDefault()
            const patch: Partial<JobPart> = { name: editing.name.trim() || n.name, qty: n.item?.unit ? (Number(editing.qty) > 0 ? Number(editing.qty) : undefined) : Number(editing.qty) > 1 ? Number(editing.qty) : undefined, price: editing.price === '' ? undefined : Number(editing.price), url: editing.url.trim() || undefined }
            await save(asPart(n, patch)); setEditing(null)
          }}>
            <label className="block"><span className="block text-sm font-bold mb-1">{tr('Name')}</span>
              <input className="input w-full" required value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <div className="grid grid-cols-[5rem_7rem_1fr] gap-2">
              <label><span className="block text-sm font-bold mb-1">{n.item?.unit ? `Amount (${n.item.unit})` : tr("How many")}</span>
                <input className="input w-full" type="number" min="0" step="any" inputMode="decimal" value={editing.qty} onChange={(e) => setEditing({ ...editing, qty: e.target.value })} /></label>
              <label><span className="block text-sm font-bold mb-1">{tr('Price, £')}</span>
                <input className="input w-full" type="number" step="0.01" min="0" inputMode="decimal" value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value })} /></label>
              <label><span className="block text-sm font-bold mb-1">{tr('Link')}{' '}<span className="font-normal text-muted">{tr('(optional)')}</span></span>
                <input className="input w-full" type="url" placeholder="https://" value={editing.url} onChange={(e) => setEditing({ ...editing, url: e.target.value })} /></label>
            </div>
            <p className="text-sm text-muted">{tr('The price is for this job only.')}{' '}{n.item ? <OpenLink className="link" to={`/stuff/${n.item.id}`}>{tr('Edit the item itself')}</OpenLink> : null}</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary">{tr('Save')}</button>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>{tr('Cancel')}</button>
              {!n.have && <button type="button" className="btn btn-tonal" onClick={() => { setEditing(null); setBuying({ key: n.key, paid: n.price != null ? String(n.price) : '', amount: tracked(n.item) ? String(n.stock?.short || n.qty) : '' }) }}><Icon name="check" />{tr('I bought this')}</button>}
              <button type="button" className="btn btn-ghost text-error ms-auto" onClick={async () => { await save(remove(n)); setEditing(null) }}>{tr('Remove from job')}</button>
            </div>
          </form>
        </li>
      )
    }
    return (
      <li key={n.key} className="py-2">
        <div className="flex items-center gap-3 min-h-14">
          <IconTile name={look[0]} tint={look[1]} />
          <button type="button" className="flex-1 min-w-0 text-left" aria-label={`Edit ${n.name}`}
            onClick={() => setEditing({ key: n.key, name: n.part?.name ?? n.name, qty: String(n.qty), price: n.price != null ? String(n.price) : '', url: n.part?.url ?? n.item?.url ?? '' })}>
            <span className={`block ${n.part?.bought ? 'text-muted' : ''}`}>{n.name}{unit ? ` · ${amountText(n.qty, unit)}` : n.qty > 1 ? ` × ${n.qty}` : ''}</span>
            <span className={`block text-sm ${toneClass[line.tone]}`}>{line.text}</span>
            {specWarning(n.item, vehicle) && <span className="block text-sm text-warning"><b>{tr('Check:')}</b> {specWarning(n.item, vehicle)}</span>}
          </button>
          {n.price != null && !n.part?.bought && <span className="tabular shrink-0">{gbp(n.price * (tracked(n.item) ? 1 : n.qty))}</span>}
        </div>
        {!n.have && (buying?.key === n.key ? (
          <form className="flex flex-wrap items-center gap-2 ps-[52px] pb-1" onSubmit={(e) => { e.preventDefault(); void bought(n, buying.paid, buying.amount) }}>
            <label className="flex items-center gap-2">{tr('Price paid £')}
              <input className="input input-sm w-24 tabular" type="number" step="0.01" min="0" inputMode="decimal" autoFocus value={buying.paid} onChange={(e) => setBuying({ ...buying, paid: e.target.value })} />
            </label>
            {tracked(n.item) && (
              <label className="flex items-center gap-2">{tr('Amount bought')}{unit ? ` (${unit})` : ''}
                <input className="input input-sm w-20 tabular" type="number" step="any" min="0" inputMode="decimal" value={buying.amount} onChange={(e) => setBuying({ ...buying, amount: e.target.value })} />
              </label>
            )}
            <button className="btn btn-primary btn-sm">{tr('Bought')}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBuying(null)}>{tr('Cancel')}</button>
          </form>
        ) : null)}
      </li>
    )
  }

  return (
    <div className="px-4">
      {saved && <p role="status" className="text-sm text-muted text-right -mt-2 mb-1">{saved}</p>}
      <form onSubmit={addNew} className="mb-4">
        <label className="block mb-2">
          <span className="block text-sm font-bold mb-1">{tr('Add a tool or material')}</span>
          <input className="input w-full" placeholder={tr('e.g. Wire brush')} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {owned && (
          <p role="status" className="rounded-xl bg-base-300 p-3 mb-2"><b>{tr('You already have this:')}</b> {owned.name}{owned.where ? ` (${owned.where})` : ''}{owned.lentTo ? `. Lent to ${owned.lentTo.name}.` : ''}</p>
        )}
        {matches.length > 0 && (
          <ul className="card bg-base-200 px-4 divide-y divide-neutral mb-2">
            {matches.map((t) => {
              const st = statusOf(t), look = lookOf(t), added = needs.some((n) => n.item?.id === t.id)
              return (
                <li key={t.id}>
                  <button type="button" disabled={added} className="w-full flex items-center gap-3 min-h-14 text-left" onClick={() => addExisting(t)}>
                    <IconTile name={look[0]} tint={look[1]} />
                    <span className="flex-1"><span className="block">{t.name}</span><span className={`block text-sm ${toneClass[st.tone]}`}>{added ? tr("Already on this job") : st.text}</span></span>
                    {!added && <span className="text-accent font-bold">{tr('Add')}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {q.trim() && (
          <div className="grid gap-2">
            <p className="text-sm text-muted">{tr('Or add “')}{q.trim()}{tr('” as new. It goes on your Shopping list.')}</p>
            <div role="group" aria-label={tr('It\'s a')} className="flex gap-2">
              {(['material', 'tool'] as const).map((k) => (
                <button key={k} type="button" aria-pressed={newKind === k} onClick={() => setNewKind(k)}
                  className={`min-h-11 px-4 rounded-xl border border-neutral font-bold ${newKind === k ? 'bg-base-content text-base-100' : ''}`}>{kindWord[k]}</button>
              ))}
              <input className="input w-24" aria-label={tr('Price in pounds (optional)')} type="number" step="0.01" min="0" inputMode="decimal" placeholder="£" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
            </div>
            <button className="btn btn-tonal justify-self-start"><Icon name="add" />{tr('Add as new')}</button>
          </div>
        )}
      </form>
      <div className="flex items-baseline gap-2 mb-1">
        <h2 className="section-label flex-1 flex items-center gap-2 !text-primary"><Icon name="cart" size={18} />{tr('Shopping')}</h2>
        {toBuy.length > 0 && <span className="tabular font-bold">{gbp(total)}</span>}
      </div>
      {unpriced > 0 && <p className="text-sm text-muted mb-1">{tr('Plus')}{' '}{unpriced}{' '}{tr('without a price')}</p>}
      {toBuy.length === 0 ? <p className="text-muted mb-4">{tr('Nothing to get.')}</p> : <ul className="card bg-base-200 px-4 divide-y divide-neutral mb-4">{toBuy.map(row)}</ul>}

      <h2 className="section-label mb-1 flex items-center gap-2"><Icon name="check" size={18} />{tr('Owned (')}{have.length})</h2>
      {have.length === 0 ? <p className="text-muted mb-4">{tr('Nothing yet.')}</p> : <ul className="card bg-base-200 px-4 divide-y divide-neutral mb-4">{have.map(row)}</ul>}

    </div>
  )
}
