import { type KeyboardEvent, type ReactNode } from 'react'
import { DndContext, MouseSensor, TouchSensor, closestCenter, pointerWithin, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragOverEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { noClickAfterDrag } from '../lib/dragClick'
import type { DraftRow } from '../lib/cardFigures'
import { GrowBox } from './GrowBox'
import { Icon } from './Icon'
import { MenuButton } from './MenuButton'
import { tr } from '../i18n'

export interface DraftSection { id: string; name: string; rows: DraftRow[] }
const sec = (id: string) => `section:${id}`

/**
 * Specifications while editing (X2): the same cards with boxes in them. The six dots drag a line, also into another section, or a whole
 * section; a tap on them, or the arrow keys, moves it without dragging. Nothing is saved until Save.
 */
export function SpecEditor({ sections, onChange, label, closed, onFold, onRename, onDetails }: {
  sections: DraftSection[]; onChange: (s: DraftSection[]) => void; label: (name: string) => string
  closed: (name: string) => boolean; onFold: (name: string) => void; onRename: (s: DraftSection) => void; onDetails: (d: DraftRow) => void
}) {
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }))
  const homeOf = (id: string) => sections.findIndex((s) => sec(s.id) === id || s.rows.some((r) => r.key === id))
  // A section only lands between sections; a line lands on lines, or on a section that is empty or folded.
  const collide: CollisionDetection = (args) => {
    const whole = String(args.active.id).startsWith('section:')
    const at = args.droppableContainers.filter((c) => String(c.id).startsWith('section:') === whole)
    if (whole) return closestCenter({ ...args, droppableContainers: at })
    const card = pointerWithin({ ...args, droppableContainers: args.droppableContainers.filter((c) => String(c.id).startsWith('section:')) })[0]
    const s = card && sections.find((x) => sec(x.id) === card.id)
    // Between two cards: whatever is nearest, or the line would jump back home for a moment.
    if (!s) return closestCenter({ ...args, droppableContainers: at })
    const mine = at.filter((c) => s.rows.some((r) => r.key === c.id))
    return mine.length && !closed(s.name) ? closestCenter({ ...args, droppableContainers: mine }) : [card]
  }
  function over({ active, over: o }: DragOverEvent) {
    const id = String(active.id)
    if (!o || id.startsWith('section:')) return
    const from = homeOf(id), to = homeOf(String(o.id))
    if (from < 0 || to < 0 || from === to) return
    const row = sections[from].rows.find((r) => r.key === id)!, at = sections[to].rows.findIndex((r) => r.key === o.id)
    onChange(sections.map((s, i) => (i === from ? { ...s, rows: s.rows.filter((r) => r.key !== id) } : i === to ? { ...s, rows: at < 0 ? [...s.rows, row] : [...s.rows.slice(0, at), row, ...s.rows.slice(at)] } : s)))
  }
  function end({ active, over: o }: DragEndEvent) {
    noClickAfterDrag()
    if (!o || o.id === active.id) return
    const id = String(active.id), from = homeOf(id), to = homeOf(String(o.id))
    if (id.startsWith('section:')) { onChange(arrayMove(sections, from, to)); return }
    if (from !== to) return
    const rows = sections[from].rows, b = rows.findIndex((r) => r.key === o.id)
    if (b >= 0) onChange(sections.map((s, i) => (i === from ? { ...s, rows: arrayMove(rows, rows.findIndex((r) => r.key === id), b) } : s)))
  }
  const moveSection = (i: number, by: -1 | 1) => { if (i + by >= 0 && i + by < sections.length) onChange(arrayMove(sections, i, i + by)) }
  /** One place; past the end of its section it goes on into the next one. */
  function moveRow(i: number, key: string, by: -1 | 1) {
    const rows = sections[i].rows, at = rows.findIndex((r) => r.key === key), to = at + by
    if (to >= 0 && to < rows.length) { onChange(sections.map((s, n) => (n === i ? { ...s, rows: arrayMove(rows, at, to) } : s))); return }
    const next = i + by
    if (next < 0 || next >= sections.length) return
    onChange(sections.map((s, n) => (n === i ? { ...s, rows: rows.filter((r) => r.key !== key) } : n === next ? { ...s, rows: by > 0 ? [rows[at], ...s.rows] : [...s.rows, rows[at]] } : s)))
  }
  const patch = (key: string, value: string) => onChange(sections.map((s) => ({ ...s, rows: s.rows.map((r) => (r.key === key ? { ...r, fields: { ...r.fields, value, confirmed: true } } : r)) })))
  return (
    <DndContext sensors={sensors} collisionDetection={collide} onDragOver={over} onDragEnd={end} onDragCancel={noClickAfterDrag}>
      <SortableContext items={sections.map((s) => sec(s.id))} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-2">{sections.map((s, i) => (
          <SectionCard key={s.id} s={s} name={label(s.name)} closed={closed(s.name)} onFold={() => onFold(s.name)} onRename={() => onRename(s)} onMove={(by) => moveSection(i, by)}>
            <SortableContext items={s.rows.map((r) => r.key)} strategy={rectSortingStrategy}>
              <ul className="spec-grid edit !gap-y-0 -mt-3 pb-3.5">{s.rows.map((r) => <Line key={r.key} d={r} onValue={(x) => patch(r.key, x)} onDetails={() => onDetails(r)} onMove={(by) => moveRow(i, r.key, by)}
                onDelete={() => onChange(sections.map((x) => ({ ...x, rows: x.rows.filter((y) => y.key !== r.key) })))} />)}</ul>
              {!s.rows.length && <p className="text-sm text-muted pb-3.5">{tr('Empty. It goes away with Save.')}</p>}
            </SortableContext>
          </SectionCard>
        ))}</div>
      </SortableContext>
    </DndContext>
  )
}

