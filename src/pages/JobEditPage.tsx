import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, jobStatuses, newId, now, today, type Job, type JobStatus } from '../db'
import { TopBar, Field, ConfirmDialog } from '../components/ui'
import { tr } from '../i18n'
import { useDiscardGuard } from '../lib/discardGuard'

export function JobEditPage() {
  const guard = useDiscardGuard() // Mark (Anya S2)
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const existing = useLiveQuery(() => (id ? db.jobs.get(id) : undefined), [id])
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).toArray(), [])
  const [title, setTitle] = useState('')
  const [vehicleId, setVehicleId] = useState(params.get('vehicle') ?? '')
  // Mao: project picker
  const projects = useLiveQuery(() => db.projects.filter((p) => p.status !== 'Done').sortBy('title'), [])
  const [projectId, setProjectId] = useState(params.get('project') ?? '')
  const [status, setStatus] = useState<JobStatus>('Planned')
  const [notes, setNotes] = useState('')
  const [byShop, setByShop] = useState(false)
  const [doneBy, setDoneBy] = useState('')
  const [shopCost, setShopCost] = useState('')
  const [doneAt, setDoneAt] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Fran: soft "do after" (other jobs on the same vehicle; never blocks) and a reason when paused
  const [after, setAfter] = useState<string[]>([])
  const [pausedReason, setPausedReason] = useState('')
  const others = useLiveQuery(() => (vehicleId ? db.jobs.where('vehicleId').equals(vehicleId).filter((x) => x.id !== id && x.status !== 'Done' && x.status !== 'Sent to a shop').sortBy('title') : []), [vehicleId, id])

  useEffect(() => {
    if (!existing) return
    setTitle(existing.title); setVehicleId(existing.vehicleId ?? ''); setProjectId(existing.projectId ?? ''); setStatus(existing.status); setNotes(existing.notes ?? '')
    setAfter(existing.after ?? []); setPausedReason(existing.pausedReason ?? '')
    setByShop(!!existing.doneBy); setDoneBy(existing.doneBy ?? ''); setShopCost(existing.shopCost?.toString() ?? ''); setDoneAt(existing.doneAt ?? '')
  }, [existing])

  if (id && existing === undefined) return <TopBar title={tr('Job')} back="/jobs" />
  const back = id ? `/jobs/${id}` : projectId ? `/projects/${projectId}` : vehicleId ? `/garage/${vehicleId}` : '/jobs'

  async function save(e: FormEvent) {
    e.preventDefault()
    const job: Job = {
      ...existing, // keep stages, order and anything else this form doesn't show
      after: after.filter((x) => others?.some((o) => o.id === x)), pausedReason: status === 'Paused' ? pausedReason.trim() || undefined : undefined,
      id: id ?? newId(), title: title.trim(), vehicleId: vehicleId || undefined, projectId: projectId || undefined, status, notes: notes.trim() || undefined,
      doneBy: byShop ? doneBy.trim() || undefined : undefined, shopCost: byShop && shopCost ? Number(shopCost) : undefined,
      doneAt: status === 'Done' ? doneAt || existing?.doneAt || today() : undefined,
      steps: existing?.steps ?? [], toolIds: existing?.toolIds ?? [], parts: existing?.parts ?? [],
      createdAt: existing?.createdAt ?? now(), updatedAt: now(),
    }
    // Mao: a job in a project belongs to the project's vehicle, and joins the end of its order.
    if (job.projectId && !job.vehicleId) job.vehicleId = (await db.projects.get(job.projectId))?.vehicleId
    if (job.projectId && (job.projectId !== existing?.projectId || existing?.order == null)) {
      job.order = await db.jobs.where('projectId').equals(job.projectId).count()
    } else job.order = job.projectId ? existing?.order : undefined
    await db.jobs.put(job)
    navigate(`/jobs/${job.id}`, { replace: true })
  }

  async function remove() {
    if (id) {
      await db.photos.filter((p) => p.jobId === id).delete()
      await db.jobs.delete(id)
    }
    navigate(vehicleId ? `/garage/${vehicleId}` : '/jobs')
  }

  return (
    <>
      <TopBar title={id ? tr("Edit job") : tr("Add job")} back={back} />
      <form onInput={guard.touch} onChange={guard.touch} onSubmit={(e) => { guard.release(); void save(e) }} className="px-4 pt-2">
        {guard.dialog}
        <Field label={tr('What\'s the job?')} hint={tr('One piece of work, e.g. Oil and filter change.')}>
          <input className="input w-full" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={tr('Vehicle')}>
          <select className="select w-full" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
            <option value="">{tr('Not for a vehicle')}</option>
            {vehicles?.map((v) => <option key={v.id} value={v.id}>{v.nickname}</option>)}
          </select>
        </Field>
        {!!projects?.length && (
          <Field label={tr('Project')} hint={tr('Optional. A project holds several jobs, like a camper build.')}>
            <select className="select w-full" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">{tr('Not part of a project')}</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </Field>
        )}
        <Field label={tr('Status')}>
          <select className="select w-full" value={status} onChange={(e) => setStatus(e.target.value as JobStatus)}>
            {jobStatuses.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        {status === 'Paused' && (
          <Field label={tr('Why is it paused?')} hint={tr('Optional, e.g. Waiting for warmer weather.')}>
            <input className="input w-full" value={pausedReason} onChange={(e) => setPausedReason(e.target.value)} />
          </Field>
        )}
        {/* User 22:40: no "Do after" field; order jobs by moving them on the vehicle board. Old 'after' data is kept as is. */}
        <fieldset className="mb-5">
          <legend className="text-sm font-bold mb-1">{tr('Who does it?')}</legend>
          <label className="flex items-center gap-3 min-h-12"><input type="radio" name="who" className="radio radio-primary" checked={!byShop} onChange={() => setByShop(false)} />{tr('Done by me')}</label>
          <label className="flex items-center gap-3 min-h-12"><input type="radio" name="who" className="radio radio-primary" checked={byShop} onChange={() => setByShop(true)} />{tr('Done by a garage or someone else')}</label>
        </fieldset>
        {byShop && (
          <div className="grid grid-cols-[1fr_9rem] gap-3">
            <Field label={tr('Done by')}><input className="input w-full" required value={doneBy} onChange={(e) => setDoneBy(e.target.value)} placeholder={tr('e.g. Halfords')} /></Field>
            <Field label={tr('Cost in £')}><input className="input w-full" type="number" step="0.01" min="0" inputMode="decimal" value={shopCost} onChange={(e) => setShopCost(e.target.value)} /></Field>
          </div>
        )}
        {status === 'Done' && (
          <Field label={tr('Finished on')}><input className="input w-full" type="date" value={doneAt || today()} onChange={(e) => setDoneAt(e.target.value)} /></Field>
        )}
        <Field label={tr('Notes')} hint={tr('Optional.')}>
          <textarea className="textarea w-full" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <p className="mb-4 text-sm opacity-80">{id ? '' : tr("After saving you can add steps, tools and parts.")}</p>
        <div className="flex flex-wrap gap-2 mb-6">
          <button type="submit" className="btn btn-primary">{tr('Save')}</button>
          {id && <button type="button" className="btn btn-ghost text-error" onClick={() => setConfirmDelete(true)}>{tr('Delete')}</button>}
        </div>
      </form>
      <ConfirmDialog open={confirmDelete} title={tr('Delete this job?')} text={`“${title}” with its steps and parts list will be removed. Tools stay in your locker. This can't be undone.`}
        confirm="Delete" onConfirm={() => { guard.release(); void remove() }} onCancel={() => setConfirmDelete(false)} />
    </>
  )
}
