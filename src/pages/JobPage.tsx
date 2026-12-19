import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, newId, now, type Job, type Photo } from '../db'
import { TopBar, Tabs, NextCard } from '../components/ui'
import { CopyJobDialog } from '../components/CopyJobDialog'
import { Icon } from '../components/Icon'
import { PhotoThumb } from '../components/PhotoThumb'
import { shrinkImageSized } from '../lib/image'
// Fran: stages, after, paused
import { JobSteps } from '../components/JobSteps'
import { JobNeeds, needsCount } from '../components/JobNeeds'
import { UsedPrompt } from '../components/UsedPrompt'
import { allStagesDone, nextStepInfo } from '../lib/jobStages'
import { addLogPhoto } from '../lib/jobLog'
import { usePhotoUrl } from '../lib/usePhoto'
import { FinishJob } from '../components/FinishJob'
import { JobStatusPicker } from '../components/JobStatusPicker'
import { InlineText, MoreMenu, Sheet, PickerList, saveWithUndo, showToast } from '../components/inplace'
import { fmtDate, locale, tr } from '../i18n'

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
  const [wantNeeds, setWantNeeds] = useState(false)
  const [noting, setNoting] = useState(false)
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
  const toggleStep = (sid: string) => update({ steps: j.steps.map((x) => x.id === sid ? { ...x, done: !x.done } : x) })

  const photoList = (photos ?? []).filter((p) => !p.sketch)
  // Cover: the newest progress photo until the job is finished, then the one picked on Finish job.
  const cover = (j.status === 'Done' && j.coverPhotoId && photoList.find((p) => p.id === j.coverPhotoId)) || photoList[photoList.length - 1]
  const spent = j.parts.filter((p) => p.bought).reduce((t, p) => t + (p.price ?? 0) * (p.qty ?? 1), 0) + (j.shopCost ?? 0)
  const meta = [tr('Started {date}', { date: fmtDate(j.createdAt, { day: 'numeric', month: 'short' }) }),
    j.steps.length ? tr('{done} of {n} steps', { done: doneSteps, n: j.steps.length }) : '', spent ? gbp(spent) : ''].filter(Boolean).join(' · ')
  const needN = needsCount(j, tools)
  // Quick job (Anya): only a title. Sections appear once used, through the + chips.
  const quick = small && !needN && !j.parts.length && !photos?.length && !j.notes
  const removeJob = async () => {
    const ph = await db.photos.filter((p) => p.jobId === j.id).toArray()
    await db.transaction('rw', db.jobs, db.photos, async () => { await db.jobs.delete(j.id); await db.photos.bulkDelete(ph.map((p) => p.id)) })
    navigate(j.vehicleId ? `/garage/${j.vehicleId}` : '/garage/general', { replace: true })
    showToast(tr('Deleted'), async () => { await db.jobs.put(j); await db.photos.bulkPut(ph) })
  }
  const photoInput = (stepId?: string) => (
    <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
      const file = e.target.files?.[0]; e.target.value = ''
      if (!file) return
      if (stepId) await addLogPhoto(j, file, stepId)
      else { const { blob, width, height } = await shrinkImageSized(file); await db.photos.add({ id: newId(), blob, width, height, jobId: j.id, marks: [], createdAt: now() }) }
      await update({})
      showToast(tr('Photo added'))
    }} />
  )

  return (
    <>
      <TopBar parent title={vehicle?.nickname ?? tr("General")} search={false} back={j.vehicleId ? `/garage/${j.vehicleId}` : '/garage/general'}
        action={<span className="flex items-center gap-2">
          <JobStatusPicker job={j} onFinish={() => setFinishing(true)} />
          <button type="button" className="btn btn-ghost btn-icon" aria-label={tr('Delete this job')} onClick={() => void removeJob()}><Icon name="trash" /></button>
          <MoreMenu title={j.title} actions={[
            { label: tr('Move to another vehicle'), onClick: () => setMoving(true) },
            { label: tr('Copy this job'), onClick: () => setCopying(true) },
          ]} />
        </span>} />
      <Sheet open={moving} title={tr('Move to')} onClose={() => setMoving(false)}>
        <PickerList value={j.vehicleId ?? ''} options={[...(vehicles ?? []).map((v) => ({ value: v.id, label: v.nickname })), { value: '', label: tr('General'), hint: tr('Not tied to a vehicle') }]}
          onPick={async (vid) => { setMoving(false); if (vid !== (j.vehicleId ?? '')) await saveWithUndo(db.jobs, j.id, { vehicleId: vid || undefined, order: undefined }, `Moved to ${vehicles?.find((v) => v.id === vid)?.nickname ?? 'General'}`) }} />
      </Sheet>

      {cover && <JobCover p={cover} jobId={j.id} label={j.status === 'Done' && j.coverPhotoId ? tr('Cover photo') : tr('Latest progress photo')} count={photoList.length} />}

      {/* Anya 22:45: the job's name is the page title, edited in place. */}
      <div className="px-4 mb-3">
        <h1 className="text-[26px] leading-tight">
          <InlineText quiet label={tr('Job name')} value={j.title} onSave={(v) => { if (v) return saveWithUndo(db.jobs, j.id, { title: v }) }} inputClass="text-[26px] font-bold" />
        </h1>
        <p className="text-sm text-muted">{meta}{project ? <> · <Link className="link" to={`/projects/${project.id}`}>{project.title}</Link></> : null}{savedAt ? <span role="status"> · {tr('Saved')} {savedAt}</span> : null}</p>
        {j.status === 'Paused' && <p className="mt-1"><b>{tr('Paused')}</b>{j.pausedReason ? `: ${j.pausedReason}` : ''}</p>}
        {j.doneBy && <p className="text-sm text-muted mt-1">{tr('Done by')}{' '}{j.doneBy}{j.shopCost != null ? ` (${gbp(j.shopCost)})` : ''}</p>}
        {(j.notes || noting) && <div className="mt-2"><InlineText label={tr('Notes')} multiline value={j.notes} placeholder={tr('Add notes')} onSave={(v) => { setNoting(false); return saveWithUndo(db.jobs, j.id, { notes: v || undefined }) }} /></div>}
      </div>

      <UsedPrompt job={j} />
      {nextStep && j.status !== 'Done' && (
        <section aria-label={tr('Next step')} className="mx-4 mb-4 rounded-lg bg-base-200 p-4">
          <p className="text-sm text-muted">{tr('Next step')}{info?.stage ? ` · ${info.stage.name}` : ''}</p>
          <p className="text-lg font-bold text-strong mb-3">{nextStep.text}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary flex-1" onClick={() => toggleStep(nextStep.id)}><Icon name="check" />{tr('Done')}</button>
            <label className="btn btn-tonal flex-1"><Icon name="camera" />{tr('Add photo')}{photoInput(nextStep.id)}</label>
          </div>
        </section>
      )}
      {!nextStep && allStagesDone(j) && j.status !== 'Done' && (
        <NextCard label={tr('All steps done')} title={tr('Finish the job?')} detail={tr('Log the mileage and what you paid. Matching reminders reset.')}
          action={<button className="btn btn-primary" onClick={() => setFinishing(true)}>{tr('Finish job')}</button>} />
      )}

      {quick ? (
        <div className="px-4 flex flex-wrap gap-2 mb-4">
          <button type="button" className="min-h-11 px-3 rounded-md bg-base-300" onClick={() => { setWantSteps(true); pickTab('steps') }}>+ {tr('Steps')}</button>
          <button type="button" className="min-h-11 px-3 rounded-md bg-base-300" onClick={() => { setWantNeeds(true); pickTab('ready') }}>+ {tr('Needs')}</button>
          <label className="min-h-11 px-3 rounded-md bg-base-300 inline-flex items-center cursor-pointer">+ {tr('Photo')}{photoInput()}</label>
          <button type="button" className="min-h-11 px-3 rounded-md bg-base-300" onClick={() => setNoting(true)}>+ {tr('Note')}</button>
        </div>
      ) : (
        <Tabs label={tr('Job sections')} value={shownTab} onChange={pickTab} options={[
          ...(small ? [] : [{ value: 'steps' as Tab, label: tr('Steps') }]),
          { value: 'ready', label: tr('Needs'), count: needN },
          { value: 'photos', label: tr('Photos'), count: photos?.length ?? 0 },
        ]} />
      )}

      {(!quick || wantSteps) && shownTab === 'steps' && <JobSteps j={j} update={update} startAdding={wantSteps && j.steps.length === 0} />}
      {(!quick || wantNeeds) && shownTab === 'ready' && <JobNeeds job={j} />}
      {!quick && shownTab === 'photos' && (
        <div className="px-4">
          {photos?.length ? <ul className="grid grid-cols-2 gap-3 mb-3">{photos.map((p) => <li key={p.id}><PhotoThumb p={p} jobId={j.id} /></li>)}</ul>
            : <p className="text-muted py-2">{tr('No photos yet. Take a few as you go, so you remember how it went back together.')}</p>}
          <label className="btn btn-tonal"><Icon name="camera" />{tr('Add photo')}{photoInput()}</label>
          <p className="text-sm text-muted mt-2">{tr('Tap a photo to draw arrows, circles or labels on it and add a caption.')}</p>
        </div>
      )}
      {j.status !== 'Done' && !quick && (
        <div className="px-4 mt-6 mb-4"><button type="button" className="btn btn-tonal w-full" onClick={() => setFinishing(true)}><Icon name="taskAlt" />{tr('Finish job…')}</button></div>
      )}
      <FinishJob job={j} open={finishing} onClose={() => setFinishing(false)} onFinished={() => {}} />
      <CopyJobDialog open={copying} job={j} onClose={() => setCopying(false)} onCopied={(nid) => { setCopying(false); navigate(`/jobs/${nid}`) }} />
    </>
  )
}

function JobCover({ p, jobId, label, count }: { p: Photo; jobId: string; label: string; count: number }) {
  const url = usePhotoUrl(p.id)
  return (
    <Link to={`/jobs/${jobId}/photos/${p.id}`} className="block relative mx-4 mb-3 h-[180px] rounded-lg overflow-hidden bg-base-300">
      {url && <img src={url} alt={p.caption || label} className="absolute inset-0 w-full h-full object-cover" />}
      <span className="photo-chip absolute left-2 bottom-2">{label} · {tr('{n} photos', { n: count })}</span>
    </Link>
  )
}
