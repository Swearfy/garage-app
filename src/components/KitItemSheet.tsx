import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, today, type Job, type Tool } from '../db'
import { kindOf, linkOf, lookOf, mergeItems, priceOf, shopOf } from '../lib/stuff'
import { InlineText, Sheet, saveWithUndo, showToast } from './inplace'
import { IconTile } from './IconTile'
import { Icon } from './Icon'
import { defaultFate } from './FinishJob'
import { openForm } from './FormSheet'
import { fmtDate, tr, trv } from '../i18n'

/**
 * Mark (Anya's redesign 18 Dec 22:35, canvas "Kit item sheet"): one flat sheet, the same from Kit and from a job's Needs.
 * Header tile + name (tap to rename) + Merge + Delete. Kind Tool/Part/Material and Owned/Shopping as segments.
 * A 2-column grid: Where is it, Category, Price, How many, then any extra fields, "+ Add field". Used for (jobs and
 * vehicle, each with ✕), "+ Add to a job or vehicle". "When a job is finished: Keep in Kit | Log with job". Notes.
 * Every change saves straight away with "Saved · Undo".
 */
type Kind = 'tool' | 'part' | 'material'
const presets = [tr('Toolbox'), tr('Shed'), tr('In the car')]

export function KitItemSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const t = useLiveQuery(() => (id ? db.tools.get(id) : undefined), [id])
  const all = useLiveQuery(() => db.tools.toArray(), [])
  const cats = useLiveQuery(async () => (await db.categories.toArray()).sort((a, b) => a.order - b.order), [])
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).toArray(), [])
  const jobs = useLiveQuery(() => db.jobs.filter((j) => j.status !== 'Done').toArray(), [])
  const [sheet, setSheet] = useState<null | 'merge' | 'link' | 'field' | 'delete'>(null)
  const [mergeInto, setMergeInto] = useState<Tool | null>(null)
  const [newCat, setNewCat] = useState<string | null>(null)
  const [lendTo, setLendTo] = useState<string | null>(null)
  if (!id || !t) return null
  const save = (patch: Partial<Tool>, text = tr('Saved')) => saveWithUndo(db.tools, t.id, patch, text)
  const close = () => { setSheet(null); setMergeInto(null); setNewCat(null); setLendTo(null); onClose() }
  const kind: Kind = kindOf(t) === 'tool' ? 'tool' : t.part ? 'part' : 'material'
  const look = lookOf(t)
  const usedIn = (jobs ?? []).filter((j) => j.toolIds.includes(t.id) || j.parts.some((p) => p.itemId === t.id))
  const vName = (vid?: string) => vehicles?.find((v) => v.id === vid)?.nickname
  // Locations you use, most-used first, then the generic presets.
  const counts = new Map<string, number>()
  for (const x of all ?? []) if (x.where?.trim()) counts.set(x.where.trim(), (counts.get(x.where.trim()) ?? 0) + 1)
  const places = [...new Set([...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w), ...presets])]
  const fate = t.onFinish ?? (defaultFate(t) === 'keep' ? 'keep' : 'log')
  const seg = (on: boolean, tone?: string) => `min-h-11 rounded-md px-2 ${on ? `${tone ?? 'bg-[var(--nav-pill)]'} text-strong font-bold` : 'text-muted'}`
  const extra: { key: string; label: string; value?: string; onSave: (v: string) => unknown }[] = [
    ...(shopOf(t) ? [{ key: 'shop', label: tr('Shop'), value: shopOf(t), onSave: (v: string) => save({ shop: v || undefined }) }] : []),
    ...(linkOf(t) ? [{ key: 'link', label: tr('Link'), value: linkOf(t), onSave: (v: string) => save({ url: v || undefined, ...(t.deal ? { deal: { ...t.deal, url: undefined } } : {}) }) }] : []),
    ...(t.partNumber ? [{ key: 'pn', label: tr('Part number'), value: t.partNumber, onSave: (v: string) => save({ partNumber: v || undefined }) }] : []),
    ...(t.fields ?? []).map((f, i) => ({ key: `f${i}`, label: f.label, value: f.value, onSave: (v: string) => save({ fields: v ? t.fields!.map((x, k) => (k === i ? { ...x, value: v } : x)) : t.fields!.filter((_, k) => k !== i) }) })),
  ]
  const unlinkJob = (j: Job) => saveWithUndo(db.jobs, j.id, { toolIds: j.toolIds.filter((x) => x !== t.id), parts: j.parts.filter((p) => p.itemId !== t.id) }, tr('Removed from {x}', { x: j.title }))
  const linkJob = async (j: Job) => {
    setSheet(null)
    if (kindOf(t) === 'tool') await saveWithUndo(db.jobs, j.id, { toolIds: [...new Set([...j.toolIds, t.id])] }, tr('Added to {x}', { x: j.title }))
    else await saveWithUndo(db.jobs, j.id, { parts: [...j.parts, { id: newId(), name: t.name, itemId: t.id, price: priceOf(t), bought: t.state === 'owned' }] }, tr('Added to {x}', { x: j.title }))
  }

  return (
    <Sheet open title={kind === 'tool' ? tr('Tool') : kind === 'part' ? tr('Part') : tr('Material')} onClose={close}>
      <div className="flex flex-col gap-5 pb-1">
        <div className="flex items-start gap-2">
          <IconTile name={look[0]} tint={look[1]} size={48} />
          <div className="flex-1 min-w-0">
            <span className="block text-xl font-bold text-strong"><InlineText quiet label={tr('Name')} value={t.name} onSave={(v) => { if (v) return save({ name: v }) }} inputClass="text-xl font-bold" /></span>
            <span className="block text-sm text-muted">{tr('Added {date}', { date: fmtDate(t.createdAt, { day: 'numeric', month: 'short' }) })} · {tr('tap the name to rename')}</span>
          </div>
          <button type="button" className="btn btn-tonal btn-icon" aria-label={tr('Merge with another item')} onClick={() => setSheet('merge')}><Icon name="merge" /></button>
          <button type="button" className="btn btn-tonal btn-icon" aria-label={tr('Delete item')} onClick={() => setSheet('delete')}><Icon name="trash" /></button>
        </div>

        <div role="radiogroup" aria-label={tr('Kind')} className="grid grid-cols-3 gap-2 p-1 rounded-lg bg-base-300">
          {(['tool', 'part', 'material'] as Kind[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={seg(kind === k)}
              onClick={() => save(k === 'tool' ? { kind: 'tool', part: undefined } : { kind: 'material', part: k === 'part' || undefined, onFinish: t.onFinish })}>
              {k === 'tool' ? tr('Tool') : k === 'part' ? tr('Part') : tr('Material')}
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label={tr('Owned or shopping')} className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-base-300">
          <button type="button" role="radio" aria-checked={t.state === 'owned'} className={seg(t.state === 'owned', 'bg-[color-mix(in_oklab,#86C98F_25%,transparent)]')}
            onClick={() => { if (t.state !== 'owned') void save({ state: 'owned', wishStatus: undefined, later: undefined, low: false, boughtAt: t.boughtAt ?? today() }, tr('Moved to Owned')) }}>{tr('Owned')}</button>
          <button type="button" role="radio" aria-checked={t.state === 'wishlist'} className={seg(t.state === 'wishlist')}
            onClick={() => { if (t.state !== 'wishlist') void save({ state: 'wishlist', later: false }, tr('Moved to Shopping')) }}>{tr('Shopping')}</button>
        </div>

        {(kind === 'tool' && t.state === 'owned') || (kind !== 'tool' && t.keepStocked && t.state === 'owned') || linkOf(t) ? (
          <div className="flex flex-wrap gap-2">
            {kind === 'tool' && t.state === 'owned' && (t.lentTo
              ? <button type="button" className="btn btn-tonal min-h-11" onClick={() => save({ lentTo: undefined }, tr('Got it back'))}>{tr('Got it back from {x}', { x: t.lentTo.name })}</button>
              : lendTo == null ? <button type="button" className="btn btn-tonal min-h-11" onClick={() => setLendTo('')}>{tr('Lend it')}</button>
              : <form className="flex gap-2 w-full" onSubmit={(e) => { e.preventDefault(); if (lendTo.trim()) { void save({ lentTo: { name: lendTo.trim(), since: today() } }, tr('Lent to {x}', { x: lendTo.trim() })); setLendTo(null) } }}>
                  <input className="input flex-1" aria-label={tr('Lent to')} placeholder={tr('e.g. Dave')} autoFocus value={lendTo} onChange={(e) => setLendTo(e.target.value)} />
                  <button className="btn btn-primary btn-icon" aria-label={tr('Save')}><Icon name="check" /></button>
                  <button type="button" className="btn btn-tonal btn-icon" aria-label={tr('Cancel')} onClick={() => setLendTo(null)}><Icon name="close" /></button>
                </form>)}
            {kind !== 'tool' && t.keepStocked && t.state === 'owned' && <button type="button" aria-pressed={!!t.low} className="btn btn-tonal min-h-11" onClick={() => save({ low: !t.low })}>{t.low ? tr('Not low any more') : tr('Running low')}</button>}
            {linkOf(t) && <a className="btn btn-tonal min-h-11" href={linkOf(t)} target="_blank" rel="noreferrer"><Icon name="cart" />{tr('Open link')}</a>}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <Box label={tr('Where is it')}>
            <input className="w-full bg-transparent outline-none min-h-12" list="kit-places" aria-label={tr('Where is it')} defaultValue={t.where ?? ''} key={`w${t.where}`} placeholder={tr('e.g. Toolbox')}
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (t.where ?? '')) void save({ where: v || undefined }) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
            <datalist id="kit-places">{places.map((p) => <option key={p} value={p} />)}</datalist>
          </Box>
          <Box label={tr('Category')}>
            {newCat == null
              ? <select className="w-full bg-transparent outline-none min-h-12" aria-label={tr('Category')} value={t.categoryId} onChange={(e) => { if (e.target.value === '__new') setNewCat(''); else void save({ categoryId: e.target.value }) }}>
                  {!cats?.some((c) => c.id === t.categoryId) && <option value={t.categoryId}>{tr('No category')}</option>}
                  {cats?.map((c) => <option key={c.id} value={c.id}>{trv(c.name)}</option>)}
                  <option value="__new">{tr('New category…')}</option>
                </select>
              : <input autoFocus className="w-full bg-transparent outline-none min-h-12" aria-label={tr('New category')} value={newCat} onChange={(e) => setNewCat(e.target.value)}
                  onBlur={async () => { const n = newCat.trim(); setNewCat(null); if (!n) return; const cid = newId(); await db.categories.add({ id: cid, name: n, order: (cats?.length ?? 0) }); await save({ categoryId: cid }) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setNewCat(null) }} />}
          </Box>
          <Box label={tr('Price')}><InlineText label={tr('Price')} value={priceOf(t) != null ? String(priceOf(t)) : ''} placeholder={tr('Not added')} format={(v) => gbp(Number(v))}
            onSave={(v) => { const n = Number(v.replace(/[£,\s]/g, '')); if (v && !(n >= 0)) return; return save({ price: v ? n : undefined, ...(t.deal ? { deal: { ...t.deal, price: undefined } } : {}) }) }} /></Box>
          <Box label={tr('How many')}><InlineText type="number" label={tr('How many')} value={t.amount != null ? String(t.amount) : ''} placeholder="1" format={(v) => `${v}${t.unit ? ` ${t.unit}` : ''}`}
            onSave={(v) => { const n = Number(v); if (v && !(n >= 0)) return; return save({ amount: v ? n : undefined }) }} /></Box>
          {extra.map((f) => <Box key={f.key} label={f.label}><InlineText label={f.label} value={f.value} onSave={(v) => { void f.onSave(v) }} /></Box>)}
          <button type="button" className="self-end min-h-12 rounded-lg border border-dashed border-neutral text-accent" onClick={() => setSheet('field')}>+ {tr('Add field')}</button>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted">{tr('Used for')}</span>
          {usedIn.map((j) => (
            <div key={j.id} className="min-h-12 rounded-lg bg-base-300 ps-4 pe-1 flex items-center gap-2">
              <Link className="flex-1 min-w-0 text-strong min-h-11 flex items-center" to={`/jobs/${j.id}`} onClick={close}>{vName(j.vehicleId) ? `${vName(j.vehicleId)} · ` : ''}{j.title}</Link>
              <button type="button" className="btn btn-ghost btn-icon" aria-label={tr('Remove from {x}', { x: j.title })} onClick={() => void unlinkJob(j)}><Icon name="close" /></button>
            </div>
          ))}
          {t.vehicleId && (
            <div className="min-h-12 rounded-lg bg-base-300 ps-4 pe-1 flex items-center gap-2">
              <span className="flex-1 min-w-0 text-strong">{vName(t.vehicleId) ?? tr('A vehicle')} · {tr('general')}</span>
              <button type="button" className="btn btn-ghost btn-icon" aria-label={tr('Remove from {x}', { x: vName(t.vehicleId) ?? '' })} onClick={() => save({ vehicleId: undefined })}><Icon name="close" /></button>
            </div>
          )}
          <button type="button" className="min-h-12 rounded-lg bg-[var(--nav-pill)] text-strong" onClick={() => setSheet('link')}>+ {tr('Add to a job or vehicle')}</button>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted">{tr('When a job is finished')}</span>
          <div role="radiogroup" aria-label={tr('When a job is finished')} className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-base-300">
            <button type="button" role="radio" aria-checked={fate === 'keep'} className={seg(fate === 'keep')} onClick={() => save({ onFinish: 'keep' })}>{tr('Keep in Kit')}</button>
            <button type="button" role="radio" aria-checked={fate === 'log'} className={seg(fate === 'log')} onClick={() => save({ onFinish: 'log' })}>{tr('Log with job')}</button>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-sm text-muted">{tr('Notes')}</span>
          <div className="rounded-lg bg-base-300 px-3 py-1"><InlineText multiline label={tr('Notes')} value={t.notes} placeholder={tr('Add a note')} onSave={(v) => save({ notes: v || undefined })} /></div>
        </div>
        {kind !== 'tool' && <button type="button" className="btn btn-text self-start px-0 min-h-11" onClick={() => { close(); openForm({ kind: 'item', id: t.id }, true) }}><Icon name="tune" />{tr('Amounts and restocking')}</button>}
      </div>

      <Sheet open={sheet === 'link'} title={tr('Add to a job or vehicle')} onClose={() => setSheet(null)}>
        <ul className="divide-y divide-neutral">
          {(jobs ?? []).filter((j) => !usedIn.includes(j)).map((j) => (
            <li key={j.id}><button type="button" className="w-full min-h-12 text-left" onClick={() => void linkJob(j)}>{vName(j.vehicleId) ? <span className="text-muted">{vName(j.vehicleId)} · </span> : null}{j.title}</button></li>
          ))}
          {(vehicles ?? []).filter((v) => v.id !== t.vehicleId).map((v) => (
            <li key={v.id}><button type="button" className="w-full min-h-12 text-left" onClick={() => { setSheet(null); void save({ vehicleId: v.id }, tr('Linked to {x}', { x: v.nickname })) }}>{v.nickname} <span className="text-muted">· {tr('general')}</span></button></li>
          ))}
        </ul>
      </Sheet>

      <AddField open={sheet === 'field'} t={t} onClose={() => setSheet(null)} onAdd={(label, value) => {
        setSheet(null)
        if (label === 'shop') return save({ shop: value })
        if (label === 'link') return save({ url: value })
        if (label === 'pn') return save({ partNumber: value })
        return save({ fields: [...(t.fields ?? []), { label, value }] })
      }} />

      <Sheet open={sheet === 'merge'} title={mergeInto ? tr('Merge into {x}?', { x: mergeInto.name }) : tr('Merge with…')} onClose={() => { setSheet(null); setMergeInto(null) }}>
        {mergeInto ? (
          <>
            <p className="mb-4">{tr('{x} goes away. Its jobs, amount, place and notes move to {y}.', { x: t.name, y: mergeInto.name })}</p>
            <div className="flex gap-3">
              <button type="button" className="btn btn-tonal flex-1" onClick={() => setMergeInto(null)}>{tr('Back')}</button>
              <button type="button" className="btn btn-primary flex-1" onClick={async () => { const into = mergeInto; await mergeItems(t, into); close(); showToast(tr('Merged into {x}', { x: into.name })) }}>{tr('Merge')}</button>
            </div>
          </>
        ) : (
          <ul className="divide-y divide-neutral">
            {(all ?? []).filter((x) => x.id !== t.id && kindOf(x) === kindOf(t)).sort((a, b) => a.name.localeCompare(b.name)).map((x) => (
              <li key={x.id}><button type="button" className="w-full min-h-12 text-left" onClick={() => setMergeInto(x)}>{x.name}</button></li>
            ))}
          </ul>
        )}
      </Sheet>

      <Sheet open={sheet === 'delete'} title={tr('Delete {x}?', { x: t.name })} onClose={() => setSheet(null)}>
        <p className="mb-4 text-muted">{usedIn.length ? tr('It comes off {n} jobs too. You can undo straight after.', { n: usedIn.length }) : tr('You can undo straight after.')}</p>
        <div className="flex gap-3">
          <button type="button" className="btn btn-primary flex-1" onClick={() => setSheet(null)}>{tr('Keep it')}</button>
          <button type="button" className="btn btn-tonal flex-1" onClick={async () => {
            const before = t
            close()
            await db.tools.delete(t.id)
            showToast(tr('Deleted'), () => db.tools.put({ ...before, updatedAt: now() }))
          }}><Icon name="trash" />{tr('Delete')}</button>
        </div>
      </Sheet>
    </Sheet>
  )
}

function Box({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 min-w-0">
      <span className="text-sm text-muted">{label}</span>
      <div className="rounded-lg bg-base-300 px-3 min-h-12 flex items-center min-w-0 [&_button]:mx-0 [&_button]:px-0">{children}</div>
    </div>
  )
}

function AddField({ open, t, onClose, onAdd }: { open: boolean; t: Tool; onClose: () => void; onAdd: (label: string, value: string) => unknown }) {
  const [label, setLabel] = useState<string | null>(null)
  const [own, setOwn] = useState('')
  const [value, setValue] = useState('')
  const reset = () => { setLabel(null); setOwn(''); setValue('') }
  const known = [
    ...(!shopOf(t) ? [{ key: 'shop', label: tr('Shop') }] : []),
    ...(!linkOf(t) ? [{ key: 'link', label: tr('Link') }] : []),
    ...(!t.partNumber ? [{ key: 'pn', label: tr('Part number') }] : []),
  ]
  return (
    <Sheet open={open} title={tr('Add field')} onClose={() => { reset(); onClose() }}>
      {label == null ? (
        <ul className="divide-y divide-neutral">
          {known.map((k) => <li key={k.key}><button type="button" className="w-full min-h-12 text-left" onClick={() => setLabel(k.key)}>{k.label}</button></li>)}
          <li><button type="button" className="w-full min-h-12 text-left text-accent" onClick={() => setLabel('')}>{tr('Your own, e.g. Range or Size')}</button></li>
        </ul>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); const l = label || own.trim(); if (!l || !value.trim()) return; void onAdd(l, value.trim()); reset() }}>
          {label === '' && <input autoFocus className="input w-full" aria-label={tr('Field name')} placeholder={tr('Field name, e.g. Range')} value={own} onChange={(e) => setOwn(e.target.value)} />}
          <input autoFocus={label !== ''} className="input w-full" aria-label={tr('Value')} placeholder={tr('Value')} value={value} onChange={(e) => setValue(e.target.value)} />
          <button className="btn btn-primary">{tr('Add field')}</button>
        </form>
      )}
    </Sheet>
  )
}
