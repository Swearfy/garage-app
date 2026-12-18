import { useState, type FormEvent } from 'react'
import { newId, type Job, type Step } from '../db'
import { currentGroupKey, moveItem, stageGroups } from '../lib/jobStages'
import { Icon } from './Icon'
import { tr } from '../i18n'

/**
 * Steps tab of a job (Fran; DESIGN-SYSTEM v3 item 4).
 * Stage strip (done = green bar + ✓, current = brass, later = grey; tap to switch), then only that stage's steps.
 * A small job has one stage and the strip is hidden. "Edit stages" adds, renames, reorders, removes and moves steps.
 */
export function JobSteps({ j, update }: { j: Job; update: (patch: Partial<Job>) => Promise<void> }) {
  const stages = j.stages ?? []
  const groups = stageGroups(j)
  const current = currentGroupKey(j)
  const [picked, setPicked] = useState<string | null>(null)
  const sel = groups.find((g) => g.key === picked) ?? groups.find((g) => g.key === current) ?? groups[0]
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [newStage, setNewStage] = useState('')
  const [stageOpen, setStageOpen] = useState(false)

  // Ticking a step on a job that hasn't started moves it to In progress (QA U5b).
  const toggle = (sid: string) => {
    const ticking = !j.steps.find((x) => x.id === sid)?.done
    const start = ticking && (j.status === 'Idea' || j.status === 'Planned' || j.status === 'Waiting for tools or parts')
    return update({ steps: j.steps.map((x) => (x.id === sid ? { ...x, done: !x.done } : x)), ...(start ? { status: 'In progress' as const } : {}) })
  }
  const setStages = (next: typeof stages) => update({ stages: next })

  async function addStep(e: FormEvent) {
    e.preventDefault()
    await update({ steps: [...j.steps, { id: newId(), text: text.trim(), done: false, stageId: sel?.stage?.id }] })
    setText('')
  }
  async function addStage(e: FormEvent) {
    e.preventDefault()
    const st = { id: newId(), name: newStage.trim() }
    await setStages([...stages, st])
    setNewStage('')
    setPicked(st.id)
  }
  async function removeStage(id: string) {
    // Its steps stay, under "Other steps".
    await update({ stages: stages.filter((s) => s.id !== id), steps: j.steps.map((s) => (s.stageId === id ? { ...s, stageId: undefined } : s)) })
    setPicked(null)
  }

  const stepRow = (s: Step) => (
    <li key={s.id} className="flex items-center gap-3 min-h-14 border-b border-neutral last:border-b-0">
      <input type="checkbox" id={`s-${s.id}`} className="checkbox checkbox-primary" checked={s.done} onChange={() => toggle(s.id)} />
      <label htmlFor={`s-${s.id}`} className={`flex-1 py-2 ${s.done ? 'line-through text-muted' : ''}`}>{s.text}</label>
      {editing && stages.length > 0 && (
        <select className="select select-sm w-32" aria-label={`Stage for ${s.text}`} value={s.stageId ?? ''}
          onChange={(e) => update({ steps: j.steps.map((x) => (x.id === s.id ? { ...x, stageId: e.target.value || undefined } : x)) })}>
          <option value="">{tr('No stage')}</option>
          {stages.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
        </select>
      )}
      {editing && <button className="btn btn-ghost btn-sm" aria-label={`Remove step ${s.text}`} onClick={() => update({ steps: j.steps.filter((x) => x.id !== s.id) })}>{tr('Remove')}</button>}
    </li>
  )

  const showStrip = groups.length > 1
  const selIdx = groups.findIndex((g) => g.key === sel?.key)
  const curIdx = groups.findIndex((g) => g.key === current)

  return (
    <div className="px-4">
      {showStrip && (
        <div role="tablist" aria-label={tr('Stages')} className="grid gap-2 mb-3" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }}>
          {groups.map((g, i) => {
            const done = g.steps.length > 0 && g.done === g.steps.length
            const state = done ? 'done' : i === curIdx ? 'current' : 'later'
            const bar = state === 'done' ? '#8FD3A8' : state === 'current' ? 'var(--color-primary)' : 'var(--color-neutral)'
            return (
              <button key={g.key} role="tab" aria-selected={g.key === sel?.key} onClick={() => setPicked(g.key)}
                className={`min-h-14 rounded-xl bg-base-200 px-2 pt-2 pb-1 text-left overflow-hidden ${g.key === sel?.key ? 'outline outline-2 outline-base-content' : ''}`}
                style={{ borderTop: `4px solid ${bar}` }}
                aria-label={`Stage ${i + 1}: ${g.stage?.name ?? 'Other steps'}, ${done ? 'done' : `${g.done} of ${g.steps.length} steps`}`}>
                <span className="block text-sm font-bold truncate">{done ? '✓ ' : ''}{g.stage?.name ?? tr("Other")}</span>
                <span className="block text-xs text-muted tabular">{g.done}/{g.steps.length}</span>
              </button>
            )
          })}
        </div>
      )}

      {sel && (
        <section aria-label={sel.stage?.name ?? tr("Steps")} className="card bg-base-200 px-4 py-1 mb-3">
          {(showStrip || sel.stage) && <h3 className="font-bold pt-3">{tr('Stage')}{' '}{selIdx + 1} of {groups.length}: {sel.stage?.name ?? tr("Other steps")} <span className="text-muted font-normal tabular">· {sel.done} of {sel.steps.length} done</span></h3>}
          {sel.steps.length === 0
            ? <p className="text-muted py-3">{j.steps.length === 0 && !stages.length ? tr("No steps yet. Break the job into small steps you can tick off.") : tr("No steps in this stage yet.")}</p>
            : <ul>{[...sel.steps.filter((s) => !s.done), ...sel.steps.filter((s) => s.done)].map(stepRow)}</ul>}
        </section>
      )}

      <form onSubmit={addStep} className="flex gap-2 mb-3 items-end">
        <label className="flex-1"><span className="block text-sm font-bold mb-1">{sel?.stage ? `New step in ${sel.stage.name}` : tr("New step")}</span>
          <input className="input w-full" placeholder={tr('e.g. Drain the oil')} required value={text} onChange={(e) => setText(e.target.value)} /></label>
        <button className="btn btn-tonal">{tr('Add a step')}</button>
      </form>

      {editing && stages.length > 0 && (
        <section aria-label={tr('Stages')} className="card bg-base-200 px-4 py-2 mb-3">
          <h3 className="section-label mb-1">{tr('Stages, in order')}</h3>
          <ul>
            {stages.map((st, i) => (
              <li key={st.id} className="py-2 border-b border-neutral last:border-b-0">
                <label className="flex items-center gap-2 mb-1">
                  <span className="tabular text-muted w-5">{i + 1}.</span>
                  <input className="input w-full" aria-label={`Name of stage ${i + 1}`} defaultValue={st.name}
                    onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== st.name) void setStages(stages.map((s) => (s.id === st.id ? { ...s, name } : s))) }} />
                </label>
                <div className="flex gap-1 pl-7">
                <button className="btn btn-ghost btn-sm" disabled={i === 0} aria-label={`Move ${st.name} up`} onClick={() => setStages(moveItem(stages, i, i - 1))}>{tr('Up')}</button>
                <button className="btn btn-ghost btn-sm" disabled={i === stages.length - 1} aria-label={`Move ${st.name} down`} onClick={() => setStages(moveItem(stages, i, i + 1))}>{tr('Down')}</button>
                <button className="btn btn-ghost btn-sm" aria-label={`Remove stage ${st.name}`} onClick={() => removeStage(st.id)}>{tr('Remove')}</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* QA AN5: one add field by default. The stage field shows once there are stages, or after "Big job? Add stages". */}
      {!stages.length && !stageOpen ? (
        <button type="button" className="btn btn-text px-0 min-h-12 mb-3" onClick={() => setStageOpen(true)}>{tr('Big job? Add stages')}</button>
      ) : (
        <form onSubmit={addStage} className="flex gap-2 mb-3 items-end">
          <label className="flex-1"><span className="block text-sm font-bold mb-1">{stages.length ? tr("New stage") : tr("Big job? Add a stage")}</span>
            <input className="input w-full" placeholder={tr('e.g. Strip out')} required value={newStage} onChange={(e) => setNewStage(e.target.value)} /></label>
          <button className="btn btn-tonal">{tr('Add a stage')}</button>
        </form>
      )}
      {(j.steps.length > 0 || stages.length > 0) && (
        <button className="btn btn-text px-0 min-h-12 mb-4" onClick={() => setEditing(!editing)}>
          <Icon name={editing ? 'check' : 'build'} />{editing ? tr("Finish editing") : stages.length ? tr("Edit steps and stages") : tr("Edit steps")}
        </button>
      )}
    </div>
  )
}
