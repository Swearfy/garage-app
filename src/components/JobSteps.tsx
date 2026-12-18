import { useState, type FormEvent } from 'react'
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { db, newId, type Job, type Step } from '../db'
import { currentGroupKey, moveItem, stageGroups } from '../lib/jobStages'
import { InlineText, MoreMenu, Sheet, saveWithUndo } from './inplace'
import { Icon } from './Icon'
import { tr } from '../i18n'

/**
 * Steps tab of a job. Anya's edit-in-place spec (18 Dec 18:20):
 * - Stage strip with a "+" cell at its END (new stages go after the last one).
 * - The chosen stage's steps, then "+ Add a step to {stage}" as the last row: a 1-field sheet, Enter adds and stays open.
 * - Rename by tapping the text, reorder steps with ⋮⋮, clear a step's text to delete it (Undo).
 * - Stage rename, move and delete live in the stage heading (tap the name, or ⋯).
 */
export function JobSteps({ j, update, startAdding }: { j: Job; update: (patch: Partial<Job>) => Promise<void>; startAdding?: boolean }) {
  const stages = j.stages ?? []
  const groups = stageGroups(j)
  const current = currentGroupKey(j)
  const [picked, setPicked] = useState<string | null>(null)
  const sel = groups.find((g) => g.key === picked) ?? groups.find((g) => g.key === current) ?? groups[0]
  const [stepSheet, setStepSheet] = useState(!!startAdding) // "+ Add steps" on a small job opens the add sheet straight away
  const [stageSheet, setStageSheet] = useState(false)
  const [text, setText] = useState('')
  const [newStage, setNewStage] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))

  // Ticking a step on a job that hasn't started moves it to In progress (QA U5b).
  const toggle = (sid: string) => {
    const ticking = !j.steps.find((x) => x.id === sid)?.done
    const start = ticking && (j.status === 'Idea' || j.status === 'Planned' || j.status === 'Waiting for tools or parts')
    return update({ steps: j.steps.map((x) => (x.id === sid ? { ...x, done: !x.done } : x)), ...(start ? { status: 'In progress' as const } : {}) })
  }
  const setStages = (next: typeof stages) => update({ stages: next })

  async function addStep(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    await update({ steps: [...j.steps, { id: newId(), text: text.trim(), done: false, stageId: sel?.stage?.id }] })
    setText('') // the sheet stays open for the next one
  }
  async function addStage(e: FormEvent) {
    e.preventDefault()
    if (!newStage.trim()) return
    const st = { id: newId(), name: newStage.trim() }
    await setStages([...stages, st])
    setNewStage(''); setStageSheet(false); setPicked(st.id)
  }
  const renameStep = (s: Step, v: string) => v
    ? update({ steps: j.steps.map((x) => (x.id === s.id ? { ...x, text: v } : x)) })
    : saveWithUndo(db.jobs, j.id, { steps: j.steps.filter((x) => x.id !== s.id) }, tr('Step removed'))
  const removeStage = (id: string) => {
    setPicked(null)
    // Its steps stay, under "Other steps".
    return saveWithUndo(db.jobs, j.id, { stages: stages.filter((s) => s.id !== id), steps: j.steps.map((s) => (s.stageId === id ? { ...s, stageId: undefined } : s)) }, tr('Stage removed'))
  }

  const shown = sel ? [...sel.steps.filter((s) => !s.done), ...sel.steps.filter((s) => s.done)] : []
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return
    const ids = shown.map((s) => s.id)
    const order = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)))
    // Put the moved group back into the same slots it held in the whole list.
    const slots = j.steps.map((s, i) => (ids.includes(s.id) ? i : -1)).filter((i) => i >= 0)
    const next = [...j.steps]
    slots.forEach((slot, k) => { next[slot] = j.steps.find((s) => s.id === order[k])! })
    void update({ steps: next })
  }

  const showStrip = stages.length > 0
  const selIdx = groups.findIndex((g) => g.key === sel?.key)
  const curIdx = groups.findIndex((g) => g.key === current)
  const stageNo = stages.findIndex((s) => s.id === sel?.stage?.id)

  return (
    <div className="px-4">
      {showStrip ? (
        <div role="tablist" aria-label={tr('Stages')} className="grid gap-2 mb-3" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr)) 48px` }}>
          {groups.map((g, i) => {
            const done = g.steps.length > 0 && g.done === g.steps.length
            const state = done ? 'done' : i === curIdx ? 'current' : 'later'
            const bar = state === 'done' ? '#8FD3A8' : state === 'current' ? 'var(--color-primary)' : 'var(--color-neutral)'
            const name = g.stage?.name ?? tr('Other steps')
            return (
              <button key={g.key} role="tab" aria-selected={g.key === sel?.key} onClick={() => setPicked(g.key)}
                className={`min-h-14 rounded-xl bg-base-200 px-2 pt-2 pb-1 text-left overflow-hidden ${g.key === sel?.key ? 'outline outline-2 outline-base-content' : ''}`}
                style={{ borderTop: `4px solid ${bar}` }}
                aria-label={tr('Stage {n}: {name}, {state}', { n: i + 1, name, state: done ? tr('done') : tr('{done} of {n} steps', { done: g.done, n: g.steps.length }) })}>
                <span className="block text-sm font-bold truncate">{done ? '✓ ' : ''}{g.stage?.name ?? tr('Other')}</span>
                <span className="block text-xs text-muted tabular">{g.done}/{g.steps.length}</span>
              </button>
            )
          })}
          <button type="button" className="min-h-14 rounded-xl border-2 border-dashed border-neutral flex items-center justify-center" aria-label={tr('Add a stage')} onClick={() => setStageSheet(true)}><Icon name="add" /></button>
        </div>
      ) : (
        <button type="button" className="btn btn-text px-0 min-h-11 mb-2" onClick={() => setStageSheet(true)}><Icon name="add" />{tr('Big job? Add stages')}</button>
      )}

      {sel && (
        <section aria-label={sel.stage?.name ?? tr('Steps')} className="card bg-base-200 px-4 py-1 mb-3">
          {showStrip && (
            <h3 className="flex items-center gap-2 pt-3 font-bold">
              <span className="flex-1 min-w-0">
                <span className="block text-sm text-muted font-normal tabular">
                  {sel.stage ? tr('Stage {n} of {total}', { n: selIdx + 1, total: groups.length }) + ' · ' : ''}{tr('{done} of {n} done', { done: sel.done, n: sel.steps.length })}
                </span>
                {sel.stage
                  ? <InlineText quiet label={tr('Stage name')} value={sel.stage.name} onSave={(v) => { if (v) return setStages(stages.map((s) => (s.id === sel.stage!.id ? { ...s, name: v } : s))) }} />
                  : tr('Other steps')}
              </span>
              {sel.stage && (
                <MoreMenu title={sel.stage.name} actions={[
                  ...(stageNo > 0 ? [{ label: tr('Move stage earlier'), onClick: () => void setStages(moveItem(stages, stageNo, stageNo - 1)) }] : []),
                  ...(stageNo < stages.length - 1 ? [{ label: tr('Move stage later'), onClick: () => void setStages(moveItem(stages, stageNo, stageNo + 1)) }] : []),
                  { label: tr('Delete this stage (its steps stay)'), onClick: () => void removeStage(sel.stage!.id), danger: true },
                ]} />
              )}
            </h3>
          )}
          <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
            <SortableContext items={shown.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <ul>
                {shown.length === 0 && <li className="text-muted py-3">{j.steps.length === 0 && !stages.length ? tr('No steps yet. Break the job into small steps you can tick off.') : tr('No steps in this stage yet.')}</li>}
                {shown.map((s) => (
                  <StepRow key={s.id} s={s} onToggle={() => void toggle(s.id)} onRename={(v) => renameStep(s, v)}
                    moveTo={stages.filter((st) => st.id !== s.stageId).map((st) => ({ label: tr('Move to {x}', { x: st.name }), onClick: () => void update({ steps: j.steps.map((x) => (x.id === s.id ? { ...x, stageId: st.id } : x)) }) }))} />
                ))}
                <li>
                  <button type="button" className="w-full flex items-center gap-3 min-h-14 font-bold text-primary text-left" onClick={() => setStepSheet(true)}>
                    <Icon name="add" />{sel.stage ? tr('Add a step to {x}', { x: sel.stage.name }) : tr('Add a step')}
                  </button>
                </li>
              </ul>
            </SortableContext>
          </DndContext>
        </section>
      )}

      <Sheet open={stepSheet} title={sel?.stage ? tr('Add a step to {x}', { x: sel.stage.name }) : tr('Add a step')} onClose={() => { setStepSheet(false); setText('') }}>
        <form onSubmit={addStep} className="mb-2">
          <label className="block mb-3"><span className="block text-sm font-bold mb-1">{tr('Step')}</span>
            <input autoFocus className="input w-full" placeholder={tr('e.g. Drain the oil')} value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="next" /></label>
          <p className="text-sm text-muted mb-3">{tr('Press Enter to add it and type the next one.')}</p>
          <button className="btn btn-primary w-full min-h-12">{tr('Add a step')}</button>
        </form>
      </Sheet>
      <Sheet open={stageSheet} title={tr('Add a stage')} onClose={() => { setStageSheet(false); setNewStage('') }}>
        <form onSubmit={addStage} className="mb-2">
          <label className="block mb-3"><span className="block text-sm font-bold mb-1">{tr('Stage name')}</span>
            <input autoFocus className="input w-full" placeholder={tr('e.g. Strip out')} value={newStage} onChange={(e) => setNewStage(e.target.value)} /></label>
          <p className="text-sm text-muted mb-3">{stages.length ? tr('It goes after {x}.', { x: stages[stages.length - 1].name }) : tr('Steps you already have stay under "Other steps" until you move them.')}</p>
          <button className="btn btn-primary w-full min-h-12">{tr('Add a stage')}</button>
        </form>
      </Sheet>
    </div>
  )
}

function StepRow({ s, onToggle, onRename, moveTo }: { s: Step; onToggle: () => void; onRename: (v: string) => unknown; moveTo: { label: string; onClick: () => void }[] }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: s.id })
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 min-h-14 border-b border-neutral ${isDragging ? 'outline outline-2 outline-base-content rounded-lg bg-base-300' : ''}`}>
      <button type="button" className="w-8 min-h-11 flex items-center justify-center text-muted cursor-grab touch-none" aria-label={tr('Drag to reorder {x}', { x: s.text })} {...attributes} {...listeners}>⋮⋮</button>
      <input type="checkbox" className="checkbox checkbox-primary" checked={s.done} onChange={onToggle} aria-label={s.text} />
      <span className={`flex-1 min-w-0 py-2 ${s.done ? 'line-through text-muted' : ''}`}>
        <InlineText quiet label={tr('Step')} value={s.text} onSave={(v) => { void onRename(v) }} />
      </span>
      {moveTo.length > 0 && <MoreMenu title={s.text} actions={moveTo} />}
    </li>
  )
}
