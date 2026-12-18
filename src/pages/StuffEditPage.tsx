import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, today, type StuffKind, type Tool, type ToolState } from '../db'
import { TopBar, Field, ConfirmDialog } from '../components/ui'
import { Icon } from '../components/Icon'
import { kindOf, kindWord, linkOf, lookOf, matchStuff, mergeItems, priceOf, shopOf, statusOf, toneClass } from '../lib/stuff'
import { similarName } from '../lib/dupes'
import { IconTile } from '../components/IconTile'
import { tr } from '../i18n'
import { useDiscardGuard } from '../lib/discardGuard'

const NEW_CATEGORY = '__new'
const commonPlaces = ['Toolbox', 'Garage shelf', 'Shed', 'In the van', 'In the car']

/**
 * One Stuff item: a tool, part or fluid. Name, kind, Have / To buy, where it is, lent to, one link and price.
 * Older fields (wish status, deal, upgrade, notes) are kept as they are, just not shown, except notes.
 */
export function StuffEditPage() {
  const guard = useDiscardGuard() // Mark (Anya S2)
  const { id } = useParams()
  const [params] = useSearchParams()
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
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [mergeQ, setMergeQ] = useState('')
  const [editing, setEditing] = useState(params.get('edit') === '1')  // Mark: Kit item sheet's "More details" opens the form
  const [lendTo, setLendTo] = useState<string | null>(null)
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

  const back = `/stuff?tab=${f.state === 'owned' ? 'have' : 'buy'}`
  if (id && existing === undefined) return <TopBar title={tr('Item')} back="/stuff" />
  if (id && existing === null) return <TopBar title={tr('Item not found')} back="/stuff" />

  // QA U13: an item opens on a short view (where, lent to, quick actions); the full form is behind Edit.
  if (id && existing && !editing) {
    const t = existing
    const st = statusOf(t)
    const look = lookOf(t)
    const quick = async (patch: Partial<Tool>) => { await db.tools.update(t.id, { ...patch, updatedAt: now() }); setLendTo(null) }
    return (
      <>
        <TopBar title={t.name} back={back} search={false} action={<button type="button" className="btn btn-text" onClick={() => setEditing(true)}>{tr('Edit')}</button>} />
        <div className="px-4 pt-2">
          <div className="flex items-center gap-3 mb-4">
            <IconTile name={look[0]} tint={look[1]} size={48} />
            <span className="flex-1"><span className="block text-sm text-muted">{kindWord[kindOf(t)]}{t.ownedDetail ? ` · ${t.ownedDetail}` : ''}</span><span className={`block font-bold ${toneClass[st.tone]}`}>{st.text}</span></span>
          </div>
          {kindOf(t) === 'tool' && t.state === 'owned' && (
            t.lentTo
              ? <button type="button" className="btn btn-tonal mb-4" onClick={() => quick({ lentTo: undefined })}>{tr('Got it back')}</button>
              : lendTo == null
                ? <button type="button" className="btn btn-tonal mb-4" onClick={() => setLendTo('')}>{tr('Lend it')}</button>
                : <form className="flex gap-2 mb-4" onSubmit={(e) => { e.preventDefault(); if (lendTo.trim()) void quick({ lentTo: { name: lendTo.trim(), since: today() } }) }}>
                    <input className="input flex-1" aria-label={tr('Lent to (name)')} placeholder={tr('Who has it?')} autoFocus value={lendTo} onChange={(e) => setLendTo(e.target.value)} />
                    <button className="btn btn-primary">{tr('Save')}</button>
                  </form>
          )}
          {kindOf(t) === 'material' && t.keepStocked && t.state === 'owned' && (
            <button type="button" aria-pressed={!!t.low} className="btn btn-tonal mb-4" onClick={() => quick({ low: !t.low })}>{t.low ? tr("Not low any more") : tr("Running low")}</button>
          )}
          {t.state === 'wishlist' && <button type="button" className="btn btn-primary mb-4 ms-0" onClick={() => quick({ state: 'owned', wishStatus: undefined, later: undefined })}><Icon name="check" />{tr('I own it now')}</button>}
          <dl className="card bg-base-200 px-4 mb-4 divide-y divide-neutral">
            {[['Where', t.where], ['Fits', vehicles?.find((v) => v.id === t.vehicleId)?.nickname], ['Part number', t.partNumber], ['Shop', shopOf(t)], ['Usual price', priceOf(t) != null ? gbp(priceOf(t)!) : undefined]]
              .filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-3 min-h-12 items-center"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>)}
          </dl>
          {t.notes && <p className="whitespace-pre-line mb-4">{t.notes}</p>}
          {!!neededBy?.length && (
            <p className="mb-4"><span className="text-muted">{tr('Needed for:')}{' '}</span>{neededBy.map((j, i) => <span key={j.id}>{i ? ', ' : ''}<Link className="link" to={`/jobs/${j.id}`}>{j.title}</Link></span>)}</p>
          )}
          {linkOf(t) && <a className="btn btn-tonal mb-6" href={linkOf(t)} target="_blank" rel="noreferrer"><Icon name="cart" />{tr('Open link')}</a>}
        </div>
      </>
    )
  }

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
    if (id) { setEditing(false); return }
    navigate(`/stuff?tab=${owned ? 'have' : 'buy'}${owned ? `&kind=${f.kind}` : ''}`)
  }
  async function remove() {
    if (id) await db.tools.delete(id)
    navigate(back)
  }

  const q = encodeURIComponent(f.name.trim())
  // Duplicates with other names (rule 9): offer the close match before adding a second one.
  const didYouMean = f.name.trim().length > 2 ? matchStuff(allTools ?? [], f.name).find((t) => t.id !== id) : undefined
  const twin = f.name.trim().length > 1 ? (allTools ?? []).find((t) => t.id !== id && similarName(t.name, f.name)) : undefined
  const words = kindWord[f.kind].toLowerCase()
  return (
    <>
      <TopBar title={id ? `Edit ${words}` : tr("Add to your stuff")} back={back} search={false} />
      <form onInput={guard.touch} onChange={guard.touch} onSubmit={(e) => { guard.release(); void save(e) }} className="px-4 pt-2">
        {guard.dialog}
        <Field label={tr('Name')}><input className="input w-full" required value={f.name} onChange={set('name')} placeholder={tr('e.g. Torque wrench 40–200 Nm')} /></Field>

        {!id && twin && (
          <p role="status" className="rounded-xl bg-base-300 p-3 -mt-3 mb-5">{tr('You already have {x}.', { x: `${twin.name} (${statusOf(twin).text})` })} <Link className="link font-bold" to={`/stuff/${twin.id}`}>{tr('Open that one')}</Link>. {tr('Saving adds another.')}</p>
        )}
        {!id && !twin && didYouMean && (
          <p role="status" className="rounded-xl bg-base-300 p-3 -mt-3 mb-5">{tr('Did you mean')}{' '}<Link className="link font-bold" to={`/stuff/${didYouMean.id}`}>{didYouMean.name}</Link> ({statusOf(didYouMean).text})?</p>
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
              <div className="grid grid-cols-[1fr_10rem] gap-2">
                <input className="input w-full" aria-label={tr('Lent to (name)')} placeholder={tr('Name')} value={f.lentName} onChange={set('lentName')} />
                <input className="input w-full" aria-label={tr('Since')} type="date" value={f.lentSince || (f.lentName ? today() : '')} onChange={set('lentSince')} />
              </div>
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
            {f.paid && <Field label={tr('Bought on')} hint={tr('Counts in Spending.')}><input className="input w-full" type="date" value={f.boughtOn || today()} onChange={set('boughtOn')} /></Field>}
          </div>
        )}

        <Field label={tr('Notes')} hint={tr('Optional.')}><textarea className="textarea w-full" rows={3} value={f.notes} onChange={set('notes')} /></Field>

        {!!neededBy?.length && (
          <p className="mb-4"><span className="text-muted">{tr('Needed for:')}{' '}</span>{neededBy.map((j, i) => <span key={j.id}>{i ? ', ' : ''}<Link className="link" to={`/jobs/${j.id}`}>{j.title}</Link></span>)}</p>
        )}

        {f.state === 'wishlist' && f.name.trim() && (
          <div className="flex flex-wrap gap-2 mb-5">
            {f.url.trim() && <a className="btn btn-tonal" href={f.url.trim()} target="_blank" rel="noreferrer"><Icon name="cart" />{tr('Open link')}</a>}
            <a className="btn btn-tonal" href={`https://www.google.co.uk/search?tbm=shop&q=${q}`} target="_blank" rel="noreferrer">{tr('Google Shopping')}</a>
            <a className="btn btn-tonal" href={`https://www.amazon.co.uk/s?k=${q}`} target="_blank" rel="noreferrer">{tr('Amazon')}</a>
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

        <div className="flex flex-wrap gap-2 mb-6">
          <button type="submit" className="btn btn-primary">{tr('Save')}</button>
          {id && <button type="button" className="btn btn-ghost text-error" onClick={() => setConfirmDelete(true)}>{tr('Delete')}</button>}
        </div>
      </form>
      <ConfirmDialog open={!!mergeInto} title={`Merge into ${mergeInto?.name ?? ''}?`}
        text={`“${existing?.name ?? ''}” becomes part of “${mergeInto?.name ?? ''}”. Amounts add up and jobs move over. This can't be undone.`}
        confirm="Merge" onConfirm={async () => { guard.release(); if (existing && mergeInto) { await mergeItems(existing, mergeInto); navigate(`/stuff/${mergeInto.id}`) } }} onCancel={() => setMergeInto(null)} />
      <ConfirmDialog open={confirmDelete} title={`Delete this ${words}?`} text={`“${f.name}” will be removed from your stuff. Jobs keep their own line for it. This can't be undone.`}
        confirm="Delete" onConfirm={() => { guard.release(); void remove() }} onCancel={() => setConfirmDelete(false)} />
    </>
  )
}
