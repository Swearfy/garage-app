import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, type Job, type LogEntry, type Photo, type Step } from '../db'
import { currentGroupKey, moveItem, stageGroups } from '../lib/jobStages'
import { addLogNote, addLogPhoto, addSketch, entriesFor } from '../lib/jobLog'
import { InlineText, MoreMenu, saveWithUndo, showToast } from './inplace'
import { PhotoMarks } from './PhotoMarks'
import { usePhotoUrl } from '../lib/usePhoto'
import { Icon } from './Icon'
import { fmtDate, locale, tr } from '../i18n'

/*
 * Steps tab of a job (Anya's redesign 18 Dec 22:35 + canvas "Job page" and "Job log with sketches between steps").
 * - Stages are folding rows: number tile (green ✓ done, amber current, grey later), name, n/m. The current stage
 *   is open, the others folded. A job with no stages is a flat list.
 * - Steps are whole-row checkboxes. ⋯ on a step: rename, move, delete.
 * - Under each step, its log: photos, sketches and notes, indented with a left rule. Tap the gap under any step
 *   for + Photo / + Sketch / + Note.
 * - Add step = an inline field at the end of the stage with ✓ (stays open for the next one) and ✕.
 * - "+ Add stage" is a dashed row at the end.
 */
export function JobSteps({ j, update, startAdding }: { j: Job; update: (patch: Partial<Job>) => Promise<void>; startAdding?: boolean }) {
  const stages = j.stages ?? []
  const groups = stageGroups(j)
  const current = currentGroupKey(j)
  const photos = useLiveQuery(() => db.photos.filter((p) => p.jobId === j.id).toArray(), [j.id])
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [adding, setAdding] = useState<string | null>(startAdding ? groups[groups.length - 1]?.key ?? null : null)
  const [gap, setGap] = useState<string | null>(null)
  const [newStage, setNewStage] = useState<string | null>(null)
  const isOpen = (key: string) => open[key] ?? key === current

  // Ticking a step on a job that hasn't started moves it to Doing (QA U5b).
  const toggle = (sid: string) => {
    const ticking = !j.steps.find((x) => x.id === sid)?.done
    const start = ticking && (j.status === 'Idea' || j.status === 'Planned' || j.status === 'Waiting for tools or parts')
    return update({ steps: j.steps.map((x) => (x.id === sid ? { ...x, done: !x.done } : x)), ...(start ? { status: 'In progress' as const } : {}) })
  }
  const setStages = (next: typeof stages) => update({ stages: next })
  const renameStep = (s: Step, v: string) => update({ steps: j.steps.map((x) => (x.id === s.id ? { ...x, text: v } : x)) })
  const removeStep = (s: Step) => saveWithUndo(db.jobs, j.id, { steps: j.steps.filter((x) => x.id !== s.id) }, tr('Step removed'))
  const moveStep = (s: Step, by: number) => {
    const list = j.steps.filter((x) => (x.stageId ?? '') === (s.stageId ?? ''))
    const i = list.findIndex((x) => x.id === s.id), other = list[i + by]
    if (!other) return
    const a = j.steps.indexOf(s), b = j.steps.indexOf(other)
    return update({ steps: moveItem(j.steps, a, b) })
  }
  const removeStage = (id: string) => saveWithUndo(db.jobs, j.id, { stages: stages.filter((s) => s.id !== id), steps: j.steps.map((s) => (s.stageId === id ? { ...s, stageId: undefined } : s)) }, tr('Stage removed'))
  const known = new Set(j.steps.map((s) => s.id))
  const loose = (j.log ?? []).filter((e) => !e.stepId || !known.has(e.stepId)).sort((a, b) => a.at.localeCompare(b.at))
  const byId = new Map((photos ?? []).map((p) => [p.id, p]))

  const stepList = (key: string, steps: Step[], stageId?: string) => (
    <ul>
      {steps.map((s) => (
        <li key={s.id}>
          <StepRow s={s} onToggle={() => void toggle(s.id)} actions={[
            { label: tr('Rename'), onClick: () => setGap(`rename:${s.id}`) },
            { label: tr('Add a photo, sketch or note here'), onClick: () => setGap(s.id) },
            { label: tr('Move up'), onClick: () => void moveStep(s, -1) },
            { label: tr('Move down'), onClick: () => void moveStep(s, 1) },
            ...stages.filter((st) => st.id !== s.stageId).map((st) => ({ label: tr('Move to {x}', { x: st.name }), onClick: () => void update({ steps: j.steps.map((x) => (x.id === s.id ? { ...x, stageId: st.id } : x)) }) })),
            { label: tr('Delete step'), onClick: () => void removeStep(s), danger: true },
          ]} />
          {gap === `rename:${s.id}` && <InlineField label={tr('Step')} initial={s.text} onDone={(v) => { setGap(null); if (v) void renameStep(s, v) }} />}
          <Log j={j} entries={entriesFor(j, s.id)} byId={byId} />
          <Gap j={j} stepId={s.id} label={s.text} open={gap === s.id} onOpen={() => setGap(gap === s.id ? null : s.id)} />
        </li>
      ))}
      {adding === key
        ? <li><AddStep onAdd={(text) => update({ steps: [...j.steps, { id: newId(), text, done: false, stageId }] })} onClose={() => setAdding(null)} /></li>
        : <li><button type="button" className="w-full min-h-12 flex items-center gap-3 text-accent text-left" onClick={() => setAdding(key)}><Icon name="add" />{tr('Add step')}</button></li>}
    </ul>
  )

  return (
    <div className="px-4 flex flex-col gap-2">
      {!stages.length && <div className="rounded-lg bg-base-200 px-3 py-1">{stepList(groups[0]?.key ?? 'loose', groups[0]?.steps ?? [])}</div>}
      {stages.length > 0 && groups.map((g, i) => {
        const done = g.steps.length > 0 && g.done === g.steps.length
        const cur = g.key === current && !done
        const name = g.stage?.name ?? tr('Other steps')
        const o = isOpen(g.key)
        const idx = stages.findIndex((s) => s.id === g.stage?.id)
        return (
          <section key={g.key} className="rounded-lg bg-base-200" aria-label={name}>
            <div className="flex items-center gap-2 pr-1">
              <button type="button" aria-expanded={o} className="flex-1 min-w-0 min-h-14 flex items-center gap-3 px-3 text-left" onClick={() => setOpen({ ...open, [g.key]: !o })}>
                <span aria-hidden className={`w-8 h-8 rounded-md flex items-center justify-center font-bold tabular ${done ? 'bg-[#86C98F] text-black' : cur ? 'bg-[#DDB36E] text-black' : 'bg-base-300 text-muted'}`}>
                  {done ? <Icon name="check" size={20} /> : i + 1}
                </span>
                <span className="flex-1 min-w-0 truncate font-bold text-strong">{name}<span className="sr-only">, {done ? tr('done') : tr('{done} of {n} steps', { done: g.done, n: g.steps.length })}</span></span>
                <span className="text-sm text-muted tabular" aria-hidden>{g.done}/{g.steps.length}</span>
                <Icon name="chevron" className={`text-muted ${o ? 'rotate-90' : ''}`} />
              </button>
              {g.stage && (
                <MoreMenu title={g.stage.name} actions={[
                  { label: tr('Rename stage'), onClick: () => setGap(`stage:${g.key}`) },
                  ...(idx > 0 ? [{ label: tr('Move stage earlier'), onClick: () => void setStages(moveItem(stages, idx, idx - 1)) }] : []),
                  ...(idx < stages.length - 1 ? [{ label: tr('Move stage later'), onClick: () => void setStages(moveItem(stages, idx, idx + 1)) }] : []),
                  { label: tr('Delete this stage (its steps stay)'), onClick: () => void removeStage(g.stage!.id), danger: true },
                ]} />
              )}
            </div>
            {gap === `stage:${g.key}` && g.stage && <div className="px-3"><InlineField label={tr('Stage name')} initial={g.stage.name} onDone={(v) => { setGap(null); if (v) void setStages(stages.map((s) => (s.id === g.stage!.id ? { ...s, name: v } : s))) }} /></div>}
            {o && <div className="px-3 pb-1 border-t border-neutral">{stepList(g.key, g.steps, g.stage?.id)}</div>}
          </section>
        )
      })}
      {loose.length > 0 && <div className="rounded-lg bg-base-200 px-3 py-2"><p className="text-sm text-muted">{tr('More from this job')}</p><Log j={j} entries={loose} byId={byId} /></div>}

      {newStage == null
        ? <button type="button" className="min-h-12 rounded-lg border-2 border-dashed border-neutral flex items-center justify-center gap-2 text-muted" onClick={() => setNewStage('')}><Icon name="add" />{stages.length ? tr('Add stage') : tr('Big job? Add stages')}</button>
        : <InlineField label={tr('Stage name')} initial="" placeholder={tr('e.g. Strip out')} onDone={(v) => {
            setNewStage(null)
            if (!v) return
            const st = { id: newId(), name: v }
            // The first stage takes the steps you already have, so nothing ends up in a stray list.
            void update({ stages: [...stages, st], ...(stages.length ? {} : { steps: j.steps.map((s) => ({ ...s, stageId: st.id })) }) })
            setOpen({ ...open, [st.id]: true })
          }} />}
    </div>
  )
}

