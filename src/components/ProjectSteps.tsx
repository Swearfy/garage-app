import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { CSS } from '@dnd-kit/utilities'
import { Link } from 'react-router'
import type { Job, LogEntry, Photo, Stage, Step } from '../db'
import { useBackCloses } from '../lib/backCloses'
import { noClickAfterDrag } from '../lib/dragClick'
import { reorderPictures, savedFor } from '../lib/jobLog'
import { flatIds, fromFlat, headId, isHead, shiftStage, shiftStep, stageGroups } from '../lib/jobStages'
import { DiscardDialog, useLeaveGuard } from './Discard'
import { GrowBox } from './GrowBox'
import { Icon } from './Icon'
import { MenuButton } from './MenuButton'
import { AddButton, FormField, MarkedPhoto } from './note'
import { Pencil } from './Tap'
import { tr } from '../i18n'

/** The Steps tab of a project (PAGE-RULES 5, P1-Steps): sections that fold, steps with their own photos, and adding right where it belongs. */
export interface StepActions {
  tick: (s: Step) => void
  addPhotos: (files: File[], stepId: string) => void
  sketch: (stepId: string) => void
  addLink: (stepId: string) => void
  editEntry: (entryId: string) => void
  saveStep: (s: Step) => void
  addStep: (text: string, stageId?: string) => Promise<unknown>
  removeStep: (s: Step) => void
  /** All steps, after one was moved. */
  move: (steps: Step[]) => void
  /** All sections, after one was added, renamed, moved or deleted. */
  setStages: (stages: Stage[], said: string) => Promise<unknown>
}

