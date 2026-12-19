import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, today, type StuffKind, type Tool, type ToolState } from '../db'
import { Field, ConfirmDialog } from './ui'
import { Icon } from './Icon'
import { showToast } from './inplace'
import { openKitItem, type FormProps } from './FormSheet'
import { kindOf, kindWord, linkOf, matchStuff, mergeItems, priceOf, statusOf } from '../lib/stuff'
import { similarName } from '../lib/dupes'
import { tr } from '../i18n'
import { DateField, backChips } from './DatePicker'

const NEW_CATEGORY = '__new'
const commonPlaces = ['Toolbox', 'Garage shelf', 'Shed', 'In the van', 'In the car']

/**
 * One Stuff item: a tool, part or fluid. Name, kind, Have / To buy, where it is, lent to, one link and price.
 * Older fields (wish status, deal, upgrade, notes) are kept as they are, just not shown, except notes.
 * Mark 18 Dec: a sheet now (new item, or the Kit item sheet's "More details"); the quick view is KitItemSheet.
 */
export function ItemForm({ id, q, done, guard }: FormProps) {
  const params = { get: (k: string) => q[k] }
  const here = useLocation().pathname
  const navigate = useNavigate()
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), [])
  const existing = useLiveQuery(() => (id ? db.tools.get(id) : undefined), [id])
  const places = useLiveQuery(async () => [...new Set([...commonPlaces, ...(await db.tools.toArray()).map((t) => t.where).filter((w): w is string => !!w)])], [])
  const vehicles = useLiveQuery(() => db.vehicles.toArray(), [])
  const allTools = useLiveQuery(() => db.tools.toArray(), [])
  const neededBy = useLiveQuery(() => (id ? db.jobs.filter((j) => j.status !== 'Done' && (j.toolIds.includes(id) || j.parts.some((p) => p.itemId === id))).toArray() : []), [id])

  const [f, setF] = useState({ name: '', kind: ((params.get('kind') as StuffKind) || 'tool') as StuffKind, state: ((params.get('state') as ToolState) || 'wishlist') as ToolState, categoryId: '', newCategory: '',
    where: '', lentName: '', lentSince: '', url: '', shop: '', price: '', paid: '', boughtOn: '', ownedDetail: '', notes: '',
    amount: '', unit: '', trackAmount: true, keepStocked: false, low: false, vehicleId: '', partNumber: '', packSize: '' })
  const [mergeQ, setMergeQ] = useState('')
  const [mergeInto, setMergeInto] = useState<Tool | null>(null)
  const [copied, setCopied] = useState(false)
  const set = (k: 'name' | 'categoryId' | 'newCategory' | 'where' | 'lentName' | 'lentSince' | 'url' | 'shop' | 'price' | 'paid' | 'boughtOn' | 'ownedDetail' | 'notes' | 'amount' | 'unit' | 'vehicleId' | 'partNumber' | 'packSize') => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))

  useEffect(() => {
    if (!existing) return
    setF({ name: existing.name, kind: (existing.kind as string) === 'part' || (existing.kind as string) === 'fluid' ? 'material' : existing.kind ?? 'tool', state: existing.state, categoryId: existing.categoryId, newCategory: '',
      where: existing.where ?? '', lentName: existing.lentTo?.name ?? '', lentSince: existing.lentTo?.since ?? '',
      url: linkOf(existing) ?? '', shop: existing.shop ?? '', price: priceOf(existing)?.toString() ?? '', paid: existing.paid?.toString() ?? '',
      boughtOn: existing.boughtAt?.slice(0, 10) ?? '', ownedDetail: existing.ownedDetail ?? '', notes: existing.notes ?? '',
      amount: existing.amount?.toString() ?? '', unit: existing.unit ?? '', trackAmount: existing.trackAmount !== false, keepStocked: !!existing.keepStocked,
      low: !!existing.low, vehicleId: existing.vehicleId ?? '', partNumber: existing.partNumber ?? '', packSize: existing.packSize?.toString() ?? '' })
  }, [existing])
  useEffect(() => { if (!f.categoryId && categories?.length) setF((x) => ({ ...x, categoryId: categories[0].id })) }, [categories, f.categoryId])

  if (id && !existing) return null

  async function save(e: FormEvent) {
    e.preventDefault()
    let catId = f.categoryId
    if (catId === NEW_CATEGORY) {
      catId = newId()
      await db.categories.add({ id: catId, name: f.newCategory.trim(), order: categories?.length ?? 0 })
    }
    const owned = f.state === 'owned'
    const mat = f.kind === 'material'
    const item: Tool = {
      ...(existing ?? {}),
      id: id ?? newId(), name: f.name.trim(), kind: f.kind, categoryId: catId, state: f.state,
      where: owned ? f.where.trim() || undefined : undefined,
      lentTo: owned && !mat && f.lentName.trim() ? { name: f.lentName.trim(), since: f.lentSince || today() } : undefined,
      url: f.url.trim() || undefined, shop: f.shop.trim() || undefined,
      price: f.price ? Number(f.price) : undefined,
      paid: owned && !mat && f.paid ? Number(f.paid) : owned ? existing?.paid : undefined,
      // A price paid always has a date, so it counts in Spending.
      boughtAt: owned && f.paid ? f.boughtOn || existing?.boughtAt || today() : existing?.boughtAt,
      ownedDetail: f.ownedDetail.trim() || undefined, notes: f.notes.trim() || undefined,
      // The old deal held the link and price; they live in url/price now.
      deal: existing?.deal && (f.url || f.price) ? undefined : existing?.deal,
      // Materials: amounts optional (rough is fine), fits a vehicle, keep stocked / Running low.
      amount: mat && f.trackAmount && f.amount !== '' ? Number(f.amount) : undefined,
      unit: mat ? f.unit.trim() || undefined : undefined,
      trackAmount: mat && !f.trackAmount ? false : undefined,
      keepStocked: mat && f.keepStocked ? true : undefined,
      low: mat && f.keepStocked && f.low ? true : undefined,
      vehicleId: mat ? f.vehicleId || undefined : undefined,
      partNumber: mat ? f.partNumber.trim() || undefined : undefined,
      packSize: mat && f.trackAmount && Number(f.packSize) > 0 ? Number(f.packSize) : undefined,
      createdAt: existing?.createdAt ?? now(), updatedAt: now(),
    }
    await db.tools.put(item)
    done()
    if (id) { openKitItem(id, true); return }
    // Show the list it went to, so a new item never seems to vanish (QA test 9).
    if (here === '/stuff') navigate(`/stuff?tab=${owned ? 'have' : 'buy'}`, { replace: true })
    showToast(owned ? tr('Added to Owned') : tr('Added to Shopping'), () => db.tools.delete(item.id))
  }
  async function remove() {
    if (!existing) return
    const before = existing
    guard.release(); done()
    await db.tools.delete(before.id)
    showToast(tr('Deleted'), () => db.tools.put({ ...before, updatedAt: now() }))
  }
  const open = (other: string) => { guard.release(); done(); openKitItem(other, true) }

  const enc = encodeURIComponent(f.name.trim())
  // Duplicates with other names (rule 9): offer the close match before adding a second one.
  const didYouMean = f.name.trim().length > 2 ? matchStuff(allTools ?? [], f.name).find((t) => t.id !== id) : undefined
  const twin = f.name.trim().length > 1 ? (allTools ?? []).find((t) => t.id !== id && similarName(t.name, f.name)) : undefined
  return (
    <>
      <form onInput={guard.touch} onChange={guard.touch} onSubmit={(e) => { guard.release(); void save(e) }} className="pb-2">
        <Field label={tr('Name')}><input className="input w-full" required value={f.name} onChange={set('name')} placeholder={tr('e.g. Torque wrench 40–200 Nm')} /></Field>

        {!id && twin && (
          <p role="status" className="rounded-xl bg-base-300 p-3 -mt-3 mb-5">{tr('You already have {x}.', { x: `${twin.name} (${statusOf(twin).text})` })} <button type="button" className="link font-bold min-h-11" onClick={() => open(twin.id)}>{tr('Open that one')}</button>. {tr('Saving adds another.')}</p>
        )}
        {!id && !twin && didYouMean && (
          <p role="status" className="rounded-xl bg-base-300 p-3 -mt-3 mb-5">{tr('Did you mean')}{' '}<button type="button" className="link font-bold min-h-11" onClick={() => open(didYouMean.id)}>{didYouMean.name}</button> ({statusOf(didYouMean).text})?</p>
        )}
        <fieldset className="mb-5">
          <legend className="text-sm font-bold mb-1">{tr('It\'s a')}</legend>
          <div className="flex gap-2">
            {(['tool', 'material'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k })}
                className={`flex-1 min-h-12 rounded-xl border border-neutral font-bold ${f.kind === k ? 'bg-base-content text-base-100' : ''}`}>{kindWord[k]}</button>
            ))}
          </div>
        </fieldset>

        <fieldset className="mb-5">
          <legend className="text-sm font-bold mb-1">{tr('Do you own it?')}</legend>
          <div className="flex gap-2">
            {([['owned', 'Owned'], ['wishlist', 'Need to get']] as const).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={f.state === v} onClick={() => setF({ ...f, state: v })}
                className={`flex-1 min-h-12 rounded-xl border border-neutral font-bold ${f.state === v ? 'bg-base-content text-base-100' : ''}`}>{l}</button>
            ))}
          </div>
        </fieldset>

        {f.state === 'owned' && (
          <>
            <Field label={tr('Where is it?')} hint={tr('Pick one or type your own.')}>
              <input className="input w-full" list="places" value={f.where} onChange={set('where')} placeholder={tr('e.g. Toolbox')} />
              <datalist id="places">{places?.map((p) => <option key={p} value={p} />)}</datalist>
            </Field>
            <div className="flex flex-wrap gap-2 -mt-3 mb-5">
              {places?.slice(0, 6).map((p) => (
                <button key={p} type="button" aria-pressed={f.where === p} onClick={() => setF({ ...f, where: p })}
                  className={`min-h-11 px-3 rounded-xl border border-neutral ${f.where === p ? 'bg-base-content text-base-100 font-bold' : ''}`}>{p}</button>
              ))}
            </div>
            {f.kind === 'tool' && <section aria-labelledby="lent-h" className="card bg-base-200 p-4 mb-5">
              <h2 id="lent-h" className="font-bold mb-2">{tr('Lent to someone?')}</h2>
              <input className="input w-full mb-3" aria-label={tr('Lent to (name)')} placeholder={tr('Name')} value={f.lentName} onChange={set('lentName')} />
              {f.lentName && <DateField label={tr('Since')} value={f.lentSince || today()} max={today()} quick={backChips()} onChange={(d) => setF((x) => ({ ...x, lentSince: d ?? '' }))} />}
              {existing?.lentTo && <button type="button" className="btn btn-tonal mt-2 justify-self-start" onClick={() => setF({ ...f, lentName: '', lentSince: '' })}>{tr('Got it back')}</button>}
            </section>}
            <Field label={tr('Brand or model')} hint={tr('Optional.')}><input className="input w-full" value={f.ownedDetail} onChange={set('ownedDetail')} placeholder={tr('e.g. Magnusson 42–210 Nm')} /></Field>
          </>
        )}

        {f.kind === 'material' && (
          <section aria-labelledby="mat-h" className="card bg-base-200 p-4 mb-5">
            <h2 id="mat-h" className="font-bold mb-2">{tr('How much')}{' '}{f.state === 'owned' ? 'you have' : 'you want'}</h2>
            {f.trackAmount && (
              <div className="grid grid-cols-[1fr_7rem] gap-2 mb-2">
                <input className="input w-full tabular" aria-label={tr('Amount')} type="number" step="any" min="0" inputMode="decimal" placeholder={tr('e.g. 5 (optional)')} value={f.amount} onChange={set('amount')} />
                <input className="input w-full" aria-label={tr('Unit')} list="units" placeholder={tr('L, ml, pcs')} value={f.unit} onChange={set('unit')} />
                <datalist id="units">{['L', 'ml', 'pcs', 'kg', 'm'].map((u) => <option key={u} value={u} />)}</datalist>
              </div>
            )}
            {f.trackAmount && (
              <label className="flex items-center gap-2 mb-2"><span className="flex-1">{tr('Comes in packs of')}{' '}<span className="text-muted">{tr('(optional)')}</span></span>
                <input className="input w-24 tabular" type="number" step="any" min="0" inputMode="decimal" placeholder={f.unit || 'e.g. 5'} value={f.packSize} onChange={set('packSize')} />
              </label>
            )}
            <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="checkbox" checked={!f.trackAmount} onChange={(e) => setF({ ...f, trackAmount: !e.target.checked })} />{tr('Don\'t track the amount')}</label>
            <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="checkbox" checked={f.keepStocked} onChange={(e) => setF({ ...f, keepStocked: e.target.checked, low: e.target.checked && f.low })} />{tr('Keep stocked')}</label>
            {f.keepStocked && f.state === 'owned' && (
              <button type="button" aria-pressed={f.low} onClick={() => setF({ ...f, low: !f.low })}
                className={`mt-2 min-h-12 px-4 rounded-xl border border-neutral font-bold ${f.low ? 'bg-base-content text-base-100' : ''}`}>{f.low ? tr("Running low: on Shopping") : tr("Running low")}</button>
            )}
            <p className="text-sm text-muted mt-2">{tr('Amounts are optional. Jobs that need it take from what you have; any shortfall goes on Shopping.')}</p>
          </section>
        )}
        {f.kind === 'material' && (
          <div className="grid grid-cols-2 gap-2">
            <Field label={tr('Fits')} hint={tr('Optional.')}>
              <select className="select w-full" value={f.vehicleId} onChange={set('vehicleId')}>
                <option value="">{tr('Any vehicle')}</option>
                {vehicles?.map((v) => <option key={v.id} value={v.id}>{v.nickname}</option>)}
              </select>
            </Field>
            <Field label={tr('Part number')} hint={tr('Optional.')}><input className="input w-full" value={f.partNumber} onChange={set('partNumber')} /></Field>
          </div>
        )}

        {f.kind === 'tool' && <Field label={tr('Category')}>
          <select className="select w-full" value={f.categoryId} onChange={set('categoryId')}>
            {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value={NEW_CATEGORY}>{tr('New category…')}</option>
          </select>
        </Field>}
        {f.kind === 'tool' && f.categoryId === NEW_CATEGORY && <Field label={tr('New category name')}><input className="input w-full" required value={f.newCategory} onChange={set('newCategory')} /></Field>}

        <div className="grid grid-cols-[1fr_8rem] gap-2">
          <Field label={tr('Shop')} hint={tr('Optional.')}><input className="input w-full" value={f.shop} onChange={set('shop')} placeholder={tr('e.g. Halfords')} /></Field>
          <Field label={tr('Price £')} hint={tr('Usual price.')}><input className="input w-full" type="number" step="0.01" min="0" inputMode="decimal" value={f.price} onChange={set('price')} /></Field>
        </div>
        <Field label={tr('Link')} hint={tr('Optional. A job can set its own price; this is only the default.')}>
          <input className="input w-full" type="url" inputMode="url" placeholder="https://" value={f.url} onChange={set('url')} />
        </Field>

        {f.state === 'owned' && f.kind === 'tool' && (
          <div className="grid grid-cols-2 gap-2">
            <Field label={tr('Price paid £')} hint={tr('Optional.')}><input className="input w-full" type="number" step="0.01" min="0" inputMode="decimal" value={f.paid} onChange={set('paid')} /></Field>
            {f.paid && <DateField label={tr('Bought on')} hint={tr('Counts in Spending.')} value={f.boughtOn || today()} max={today()} quick={backChips()} onChange={(d) => setF((x) => ({ ...x, boughtOn: d ?? '' }))} />}
          </div>
        )}

        <Field label={tr('Notes')} hint={tr('Optional.')}><textarea className="textarea w-full" rows={3} value={f.notes} onChange={set('notes')} /></Field>

        {!!neededBy?.length && (
          <p className="mb-4"><span className="text-muted">{tr('Needed for:')}{' '}</span>{neededBy.map((j, i) => <span key={j.id}>{i ? ', ' : ''}<Link className="link" to={`/jobs/${j.id}`} onClick={() => { guard.release(); done() }}>{j.title}</Link></span>)}</p>
        )}

        {f.state === 'wishlist' && f.name.trim() && (
          <div className="flex flex-wrap gap-2 mb-5">
            {f.url.trim() && <a className="btn btn-tonal" href={f.url.trim()} target="_blank" rel="noreferrer"><Icon name="cart" />{tr('Open link')}</a>}
            <a className="btn btn-tonal" href={`https://www.google.co.uk/search?tbm=shop&q=${enc}`} target="_blank" rel="noreferrer">{tr('Google Shopping')}</a>
            <a className="btn btn-tonal" href={`https://www.amazon.co.uk/s?k=${enc}`} target="_blank" rel="noreferrer">{tr('Amazon')}</a>
            <button type="button" className="btn btn-tonal" onClick={async () => { await navigator.clipboard.writeText(f.name.trim()); setCopied(true) }}><Icon name="copy" />{copied ? tr("Copied") : tr("Copy name")}</button>
          </div>
        )}

        {existing && (
          <section aria-labelledby="merge-h" className="mb-5">
            <h2 id="merge-h" className="text-sm font-bold mb-1">{tr('Same as another item?')}</h2>
            <input className="input w-full mb-2" aria-label={tr('Find the other item')} placeholder={tr('Type its name to merge them')} value={mergeQ} onChange={(e) => setMergeQ(e.target.value)} />
            {matchStuff((allTools ?? []).filter((t) => t.id !== existing.id && kindOf(t) === kindOf(existing)), mergeQ).map((t) => (
              <button key={t.id} type="button" className="btn btn-tonal w-full justify-start mb-1" onClick={() => setMergeInto(t)}>{tr('Merge into')}{' '}{t.name} ({statusOf(t).text})</button>
            ))}
          </section>
        )}

        <div className="flex flex-wrap gap-[10px] mb-2">
          <button type="submit" className="btn btn-primary">{tr('Save')}</button>
          {id && <button type="button" className="btn btn-ghost text-error" onClick={() => void remove()}>{tr('Delete')}</button>}
        </div>
      </form>
      <ConfirmDialog open={!!mergeInto} title={`Merge into ${mergeInto?.name ?? ''}?`}
        text={`“${existing?.name ?? ''}” becomes part of “${mergeInto?.name ?? ''}”. Amounts add up and jobs move over. This can't be undone.`}
        confirm="Merge" onConfirm={async () => { guard.release(); if (existing && mergeInto) { await mergeItems(existing, mergeInto); done(); openKitItem(mergeInto.id, true) } }} onCancel={() => setMergeInto(null)} />
    </>
  )
}