function StepRow({ s, onToggle, actions }: { s: Step; onToggle: () => void; actions: { label: string; onClick: () => void; danger?: boolean }[] }) {
  return (
    <div className="flex items-center gap-1 border-b border-neutral">
      <button type="button" role="checkbox" aria-checked={s.done} className="flex-1 min-w-0 min-h-14 flex items-center gap-3 text-left py-2" onClick={onToggle}>
        <span aria-hidden className={`w-6 h-6 shrink-0 rounded-md border-2 flex items-center justify-center ${s.done ? 'bg-primary border-primary text-primary-content' : 'border-neutral'}`}>{s.done && <Icon name="check" size={18} />}</span>
        <span className={s.done ? 'line-through text-muted' : 'text-strong'}>{s.text}</span>
      </button>
      <MoreMenu title={s.text} actions={actions} />
    </div>
  )
}

/** The log under a step: photos and sketches (with their marks) and notes, indented with a left rule. */
function Log({ j, entries, byId }: { j: Job; entries: LogEntry[]; byId: Map<string, Photo> }) {
  if (!entries.length) return null
  const remove = (e: LogEntry) => saveWithUndo(db.jobs, j.id, { log: (j.log ?? []).filter((x) => x.id !== e.id) }, tr('Removed from the log'))
  return (
    <ul className="ms-3 ps-4 border-s-2 border-neutral my-2 flex flex-col gap-3">
      {entries.map((e) => {
        const p = e.photoId ? byId.get(e.photoId) : undefined
        if (e.photoId && !p) return null // photo deleted from its own page
        const when = fmtDate(e.at, { day: 'numeric', month: 'short' }) + ' ' + new Date(e.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
        return (
          <li key={e.id}>
            {p ? <LogPhoto p={p} jobId={j.id} meta={`${p.sketch ? tr('Sketch') : p.marks?.length ? tr('Marked photo') : tr('Photo')} · ${when}`} />
              : <div className="flex items-start gap-2">
                  <span className="flex-1 min-w-0"><InlineText multiline label={tr('Note')} value={e.text} onSave={(v) => (v ? saveWithUndo(db.jobs, j.id, { log: (j.log ?? []).map((x) => (x.id === e.id ? { ...x, text: v } : x)) }) : remove(e))} />
                    <span className="block text-sm text-muted">{tr('Note')} · {when}</span></span>
                </div>}
          </li>
        )
      })}
    </ul>
  )
}

function LogPhoto({ p, jobId, meta }: { p: Photo; jobId: string; meta: string }) {
  const url = usePhotoUrl(p.id)
  const w = p.width ?? 1280, h = p.height ?? 960
  return (
    <div>
      {p.caption && <p className="text-strong mb-1">{p.caption}</p>}
      <Link to={`/jobs/${jobId}/photos/${p.id}`} className="block max-w-[280px]">
        <span className="relative block rounded-lg overflow-hidden bg-base-300" style={{ aspectRatio: `${w} / ${h}` }}>
          {url && <img src={url} alt={p.caption || (p.sketch ? tr('Sketch') : tr('Job photo'))} className="absolute inset-0 w-full h-full" />}
          <PhotoMarks marks={p.marks ?? []} width={w} height={h} />
        </span>
      </Link>
      <span className="flex items-center gap-3 text-sm text-muted">{meta}<Link className="link text-accent min-h-11 inline-flex items-center" to={`/jobs/${jobId}/photos/${p.id}${p.sketch || !p.marks?.length ? '?draw=1' : ''}`}>{tr('Edit')}</Link></span>
    </div>
  )
}

/** The gap under a step: tap it for + Photo / + Sketch / + Note there. */
function Gap({ j, stepId, label, open, onOpen }: { j: Job; stepId: string; label: string; open: boolean; onOpen: () => void }) {
  const nav = useNavigate()
  const [note, setNote] = useState(false)
  const chip = 'min-h-11 px-3 rounded-md bg-base-300 inline-flex items-center gap-2'
  if (!open) return <button type="button" className="w-full h-8 flex items-center justify-center text-muted opacity-60 hover:opacity-100 focus-visible:opacity-100" aria-label={tr('Add a photo, sketch or note under {x}', { x: label })} onClick={onOpen}><span aria-hidden className="text-sm leading-none">+</span></button>
  return (
    <div className="ms-3 ps-4 border-s-2 border-neutral py-2">
      <div className="flex flex-wrap gap-2">
        <label className={chip}><Icon name="camera" size={20} />{tr('Photo')}
          <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { await addLogPhoto(j, f, stepId); onOpen() } }} /></label>
        <button type="button" className={chip} onClick={async () => { const id = await addSketch(j, stepId); nav(`/jobs/${j.id}/photos/${id}?draw=1`) }}><Icon name="edit" size={20} />{tr('Sketch')}</button>
        <button type="button" className={chip} onClick={() => setNote(true)}><Icon name="note" size={20} />{tr('Note')}</button>
      </div>
      {note && <InlineField label={tr('Note')} initial="" multiline onDone={async (v) => { setNote(false); if (v) { await addLogNote(j, v, stepId); showToast(tr('Added to the log')); onOpen() } }} />}
    </div>
  )
}