export function ProjectSteps({ j, photos, show, currentId, focusId, section, act, over }: {
  j: Job; /** completed: nothing to add */ over?: boolean; photos: Photo[]; /** photos on or off for all steps */ show: boolean; currentId?: string; /** the step search sent you to */ focusId?: string; /** the section to open and go to */ section?: string; act: StepActions
}) {
  const [opened, setOpened] = useState<Record<string, boolean>>(section ? { [section]: true } : {})
  // One step's photos can differ from the button for all; that button starts everyone the same again.
  const [own, setOwn] = useState<Record<string, boolean>>({})
  useEffect(() => { setOwn({}) }, [show])
  const [editing, setEditing] = useState<string>(), [adding, setAdding] = useState<string>()
  // The new order shows at once, before the database has caught up.
  const ids = flatIds(j), from = ids.join()
  const [moved, setMoved] = useState<{ from: string; steps?: Step[]; stages?: Stage[] }>()
  const shown: Job = moved?.from === from ? { ...j, steps: moved.steps ?? j.steps, stages: moved.stages ?? j.stages } : j
  const groups = stageGroups(shown).filter((g) => g.stage || g.steps.length || !shown.stages?.length)
  const openOf = (g: (typeof groups)[number]) => !g.stage || (opened[g.key] ?? !(g.steps.length > 0 && g.done === g.steps.length)) || g.steps.some((s) => s.id === focusId)
  const visible = groups.flatMap((g) => [...(g.stage ? [headId(g.key)] : []), ...(openOf(g) ? g.steps.map((s) => s.id) : [])])
  useEffect(() => { if (section) document.getElementById(`section-${section}`)?.scrollIntoView({ block: 'start' }) }, [section])

  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { distance: 5 } }))
  // A section only changes places with sections.
  const collide: CollisionDetection = (a) => closestCenter(isHead(String(a.active.id)) ? { ...a, droppableContainers: a.droppableContainers.filter((c) => isHead(String(c.id))) } : a)
  const [dragging, setDragging] = useState(false)
  function drop({ active, over }: DragEndEvent) {
    setDragging(false); noClickAfterDrag()
    if (!over || over.id === active.id) return
    const a = String(active.id), b = String(over.id)
    if (isHead(a)) {
      const all = shown.stages ?? [], at = (x: string) => all.findIndex((s) => headId(s.id) === x)
      const stages = arrayMove(all, at(a), at(b))
      setMoved({ from, stages }); void act.setStages(stages, tr('Moved'))
      return
    }
    const next = arrayMove(visible, visible.indexOf(a), visible.indexOf(b))
    // The steps of a folded section stay right behind their heading.
    const full = next.flatMap((id) => { const g = isHead(id) && groups.find((x) => headId(x.key) === id); return g && !openOf(g) ? [id, ...g.steps.map((s) => s.id)] : [id] })
    const steps = fromFlat(shown, full)
    setMoved({ from, steps }); act.move(steps)
  }

  const step = (s: Step) => {
    const saved = savedFor(j, photos, s.id), pics = saved.flatMap((x) => (x.photo ? [x.photo] : [])), lines = saved.flatMap((x) => (!x.photo && x.entry ? [x.entry] : []))
    const on = own[s.id] ?? show
    if (editing === s.id) return <li key={s.id}><StepForm j={j} step={s} onClose={() => setEditing(undefined)} onSave={act.saveStep} /></li>
    return (
      <Row key={s.id} id={s.id} dom={`step-${s.id}`} lit={s.id === focusId}
        menu={over ? undefined : { label: tr('Move or change {x}', { x: s.text }), options: [
          { value: 'edit', label: tr('Edit'), icon: 'edit' }, { value: 'sketch', label: tr('Draw a sketch'), icon: 'toolPen' }, { value: 'link', label: tr('Add link'), icon: 'chainLink' },
          ...(shiftStep(j, s.id, -1) ? [{ value: 'up', label: tr('Move up'), icon: 'up' } as const] : []), ...(shiftStep(j, s.id, 1) ? [{ value: 'down', label: tr('Move down'), icon: 'down' } as const] : []),
          { value: 'delete', label: tr('Delete this step'), icon: 'trash', tint: 'text-error' }],
        onPick: (v) => {
          if (v === 'edit') setEditing(s.id)
          else if (v === 'sketch') act.sketch(s.id)
          else if (v === 'link') act.addLink(s.id)
          else if (v === 'delete') act.removeStep(s)
          else act.move(shiftStep(j, s.id, v === 'up' ? -1 : 1)!)
        } }}
        lead={<button type="button" role="checkbox" aria-checked={s.done} aria-label={s.text} className="shrink-0 w-11 h-12 -ms-[9px] -me-[1px] flex items-center justify-center" onClick={() => act.tick(s)}>
          <span className={`tick ${s.done ? '!border-success' : ''}`}>{s.done && <Icon name="check" size={18} />}</span>
        </button>}
        end={<>
          {pics.length > 0 && <button type="button" aria-pressed={on} aria-label={on ? tr('Hide {n} photos', { n: pics.length }) : tr('Show {n} photos', { n: pics.length })} className="shrink-0 min-h-11 flex items-center" onClick={() => setOwn({ ...own, [s.id]: !on })}>
            <span className={`min-h-9 px-2.5 rounded-lg border flex items-center gap-1.5 text-[13px] font-semibold tabular ${on ? 'border-primary bg-base-300 text-primary' : 'border-neutral text-muted'}`}><Icon name="image" size={16} />{pics.length}</span>
          </button>}
          {!over && <PhotoInput onFiles={(f) => act.addPhotos(f, s.id)} />}
        </>}
        under={(s.notes || lines.length > 0 || (on && pics.length > 0)) && <div className="ps-[43px] pb-2 flex flex-col gap-2">
          {on && pics.length > 0 && <Pictures jobId={j.id} pics={pics} />}
          {s.notes && <p className="text-[15px] leading-snug text-muted whitespace-pre-wrap break-words">{s.notes}</p>}
          {lines.map((e) => <EntryLine key={e.id} e={e} onEdit={over ? undefined : () => act.editEntry(e.id)} />)}
        </div>}>
        <span className={`block py-2 break-words leading-snug ${s.done ? 'text-muted' : ''} ${s.id === currentId ? 'font-semibold' : ''}`}>{s.text}</span>
      </Row>
    )
  }
  const add = (g: (typeof groups)[number]) => over ? null : adding === g.key
    ? <li key={`add-${g.key}`} className="py-2"><AddLine label={tr('New step')} placeholder={tr('What needs doing')} onAdd={(t) => act.addStep(t, g.stage?.id)} onClose={() => setAdding(undefined)} /></li>
    : <li key={`add-${g.key}`} className={`pb-2 [&>button]:text-start [&>button>.icon]:shrink-0 ${dragging ? 'invisible' : ''}`}><AddButton onClick={() => setAdding(g.key)}>{g.stage ? tr('Step in {section}', { section: g.stage.name }) : tr('Step')}</AddButton></li>

  return (
    <DndContext sensors={sensors} collisionDetection={collide} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragStart={() => setDragging(true)} onDragEnd={drop} onDragCancel={() => { setDragging(false); noClickAfterDrag() }}>
      <SortableContext items={visible} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col">
          {groups.flatMap((g, i) => {
            const open = openOf(g), first = i === 0
            const head = !g.stage ? [] : editing === headId(g.key) ? [
              <li key={headId(g.key)} className={`py-2 ${first ? '' : 'border-t border-neutral'}`}><AddLine label={tr('Section name')} start={g.stage.name} onClose={() => setEditing(undefined)}
                onAdd={(name) => { setEditing(undefined); return act.setStages(j.stages!.map((x) => (x.id === g.key ? { ...x, name } : x)), tr('Saved')) }} /></li>] : [
              <Row key={headId(g.key)} id={headId(g.key)} dom={`section-${g.key}`} className={first ? '' : 'border-t border-neutral'}
                menu={over ? undefined : { label: tr('Move or change {x}', { x: g.stage.name }), options: [
                  ...(shiftStage(j, g.key, -1) ? [{ value: 'up', label: tr('Move up'), icon: 'up' } as const] : []), ...(shiftStage(j, g.key, 1) ? [{ value: 'down', label: tr('Move down'), icon: 'down' } as const] : []),
                  { value: 'delete', label: g.steps.length ? tr('Remove the heading, keep its steps') : tr('Delete section'), icon: 'trash', tint: 'text-error' }],
                onPick: (v) => void (v === 'delete' ? act.setStages(j.stages!.filter((x) => x.id !== g.key), tr('Deleted')) : act.setStages(shiftStage(j, g.key, v === 'up' ? -1 : 1)!, tr('Moved'))) }}
                end={!over && <Pencil label={g.stage.name} className="!me-0" onClick={() => setEditing(headId(g.key))} />}>
                <button type="button" aria-expanded={open} className="w-full min-h-12 flex items-center gap-2 text-start" onClick={() => setOpened({ ...opened, [g.key]: !open })}>
                  <Icon name="chevron" size={20} className={`text-muted -ms-0.5 shrink-0 ${open ? 'rotate-90' : ''}`} />
                  <span className="min-w-0 py-2.5 leading-tight"><span className="font-display text-[17px] font-bold break-words">{g.stage.name}</span>
                    <span className="ms-2 text-sm text-muted whitespace-nowrap tabular">{tr('{done} of {n}', { done: g.done, n: g.steps.length })}</span></span>
                </button>
              </Row>]
            return [...head, ...(open ? [...g.steps.map(step), add(g)] : [])]
          })}
          {!over && <li className={`${groups.some((g) => g.stage || g.steps.length) ? 'border-t border-neutral pt-0.5' : ''} ${dragging ? 'invisible' : ''}`}>
            {adding === 'section' ? <div className="py-2"><AddLine label={tr('Section name')} placeholder={tr('Section name')} onClose={() => setAdding(undefined)}
              onAdd={async (name, more) => { const id = crypto.randomUUID(); await act.setStages([...(j.stages ?? []), { id, name }], tr('Saved')); setAdding(undefined); if (more) setTimeout(() => setAdding(id), 150) /* the closing box drops its own history entry first */ }} /></div>
              : <AddButton onClick={() => setAdding('section')}>{tr('Section')}</AddButton>}
          </li>}
        </ul>
      </SortableContext>
    </DndContext>
  )
}

