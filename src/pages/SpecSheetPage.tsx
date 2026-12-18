import { useRef, useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now } from '../db'
import { TopBar, Field, ConfirmDialog, FoldSection } from '../components/ui'
import { Icon } from '../components/Icon'
import { hasSeedFor, seedSheet, specGroups, type Manual, type SpecGroup, type SpecRow } from '../lib/specSheet'

const blank = { group: 'Torque' as SpecGroup, item: '', value: '', source: '', url: '', manualId: '', page: '', confirmed: false }

/** Opens a stored PDF at a page, in a new tab. Blob links are made on tap so nothing leaks. */
function openManual(m: Manual, page?: number) {
  const url = URL.createObjectURL(m.blob)
  window.open(page ? `${url}#page=${page}` : url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Plain-text source first, so it never breaks; then the user's own manual page and a web link if there are any. */
function Source({ r, manuals }: { r: SpecRow; manuals: Manual[] }) {
  const m = r.manualId ? manuals.find((x) => x.id === r.manualId) : undefined
  return (
    <span className="block text-sm">
      <span className="text-muted">{r.source || (!m && !r.url ? 'No source yet' : '')}</span>
      {m && <> <button type="button" className="link text-accent print:hidden min-h-11" onClick={(e) => { e.stopPropagation(); openManual(m, r.page) }}>My manual{r.page ? `, page ${r.page}` : ''}</button>
        <span className="hidden print:inline"> ({m.name}{r.page ? `, page ${r.page}` : ''})</span></>}
      {r.url && <> <a className="link text-accent print:hidden" href={r.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Web page</a>
        <span className="hidden print:inline text-xs break-all"> {r.url}</span></>}
    </span>
  )
}

/** A vehicle's torque and fluids sheet: every figure with its source, ❓ until confirmed. Printable. */
export function SpecSheetPage() {
  const { id = '' } = useParams()
  const vehicle = useLiveQuery(() => db.vehicles.get(id), [id])
  const rows = useLiveQuery(() => db.specRows.where('vehicleId').equals(id).sortBy('order'), [id])
  const manuals = useLiveQuery(() => db.manuals.where('vehicleId').equals(id).sortBy('createdAt'), [id])
  const [dropManual, setDropManual] = useState<Manual | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [editing, setEditing] = useState<SpecRow | null>(null)
  const [f, setF] = useState(blank)
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (vehicle === undefined || !rows || !manuals) return <TopBar title="Torque and fluids" back={`/garage/${id}`} />
  if (vehicle === null) return <TopBar title="Vehicle not found" back="/" />

  function open(r: SpecRow | null) {
    setEditing(r)
    setF(r ? { group: r.group, item: r.item, value: r.value, source: r.source ?? '', url: r.url ?? '', manualId: r.manualId ?? '', page: r.page != null ? String(r.page) : '', confirmed: r.confirmed } : blank)
    dialog.current?.showModal()
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    const fields = {
      group: f.group, item: f.item.trim(), value: f.value.trim(), source: f.source.trim() || undefined,
      url: f.url.trim() || undefined, manualId: f.manualId || undefined, page: f.manualId && f.page ? Number(f.page) : undefined,
      confirmed: f.confirmed, updatedAt: now(),
    }
    if (editing) await db.specRows.update(editing.id, fields)
    else await db.specRows.add({ ...fields, id: newId(), vehicleId: id, order: rows!.length, createdAt: now() })
    dialog.current?.close()
  }
  async function remove() {
    if (editing) await db.specRows.delete(editing.id)
    setConfirmDelete(false); dialog.current?.close()
  }

  const groups = specGroups.map((g) => ({ g, items: rows.filter((r) => r.group === g) })).filter((x) => x.items.length)
  const unsure = rows.filter((r) => !r.confirmed).length

  return (
    <>
      {/* Print: just the sheet. */}
      <style>{'@media print { nav, .skip-link { display: none !important } main { padding-bottom: 0 !important } header { position: static !important } a { color: inherit } }'}</style>
      <TopBar title="Torque and fluids" back={`/garage/${id}`}
        action={rows.length > 0 && <button className="btn btn-ghost print:hidden" onClick={() => window.print()}><Icon name="print" />Print</button>} />
      <div className="px-4">
        <p className="mb-1"><b>{vehicle.nickname}</b> · {[vehicle.make, vehicle.model, vehicle.reg, vehicle.engineCode && `engine ${vehicle.engineCode}`].filter(Boolean).join(' · ')}</p>
        <p className="text-sm opacity-80 mb-4">❓ = not confirmed by the maker, so check it before you rely on it.{unsure ? ` ${unsure} to check.` : ''}</p>

        {rows.length === 0 && (
          <div className="bg-base-200 rounded-box p-4 mb-4">
            <p className="mb-3">No figures yet. Add each torque, fluid or tyre figure with where it came from.</p>
            {hasSeedFor(vehicle.reg) && <button className="btn btn-secondary" onClick={() => seedSheet(id)}>Fill from my notes</button>}
          </div>
        )}

        {groups.map(({ g, items }) => (
          <section key={g} className="mb-5 break-inside-avoid" aria-labelledby={`g-${g}`}>
            <h2 id={`g-${g}`} className="text-lg font-bold mb-1">{g}</h2>
            <ul className="divide-y divide-base-300 border-y border-base-300">
              {items.map((r) => (
                <li key={r.id}>
                  <button className="w-full text-left py-3 min-h-12 flex gap-3 items-start" onClick={() => open(r)} aria-label={`Edit ${r.item}`}>
                    <span className="flex-1">
                      <span className="block text-sm font-bold">{r.item}</span>
                      <span className="block">{r.value}{!r.confirmed && <span title="Not confirmed"> ❓</span>}</span>
                      <Source r={r} manuals={manuals} />
                    </span>
                    <span className="text-sm opacity-80 pt-1 print:hidden">Edit</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <button className="btn btn-tonal mb-6 print:hidden" onClick={() => open(null)}><Icon name="add" />Add a figure</button>
      </div>

      <div className="print:hidden">
        <FoldSection title="My manuals" summary={manuals.length || 'None yet'}>
          <p className="text-muted mb-2">Keep your own copy of a manual (PDF). It's saved in the app, your backup and your vault, so it works without the internet. Then link a figure to its page.</p>
          <ul className="mb-2">
            {manuals.map((m) => (
              <li key={m.id} className="flex items-center gap-2 min-h-12">
                <button className="flex-1 text-left link" onClick={() => openManual(m)}>{m.name}</button>
                <span className="text-sm text-muted tabular">{(m.size / 1048576).toFixed(1)} MB</span>
                <button className="btn btn-ghost btn-sm" aria-label={`Remove ${m.name}`} onClick={() => setDropManual(m)}>Remove</button>
              </li>
            ))}
          </ul>
          <label className="btn btn-tonal">
            <Icon name="add" />Add a manual (PDF)
            <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              await db.manuals.add({ id: newId(), vehicleId: id, name: file.name.replace(/\.pdf$/i, ''), blob: file, size: file.size, createdAt: now() })
            }} />
          </label>
        </FoldSection>
      </div>

      <dialog ref={dialog} className="modal" aria-labelledby="spec-title">
        <form className="modal-box rounded-[28px] bg-base-200" onSubmit={save}>
          <h2 id="spec-title" className="text-xl font-bold mb-4">{editing ? 'Edit figure' : 'Add a figure'}</h2>
          <Field label="Group">
            <select className="select w-full" value={f.group} onChange={(e) => setF({ ...f, group: e.target.value as SpecGroup })}>
              {specGroups.map((g) => <option key={g}>{g}</option>)}
            </select>
          </Field>
          <Field label="What" hint="e.g. Drain plug"><input className="input w-full" required value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })} /></Field>
          <Field label="Figure" hint="e.g. 30 Nm, new washer"><input className="input w-full" required value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
          <Field label="Where it came from" hint="Plain words, so it never breaks. e.g. VW owner's manual, page 434"><input className="input w-full" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} /></Field>
          {manuals.length > 0 && (
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <Field label="In my manual (optional)">
                <select className="select w-full" value={f.manualId} onChange={(e) => setF({ ...f, manualId: e.target.value })}>
                  <option value="">None</option>
                  {manuals.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </Field>
              <Field label="Page"><input className="input w-full" type="number" inputMode="numeric" min="1" disabled={!f.manualId} value={f.page} onChange={(e) => setF({ ...f, page: e.target.value })} /></Field>
            </div>
          )}
          <Field label="Web link (optional)"><input className="input w-full" type="url" placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
          <label className="label min-h-12 gap-3 text-base-content text-base mb-2">
            <input type="checkbox" className="checkbox checkbox-primary" checked={f.confirmed} onChange={(e) => setF({ ...f, confirmed: e.target.checked })} />
            Confirmed by the maker's manual or sheet
          </label>
          <div className="modal-action flex-wrap">
            {editing && <button type="button" className="btn btn-ghost text-error me-auto" onClick={() => setConfirmDelete(true)}>Delete</button>}
            <button type="button" className="btn btn-ghost" onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save</button>
          </div>
        </form>
      </dialog>
      <ConfirmDialog open={!!dropManual} title="Remove this manual?" text={`“${dropManual?.name}” will be removed from the app. Figures linked to it keep their written source.`}
        confirm="Remove" onCancel={() => setDropManual(null)} onConfirm={async () => {
          const m = dropManual!
          await db.transaction('rw', db.manuals, db.specRows, async () => {
            await db.specRows.where('vehicleId').equals(id).filter((r) => r.manualId === m.id).modify((r) => { delete r.manualId; delete r.page })
            await db.manuals.delete(m.id)
          })
          setDropManual(null)
        }} />
      <ConfirmDialog open={confirmDelete} title="Delete this figure?" text={`“${f.item}” will be removed from the sheet.`}
        confirm="Delete" onConfirm={remove} onCancel={() => setConfirmDelete(false)} />
    </>
  )
}