/** The six dots: hold to drag, tap for the same without dragging. */
function Dots({ label, listeners, onMove, more }: { label: string; listeners?: object; onMove: (by: -1 | 1) => void; more?: { label: string; onClick: () => void; onDelete: () => void } }) {
  const keys = (e: KeyboardEvent) => { const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (by && !(e.target as HTMLElement).closest('[data-menu]')) { e.preventDefault(); onMove(by) } }
  return (
    <span {...listeners} onKeyDown={keys} className="shrink-0 flex select-none [-webkit-touch-callout:none]">
      <MenuButton<'up' | 'down' | 'more' | 'delete'> label={label} className="w-11 h-11 flex items-center justify-center text-muted cursor-grab" onPick={(x) => { if (x === 'more') more?.onClick(); else if (x === 'delete') more?.onDelete(); else onMove(x === 'up' ? -1 : 1) }}
        options={[{ value: 'up', label: tr('Move up'), icon: 'up' }, { value: 'down', label: tr('Move down'), icon: 'down' }, ...(more ? [{ value: 'more' as const, label: more.label, icon: 'edit' as const }, { value: 'delete' as const, label: tr('Delete'), icon: 'trash' as const, tint: 'text-error' }] : [])]}><Icon name="grip" size={18} /></MenuButton>
    </span>
  )
}

function SectionCard({ s, name, closed, onFold, onRename, onMove, children }: { s: DraftSection; name: string; closed: boolean; onFold: () => void; onRename: () => void; onMove: (by: -1 | 1) => void; children: ReactNode }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sec(s.id) })
  return (
    <section ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={`rounded-xl bg-base-200 px-3.5 ${isDragging ? 'relative z-10 outline-2 outline-primary' : ''}`}>
      <div className="flex items-center min-h-13 -me-2.5">
        <button type="button" aria-expanded={!closed} className="flex-1 min-w-0 min-h-13 flex items-center gap-1.5 -ms-1 text-start" onClick={onFold}><Icon name="expand" size={20} className={`text-muted ${closed ? '-rotate-90' : ''}`} /><span className="spec-h">{name}</span><span className="text-sm text-muted tabular">{s.rows.length}</span></button>
        <button type="button" className="w-11 h-11 shrink-0 flex items-center justify-center text-muted" aria-label={tr('Rename group {x}', { x: name })} onClick={onRename}><Icon name="edit" size={18} /></button>
        <Dots label={tr('Move {x}', { x: name })} listeners={listeners} onMove={onMove} />
      </div>
      {!closed && children}
    </section>
  )
}

function Line({ d, onValue, onDetails, onMove, onDelete }: { d: DraftRow; onValue: (v: string) => void; onDetails: () => void; onMove: (by: -1 | 1) => void; onDelete: () => void }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: d.key })
  const { item, value } = d.fields
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={`min-w-0 ${isDragging ? 'relative z-10 rounded-xl bg-base-300 outline-2 outline-primary' : ''}`}>
      {/* The name stands close to its own box; the dots keep their 44 px by reaching up. */}
      <div className="flex items-end -ms-3 mb-1 [&_button]:!items-end">
        <Dots label={tr('Move {x}', { x: item })} listeners={listeners} onMove={onMove} more={{ label: tr('Name and source'), onClick: onDetails, onDelete }} />
        <span className="flex-1 min-w-0 text-sm leading-tight text-muted break-words -ms-1.5 pt-1">{item}</span>
      </div>
      <GrowBox className="box-in" aria-label={item} placeholder={tr('Look up later')} value={value} onChange={(e) => onValue(e.target.value)} />
    </li>
  )
}