interface RowMenu { label: string; options: Parameters<typeof MenuButton<string>>[0]['options']; onPick: (v: string) => void }
/** One line with six dots at the end: drag them to move it, tap them for the menu. */
function Row({ id, dom, lead, children, end, under, menu, className = '', lit }: { id: string; dom: string; lead?: ReactNode; children: ReactNode; end?: ReactNode; under?: ReactNode; /** left out: nothing to move or change */ menu?: RowMenu; className?: string; lit?: boolean }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <li ref={setNodeRef} id={dom} style={{ transform: CSS.Translate.toString(transform), transition }} className={`scroll-mt-4 ${className} ${isDragging ? 'relative z-10 bg-base-200 rounded-[10px]' : lit ? 'bg-base-200 rounded-[10px] -mx-2 px-2' : ''}`}>
      <div className="flex items-center gap-2 max-[359px]:gap-1 min-h-[50px]">
        {lead}
        <div className="flex-1 min-w-0">{children}</div>
        {end}
        {menu && <span {...listeners} className="touch-none shrink-0 -me-3 flex">
          <MenuButton label={menu.label} options={menu.options} onPick={menu.onPick} className="w-11 h-11 flex items-center justify-center text-muted cursor-grab"><Icon name="grip" size={20} /></MenuButton>
        </span>}
      </div>
      {under}
    </li>
  )
}

