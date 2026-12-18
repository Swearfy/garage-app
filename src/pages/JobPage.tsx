import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, type Job } from '../db'
import { TopBar, Tabs, NextCard } from '../components/ui'
import { ProgressBar } from '../components/ProjectBits'
import { CopyJobDialog } from '../components/CopyJobDialog'
import { Icon } from '../components/Icon'
import { IconTile } from '../components/IconTile'
import { PhotoThumb } from '../components/PhotoThumb'
import { shrinkImageSized } from '../lib/image'
// Fran: stages, after, paused
import { JobSteps } from '../components/JobSteps'
import { JobNeeds, needsCount } from '../components/JobNeeds'
import { UsedPrompt } from '../components/UsedPrompt'
import { allStagesDone, firstEmptyStage, nextStepInfo, stageGroups } from '../lib/jobStages'
import { JobStatusButtons } from '../components/JobStatusButtons'
import { FinishJob } from '../components/FinishJob'
import { JobStatusPicker } from '../components/JobStatusPicker'
import { InlineText, MoreMenu, Sheet, PickerList, saveWithUndo, showToast } from '../components/inplace'
import { locale } from '../i18n'
import { tr } from '../i18n'

type Tab = 'steps' | 'ready' | 'photos'

/** One job: the next step on top, then tabs Steps / Get ready / Photos. Changes save straight away. */
export function JobPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  // QA U9: remember the tab per job (not across jobs), and re-read it when you move to another job.
  const [tabs, setTabs] = useState<Record<string, Tab>>({})
  const remembered: Tab = tabs[id] ?? (localStorage.getItem(`garage.ui.job.tab.${id}`) as Tab | null) ?? 'steps'
  const setTab = (t: Tab) => { localStorage.setItem(`garage.ui.job.tab.${id}`, t); setTabs((x) => ({ ...x, [id]: t })) }
  const [forced, setForced] = useState(params.get('tab') === 'ready' || params.get('show') === 'missing')
  const tab: Tab = forced ? 'ready' : remembered
  const job = useLiveQuery(() => db.jobs.get(id), [id])
  const vehicle = useLiveQuery(() => (job?.vehicleId ? db.vehicles.get(job.vehicleId) : undefined), [job?.vehicleId])
  const project = useLiveQuery(() => (job?.projectId ? db.projects.get(job.projectId) : undefined), [job?.projectId])
  const tools = useLiveQuery(() => db.tools.toArray(), [])
  const photos = useLiveQuery(() => db.photos.filter((p) => p.jobId === id).sortBy('createdAt'), [id])
  const [copying, setCopying] = useState(false)
  const [savedAt, setSavedAt] = useState('')
  const [finishing, setFinishing] = useState(false)
  const [moving, setMoving] = useState(false)
  const [wantSteps, setWantSteps] = useState(false)
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).sortBy('nickname'), [])
  const navigate = useNavigate()

  if (job === undefined || !tools) return <TopBar title={tr('Job')} back="/jobs" />
  if (job === null) return <TopBar title={tr('Job not found')} back="/jobs" />
  const j: Job = job
  const update = async (patch: Partial<Job>) => {
    await db.jobs.update(j.id, { ...patch, updatedAt: now() })
    setSavedAt(new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }))
  }
  const pickTab = (t: Tab) => { setForced(false); setTab(t) }
  // Mark (K's feedback): a small job is just a title. No steps or stages yet = no Steps tab, only a quiet "+ Add steps".
  const small = !wantSteps && j.steps.length === 0 && !(j.stages?.length)
  const shownTab: Tab = small && tab === 'steps' ? 'ready' : tab

  const doneSteps = j.steps.filter((s) => s.done).length
  const info = nextStepInfo(j)
  const nextStep = info?.step
  const stageCount = stageGroups(j).length
  const toggleStep = (sid: string) => update({ steps: j.steps.map((x) => x.id === sid ? { ...x, done: !x.done } : x) })

  return (
    <>
      <TopBar parent title={vehicle?.nickname ?? tr("General")} search={false} back={j.vehicleId ? `/garage/${j.vehicleId}` : '/garage/general'}
        action={<MoreMenu title={j.title} actions={[
          { label: tr('Move to another vehicle'), onClick: () => setMoving(true) },
          { label: tr('Copy this job'), onClick: () => setCopying(true) },
          { label: tr('Delete this job'), onClick: async () => {
            const ph = await db.photos.filter((p) => p.jobId === j.id).toArray()
            await db.transaction('rw', db.jobs, db.photos, async () => { await db.jobs.delete(j.id); await db.photos.bulkDelete(ph.map((p) => p.id)) })
            navigate(j.vehicleId ? `/garage/${j.vehicleId}` : '/garage/general', { replace: true })
            showToast('Deleted', async () => { await db.jobs.put(j); await db.photos.bulkPut(ph) })
          } },
        ]} />} />
      {/* Anya 22:45: the job's name is the page title, edited in place. */}
      <div className="px-4">
        <h1 className="text-[26px] leading-tight font-bold">
          <InlineText quiet label={tr('Job name')} value={j.title} onSave={(v) => { if (v) return saveWithUndo(db.jobs, j.id, { title: v }) }} inputClass="text-[26px] font-bold" />
        </h1>
      </div>
      <Sheet open={moving} title={tr('Move to')} onClose={() => setMoving(false)}>
        <PickerList value={j.vehicleId ?? ''} options={[...(vehicles ?? []).map((v) => ({ value: v.id, label: v.nickname })), { value: '', label: tr('General'), hint: tr('Not tied to a vehicle') }]}
          onPick={async (vid) => { setMoving(false); if (vid !== (j.vehicleId ?? '')) await saveWithUndo(db.jobs, j.id, { vehicleId: vid || undefined, order: undefined }, `Moved to ${vehicles?.find((v) => v.id === vid)?.nickname ?? 'General'}`) }} />
      </Sheet>
      <div className="px-4 mb-3">
        <p className="text-muted">
          {vehicle ? <Link className="link inline-flex items-center min-h-11" to={`/garage/${vehicle.id}`}>{vehicle.nickname}</Link> : tr("Not for a vehicle")}
          {project && <> · <Link className="link inline-flex items-center min-h-11" to={`/projects/${project.id}`}>{project.title}</Link></>}
        </p>
        <p className="flex flex-wrap items-center gap-2 mb-2">
          <JobStatusPicker job={j} onFinish={() => setFinishing(true)} />
          {j.doneBy && <span className="text-sm text-muted">{tr('Done by')}{' '}{j.doneBy}{j.shopCost != null ? ` (${gbp(j.shopCost)})` : ''}</span>}
          {savedAt && <span role="status" className="text-sm text-muted ms-auto">{tr('Saved')}{' '}{savedAt}</span>}
        </p>
        {(stageCount > 1) && (
          <p className="text-muted mb-2">
            {stageCount > 1 && (info ? tr('Stage {n} of {total}', { n: info.stageNo, total: stageCount }) : firstEmptyStage(j) ? tr('Stage {x} has no steps yet', { x: firstEmptyStage(j)!.stage!.name }) : tr('All {n} stages done', { n: stageCount }))}
          </p>
        )}
        {j.status === 'Paused' && <p className="mb-2"><b>{tr('Paused')}</b>{j.pausedReason ? `: ${j.pausedReason}` : ''}</p>}
        <div className="mb-2"><InlineText label={tr('Notes')} multiline value={j.notes} placeholder={tr('Add notes')} onSave={(v) => saveWithUndo(db.jobs, j.id, { notes: v || undefined })} /></div>
        <JobStatusButtons j={j} update={update} onFinish={() => setFinishing(true)} />
        {small && j.status !== 'Done' && <button type="button" className="btn btn-text px-2 -ms-2 mt-1" onClick={() => { setWantSteps(true); pickTab('steps') }}><Icon name="add" />{tr('Add steps')}</button>}
        {j.steps.length > 0 && <ProgressBar done={doneSteps} total={j.steps.length} label="steps" />}
      </div>

      <UsedPrompt job={j} />
      {nextStep && j.status !== 'Done' && (
        <NextCard label={tr('Next step')} title={<span className="flex items-center gap-3"><IconTile name="build" tint="amber" size={48} />{nextStep.text}</span>} detail={info && info.stageCount > 1 ? tr('{x} · step {n} of {total}', { x: info.stage?.name ?? tr('Other steps'), n: info.stepNo, total: info.stepCount }) : tr('Step {n} of {total}', { n: doneSteps + 1, total: j.steps.length })}
          action={/* One accent button per screen (AN4): Start leads until the job is under way, then this one does. */
            <button className={`btn ${['Idea', 'Planned', 'Waiting for tools or parts', 'Paused'].includes(j.status) ? 'btn-tonal' : 'btn-primary'}`} onClick={() => toggleStep(nextStep.id)}><Icon name="check" />{tr('Done, next step')}</button>} />
      )}
      {!nextStep && allStagesDone(j) && j.status !== 'Done' && (
        <NextCard label={tr('All steps done')} title={tr('Finish the job?')} detail={tr('Log the mileage and what you paid. Matching reminders reset.')}
          action={<button className="btn btn-primary" onClick={() => setFinishing(true)}>{tr('Finish job')}</button>} />
      )}

      <Tabs label={tr('Job sections')} value={shownTab} onChange={pickTab} options={[
        ...(small ? [] : [{ value: 'steps' as Tab, label: j.steps.length ? tr('Steps {done}/{n}', { done: doneSteps, n: j.steps.length }) : tr('Steps') }]),
        { value: 'ready', label: tr('Kit'), count: needsCount(j, tools) },
        { value: 'photos', label: tr('Photos'), count: photos?.length ?? 0 },
      ]} />

      {shownTab === 'steps' && <JobSteps j={j} update={update} startAdding={wantSteps && j.steps.length === 0} />}
      <FinishJob job={j} open={finishing} onClose={() => setFinishing(false)} onFinished={(addPhoto) => { if (addPhoto) pickTab('photos') }} />

      {shownTab === 'ready' && <JobNeeds job={j} />}

      {shownTab === 'photos' && (
        <div className="px-4">
          {photos?.length ? <ul className="grid grid-cols-2 gap-3 mb-3">{photos.map((p) => <li key={p.id}><PhotoThumb p={p} jobId={j.id} /></li>)}</ul>
            : <p className="text-muted py-2">{tr('No photos yet. Take a few as you go, so you remember how it went back together.')}</p>}
          <label className="btn btn-tonal">
            <Icon name="camera" />{tr('Add photo')}
            <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              const { blob, width, height } = await shrinkImageSized(file)
              await db.photos.add({ id: newId(), blob, width, height, jobId: j.id, marks: [], createdAt: now() })
              await update({})
            }} />
          </label>
          <p className="text-sm text-muted mt-2">{tr('Tap a photo to draw arrows, circles or labels on it and add a caption.')}</p>
        </div>
      )}

      <CopyJobDialog open={copying} job={j} onClose={() => setCopying(false)} onCopied={(nid) => { setCopying(false); navigate(`/jobs/${nid}`) }} />
    </>
  )
}
