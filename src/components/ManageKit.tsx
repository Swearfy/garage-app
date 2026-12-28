import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { InlineText, Sheet } from './inplace'
import { Icon } from './Icon'
import { addCategory, addPlace, deleteCategory, deletePlace, oneCategories, renameCategory, renamePlace, usePlaces } from '../lib/kitManage'
import { tr, trv } from '../i18n'

interface Line { key: string; name: string; count: number }

/** Categories and Locations (W9): rename, delete, add. Deleting asks nothing and keeps the items; the message has Undo. */
function ManageSheet({ open, title, note, addLabel, lines, onRename, onDelete, onAdd, onClose }: {
  open: boolean; title: string; note: string; addLabel: string; lines: Line[]
  onRename: (l: Line, name: string) => void | Promise<void>; onDelete: (l: Line) => void; onAdd: (name: string) => Promise<unknown>; onClose: () => void
}) {
  const [text, setText] = useState<string | null>(null)
  const close = () => { setText(null); onClose() }
  return (
    <Sheet open={open} title={title} onClose={close}>
      <ul>{lines.map((l) => (
        <li key={l.key} className="note-row note-line !gap-2">
          <span className="flex-1 min-w-0"><InlineText row label={l.name} value={l.name} format={(x) => <span className="flex gap-3"><span className="flex-1 min-w-0">{x}</span><span className="text-sm text-muted tabular">{l.count || ''}</span></span>} onSave={(v) => (v && v !== l.name ? onRename(l, v) : undefined)} /></span>
          <button type="button" className="w-11 h-11 shrink-0 flex items-center justify-center text-muted" aria-label={tr('Remove {x}', { x: l.name })} onClick={() => onDelete(l)}><Icon name="trash" size={20} /></button>
        </li>
      ))}</ul>
      {text == null
        ? <button type="button" className="link-btn mt-2" onClick={() => setText('')}><Icon name="add" size={20} />{addLabel}</button>
        : <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void onAdd(text).then(() => setText(null)) }}>
            <input autoFocus className="box flex-1 min-w-0" aria-label={addLabel} placeholder={tr('Name')} value={text} onChange={(e) => setText(e.target.value)} />
            <button type="submit" className="btn btn-primary !rounded-[10px]" disabled={!text.trim()}>{tr('Save')}</button>
          </form>}
      <p className="text-sm text-muted mt-2">{note}</p>
    </Sheet>
  )
}

export function ManagePlacesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const places = usePlaces()
  return <ManageSheet open={open} onClose={onClose} title={tr('Places')} addLabel={tr('Add location')} note={tr('Deleting a location keeps its items.')}
    lines={(places ?? []).map((p) => ({ key: p.name, ...p }))} onRename={(l, v) => renamePlace(l.name, v)} onDelete={(l) => void deletePlace(l.name)} onAdd={addPlace} />
}

export function ManageCategoriesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cats = useLiveQuery(async () => (await db.categories.toArray()).sort((a, b) => a.order - b.order), [])
  const tools = useLiveQuery(() => db.tools.toArray(), [])
  return <ManageSheet open={open} onClose={onClose} title={tr('Categories')} addLabel={tr('Add category')} note={tr('Deleting a category keeps its items.')}
    lines={oneCategories(cats ?? [], tools ?? []).map((c) => ({ key: c.id, name: trv(c.name), count: tools?.filter((t) => c.ids.includes(t.categoryId)).length ?? 0 }))}
    onRename={(l, v) => renameCategory(l.key, v)} onDelete={(l) => void deleteCategory(l.key)} onAdd={addCategory} />
}