/** Its words, notes and section, right where it stands. */
function StepForm({ j, step, onSave, onClose }: { j: Job; step: Step; onSave: (s: Step) => void; onClose: () => void }) {
  const [text, setText] = useState(step.text), [notes, setNotes] = useState(step.notes ?? ''), [stage, setStage] = useState(step.stageId ?? ''), [asking, setAsking] = useState<'back' | 'cancel' | null>(null)
  const guard = useLeaveGuard(), changed = text !== step.text || notes !== (step.notes ?? '') || stage !== (step.stageId ?? '')
  const stop = () => { guard.release(); setAsking(null); onClose() }
  const leave = (by: 'back' | 'cancel') => { if (changed) setAsking(by); else stop() }
  useBackCloses(asking !== 'back', () => leave('back'))
  function save(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    guard.release()
    if (changed) onSave({ ...step, text: text.trim(), notes: notes.trim() || undefined, stageId: stage || undefined })
    onClose()
  }
  return (
    <form onSubmit={save} onChange={guard.touch} className="fact-card !pt-3 !pb-1 my-2 flex flex-col gap-3">
      <FormField label={tr('Step')}><GrowBox autoFocus className="box-in" value={text} onChange={(e) => setText(e.target.value)} /></FormField>
      <FormField label={tr('Notes')}><textarea className="box-in !font-normal [field-sizing:content]" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></FormField>
      {!!j.stages?.length && <FormField label={tr('Section')}><select className="box-in" value={stage} onChange={(e) => setStage(e.target.value)}>
        <option value="">{tr('No heading')}</option>{j.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select></FormField>}
      <CancelSave onCancel={() => leave('cancel')} disabled={!text.trim()} />
      <DiscardDialog open={!!asking} onKeep={() => setAsking(null)} onDiscard={stop} />
    </form>
  )
}
export const CancelSave = ({ onCancel, disabled, children }: { onCancel: () => void; disabled?: boolean; /** at the start of the line */ children?: ReactNode }) => {
  // A form that opens low on the page moves up until these two are above the bottom bar, but never so far that its first box is gone.
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const form = row.current?.closest('form')?.getBoundingClientRect(), bar = document.querySelector('.gdock')?.getBoundingClientRect()
    if (form) scrollBy(0, Math.max(0, Math.min(form.bottom + 12 - (bar?.top ?? innerHeight), form.top - 12)))
  }, [])
  return <div ref={row} className="flex flex-wrap items-center gap-x-3">
    {children}
    <span className="ms-auto flex gap-5">
      <button type="button" className="link-btn min-w-11 justify-center !text-muted" onClick={onCancel}>{tr('Cancel')}</button>
      <button type="submit" disabled={disabled} className="link-btn min-w-11 justify-center disabled:opacity-45">{tr('Save')}</button>
    </span>
  </div>
}

/** One box that adds what is typed and waits for the next one. With `start` it renames instead. */
function AddLine({ label, placeholder, start, onAdd, onClose }: { label: string; placeholder?: string; start?: string; onAdd: (text: string, /** false after Done: nothing more to type */ more: boolean) => Promise<unknown>; onClose: () => void }) {
  const [text, setText] = useState(start ?? ''), box = useRef<HTMLTextAreaElement>(null), form = useRef<HTMLFormElement>(null), [asking, setAsking] = useState(false)
  const guard = useLeaveGuard(), typed = !!text.trim() && text !== (start ?? '')
  const stop = () => { guard.release(); setAsking(false); onClose() }
  useBackCloses(!asking, () => { if (typed) setAsking(true); else stop() })
  // Clear of the bottom bar and of a message above it.
  useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }) }, [])
  async function add(e?: FormEvent) {
    e?.preventDefault()
    const t = text.trim()
    if (!t) return
    guard.release()
    if (start == null) setText('')
    await onAdd(t, !!e)
    if (!e) return
    // On a phone the keyboard covers half the page: keep the box in sight for the next one.
    box.current?.focus(); form.current?.scrollIntoView({ block: 'nearest' })
  }
  return (
    <form ref={form} onSubmit={(e) => void add(e)} className="scroll-mb-48">
      <GrowBox box={box} autoFocus aria-label={label} placeholder={placeholder} enterKeyHint={start == null ? 'next' : 'done'} className="box-in !font-normal" value={text} onChange={(e) => { setText(e.target.value); if (e.target.value.trim() && e.target.value !== start) guard.touch(); else guard.release() }} />
      <div className="flex justify-end gap-6">
        <button type="button" className="link-btn min-w-11 justify-center !text-muted" onClick={() => {
          // Done keeps what is still in the box. Only Back asks.
          if (start == null) { if (typed) void add(); onClose() } else if (typed) setAsking(true); else stop()
        }}>{start == null ? tr('Done') : tr('Cancel')}</button>
        <button type="submit" disabled={!text.trim()} className="link-btn min-w-11 justify-center disabled:opacity-45">{start == null ? tr('Add') : tr('Save')}</button>
      </div>
      <DiscardDialog open={asking} onKeep={() => setAsking(false)} onDiscard={stop} />
    </form>
  )
}