/** Inline field with ✓ and ✕ (Anya: ✓/✕ only on inline text fields). */
function InlineField({ label, initial, placeholder, multiline, onDone }: { label: string; initial: string; placeholder?: string; multiline?: boolean; onDone: (v: string) => void }) {
  const [v, setV] = useState(initial)
  const submit = (e: FormEvent) => { e.preventDefault(); onDone(v.trim()) }
  const field: ReactNode = multiline
    ? <textarea autoFocus aria-label={label} className="textarea flex-1 min-w-0" rows={2} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') onDone('') }} />
    : <input autoFocus aria-label={label} className="input flex-1 min-w-0" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') onDone(initial === '' ? '' : initial) }} />
  return (
    <form onSubmit={submit} className="flex items-start gap-2 py-2">
      {field}
      <button type="submit" className="btn btn-primary btn-icon" aria-label={tr('Save')}><Icon name="check" /></button>
      <button type="button" className="btn btn-tonal btn-icon" aria-label={tr('Cancel')} onClick={() => onDone(initial === '' ? '' : initial)}><Icon name="close" /></button>
    </form>
  )
}

/** Add step: the field stays open after ✓ for the next one; ✕ closes it. */
function AddStep({ onAdd, onClose }: { onAdd: (text: string) => Promise<void>; onClose: () => void }) {
  const [v, setV] = useState('')
  return (
    <form className="flex items-center gap-2 py-2" onSubmit={async (e) => { e.preventDefault(); if (!v.trim()) return; await onAdd(v.trim()); setV('') }}>
      <input autoFocus aria-label={tr('New step')} className="input flex-1 min-w-0" placeholder={tr('e.g. Drain the oil')} enterKeyHint="next" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }} />
      <button type="submit" className="btn btn-primary btn-icon" aria-label={tr('Add step')}><Icon name="check" /></button>
      <button type="button" className="btn btn-tonal btn-icon" aria-label={tr('Close')} onClick={onClose}><Icon name="close" /></button>
    </form>
  )
}

