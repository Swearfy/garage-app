import { useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, now, today, type Tool } from '../db'
import { kindOf, kindWord, linkOf, lookOf, priceOf, shopOf, statusOf, toneClass } from '../lib/stuff'
import { InlineText, Sheet, saveWithUndo, showToast } from './inplace'
import { IconTile } from './IconTile'
import { openForm } from './FormSheet'
import { SheetActions } from './ui'
import { Icon } from './Icon'
import { tr } from '../i18n'

/**
 * Mark (Anya 22:45, "Where a sheet is still better: a Kit item's details"): tapping a Kit row opens this sheet.
 * Quick actions on top, then each detail edits in place (name, where, shop, price, part number, link, notes) with Undo.
 * Rare fields (kind, category, amounts, keep stocked, fits) stay on the full form behind "More details" (ItemForm sheet).
 */
export function KitItemSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const t = useLiveQuery(() => (id ? db.tools.get(id) : undefined), [id])
  const vehicles = useLiveQuery(() => db.vehicles.toArray(), [])
  const neededBy = useLiveQuery(() => (id ? db.jobs.filter((j) => j.status !== 'Done' && (j.toolIds.includes(id) || j.parts.some((p) => p.itemId === id))).toArray() : []), [id])
  const [lendTo, setLendTo] = useState<string | null>(null)
  if (!id || !t) return null
  const st = statusOf(t)
  const look = lookOf(t)
  const save = (patch: Partial<Tool>, text = 'Saved') => saveWithUndo(db.tools, t.id, patch, text)
  const close = () => { setLendTo(null); onClose() }
  type Row = [string, keyof Tool, string | undefined, string?]
  const rows: Row[] = ([
    ['Where', 'where', t.where, 'e.g. Toolbox'],
    ['Shop', 'shop', shopOf(t)],
    ['Part number', 'partNumber', t.partNumber],
  ].filter(([, k]) => k !== 'partNumber' || kindOf(t) === 'material') as Row[])
  return (
    <Sheet open title={kindWord[kindOf(t)]} onClose={close}>
      <div className="flex items-center gap-3 mb-3">
        <IconTile name={look[0]} tint={look[1]} size={48} />
        <span className="flex-1 min-w-0">
          <span className="block text-lg font-bold">
            <InlineText label={tr('Name')} value={t.name} onSave={(v) => { if (v) return save({ name: v }) }} inputClass="text-lg font-bold" />
          </span>
          <span className={`block font-bold ${toneClass[st.tone]}`}>{st.text}{t.ownedDetail ? <span className="font-normal text-muted"> · {t.ownedDetail}</span> : null}</span>
        </span>
      </div>

      <div className="flex flex-wrap gap-[10px] mb-4">
        {t.state === 'wishlist' && <button type="button" className="btn btn-primary" onClick={() => save({ state: 'owned', wishStatus: undefined, later: undefined, boughtAt: t.boughtAt ?? today() }, tr('Moved to Owned'))}><Icon name="check" />{tr('I own it now')}</button>}
        {kindOf(t) === 'tool' && t.state === 'owned' && (
          t.lentTo
            ? <button type="button" className="btn btn-tonal" onClick={() => save({ lentTo: undefined }, tr('Got it back'))}>{tr('Got it back')}</button>
            : lendTo == null
              ? <button type="button" className="btn btn-tonal" onClick={() => setLendTo('')}>{tr('Lend it')}</button>
              : <form className="flex gap-2 w-full items-end" onSubmit={(e) => { e.preventDefault(); if (lendTo.trim()) { void save({ lentTo: { name: lendTo.trim(), since: today() } }, tr('Lent to {x}', { x: lendTo.trim() })); setLendTo(null) } }}>
                  <label className="flex-1"><span className="block text-sm font-bold mb-1">{tr('Lent to')}</span>
                  <input className="input w-full" placeholder={tr('e.g. Dave')} autoFocus value={lendTo} onChange={(e) => setLendTo(e.target.value)} /></label>
                  <button className="btn btn-primary">{tr('Save')}</button>
                </form>
        )}
        {kindOf(t) === 'material' && t.keepStocked && t.state === 'owned' && (
          <button type="button" aria-pressed={!!t.low} className="btn btn-tonal" onClick={() => save({ low: !t.low })}>{t.low ? tr("Not low any more") : tr("Running low")}</button>
        )}
        {linkOf(t) && <a className="btn btn-tonal" href={linkOf(t)} target="_blank" rel="noreferrer"><Icon name="cart" />{tr('Open link')}</a>}
      </div>

      <dl className="mb-4 divide-y divide-neutral border-y border-neutral">
        {rows.map(([label, key, value, ph]) => (
          <div key={key} className="flex items-center gap-3 min-h-12">
            <dt className="text-muted w-[110px] shrink-0">{label}</dt>
            <dd className="flex-1 min-w-0"><InlineText label={label} value={value} placeholder={ph ?? tr("Not added")} onSave={(v) => save({ [key]: v || undefined } as Partial<Tool>)} /></dd>
          </div>
        ))}
        <div className="flex items-center gap-3 min-h-12">
          <dt className="text-muted w-[110px] shrink-0">{tr('Usual price')}</dt>
          <dd className="flex-1 min-w-0"><InlineText label={tr('Usual price')} value={priceOf(t) != null ? String(priceOf(t)) : ''} placeholder={tr('Not added')} format={(v) => gbp(Number(v))}
            onSave={(v) => { const n = Number(v.replace(/[£,\s]/g, '')); if (v && !(n >= 0)) return; return save({ price: v ? n : undefined, ...(t.deal ? { deal: { ...t.deal, price: undefined } } : {}) }) }} /></dd>
        </div>
        <div className="flex items-center gap-3 min-h-12">
          <dt className="text-muted w-[110px] shrink-0">{tr('Link')}</dt>
          <dd className="flex-1 min-w-0 break-all"><InlineText label={tr('Link')} value={linkOf(t)} placeholder={tr('Paste a shop link')}
            onSave={(v) => save({ url: v || undefined, ...(t.deal ? { deal: { ...t.deal, url: undefined } } : {}) })} /></dd>
        </div>
        {t.vehicleId && <div className="flex items-center gap-3 min-h-12"><dt className="text-muted w-[110px] shrink-0">{tr('Fits')}</dt><dd>{vehicles?.find((v) => v.id === t.vehicleId)?.nickname}</dd></div>}
      </dl>

      <div className="mb-4">
        <span className="block text-muted mb-1">{tr('Notes')}</span>
        <InlineText multiline label={tr('Notes')} value={t.notes} placeholder={tr('Add a note')} onSave={(v) => save({ notes: v || undefined })} />
      </div>

      {!!neededBy?.length && (
        <p className="mb-4"><span className="text-muted">{tr('Needed for:')}{' '}</span>{neededBy.map((j, i) => <span key={j.id}>{i ? ', ' : ''}<Link className="link" to={`/jobs/${j.id}`} onClick={close}>{j.title}</Link></span>)}</p>
      )}

      <SheetActions actions={[{ label: tr('More details'), icon: 'tune', onClick: () => { close(); openForm({ kind: 'item', id: t.id }, true) } }]}
        onDelete={async () => {
          const before = t
          close()
          await db.tools.delete(t.id)
          showToast(tr('Deleted'), () => db.tools.put({ ...before, updatedAt: now() }))
        }} />
    </Sheet>
  )
}