/** The camera at the end of a step. Takes a new photo or one from the phone. */
export function PhotoInput({ onFiles, className = '' }: { onFiles: (f: File[]) => void; className?: string }) {
  return (
    <label className={`shrink-0 w-11 h-11 flex items-center justify-center text-muted cursor-pointer rounded-lg focus-within:outline focus-within:outline-2 focus-within:outline-primary ${className}`}>
      <Icon name="camera" size={20} />
      <input type="file" accept="image/*" multiple className="sr-only" aria-label={tr('Add a picture to this step')}
        onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) onFiles(f) }} />
    </label>
  )
}

export const linkName = (e: LogEntry) => e.text || (e.url ?? '').replace(/^https?:\/\/(www\.)?/, '')
/** A link opens, a note is only read; the pencil changes either. */
export function EntryLine({ e, sub, onEdit, line }: { e: LogEntry; sub?: string; onEdit?: () => void; line?: boolean }) {
  const words = <span className="flex-1 min-w-0"><span className={`block break-words leading-snug ${e.url ? (sub != null ? '' : 'text-primary') : 'whitespace-pre-wrap text-muted'}`}>{linkName(e)}</span>{sub && <span className="block text-sm text-muted leading-snug">{sub}</span>}</span>
  const icon = <Icon name={e.url ? 'chainLink' : 'noteCard'} size={19} className={`shrink-0 ${e.url ? 'text-primary' : 'text-muted'}`} />
  return (
    <div className={`flex items-center gap-2 ${line ? 'note-line min-h-14' : 'min-h-11'}`}>
      {e.url ? <a href={e.url} target="_blank" rel="noreferrer" className={`flex-1 min-w-0 min-h-11 flex items-center gap-3 ${line ? 'py-2' : 'text-[15px]'}`}>{icon}{words}</a> : <span className={`flex-1 min-w-0 flex items-center gap-3 py-2 ${line ? '' : 'text-[15px]'}`}>{icon}{words}</span>}
      {onEdit && <Pencil label={linkName(e)} className={line ? '' : '!-me-3'} onClick={onEdit} />}
    </div>
  )
}

/** Small and square, in order. Drag to reorder: with a mouse straight away, by touch after holding for a moment. */
function Pictures({ jobId, pics }: { jobId: string; pics: Photo[] }) {
  const [moved, setMoved] = useState<{ from: Photo[]; ids: string[] } | null>(null)
  const order = moved?.from.map((p) => p.id).join() === pics.map((p) => p.id).join() ? moved.ids : pics.map((p) => p.id)
  const byId = new Map(pics.map((p) => [p.id, p]))
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    // Enter opens; Space picks it up to move with the arrow keys.
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } }))
  function drop({ active, over }: DragEndEvent) {
    noClickAfterDrag()
    if (!over || over.id === active.id) return
    const ids = arrayMove(order, order.indexOf(String(active.id)), order.indexOf(String(over.id)))
    setMoved({ from: pics, ids })
    void reorderPictures(jobId, ids)
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop} onDragCancel={noClickAfterDrag}>
      <SortableContext items={order} strategy={rectSortingStrategy}>
        <ul className="flex flex-wrap gap-2 pt-1">{order.map((id) => <Picture key={id} jobId={jobId} p={byId.get(id)!} />)}</ul>
      </SortableContext>
    </DndContext>
  )
}
/** Its own words, else those of its step. */
export const photoName = (p: Photo, step?: string) => p.name || p.caption || (p.sketch ? tr('Sketch') : step ?? tr('Picture'))
function Picture({ jobId, p }: { jobId: string; p: Photo }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: p.id })
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={isDragging ? 'relative z-10 opacity-80' : ''}>
      <Link to={photoPath(jobId, p.id, 'steps')} {...attributes} {...listeners} role="link" draggable={false} aria-label={photoName(p)} className="block select-none [-webkit-touch-callout:none]">
        <MarkedPhoto p={p} className="w-[92px] h-[92px] pointer-events-none" />
      </Link>
    </li>
  )
}
/** The drawing page, and back to the tab you came from. */
export const photoPath = (jobId: string, photoId: string, tab: string) => `/jobs/${jobId}/photos/${photoId}?from=${encodeURIComponent(`/jobs/${jobId}?tab=${tab}`)}`
