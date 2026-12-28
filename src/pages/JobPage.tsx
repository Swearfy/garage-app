import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, now, type ExtraSpend, type Job, type MileageEntry, type Photo, type Step, type Tool, type Vehicle, dayOf, gbp } from '../db'
import { doneReadingOf, workReadings } from '../lib/history'
import { Bar } from '../components/Bar'
import { DatePickerSheet } from '../components/DatePicker'
import { EditBar, useEditMode } from '../components/EditBar'
import { Tile, Tiles } from '../components/Facts'
import { FinishJob } from '../components/FinishJob'
import { GrowBox } from '../components/GrowBox'
import { Icon } from '../components/Icon'
import { saveWithUndo, showToast } from '../components/inplace'
import { NoteBox } from '../components/NoteBox'
import { AddButton, FormField, MarkedPhoto, NoteBody, PageHead } from '../components/note'
import { LongTitle } from '../components/LongTitle'
import { PageTabs, usePageTab } from '../components/PageTabs'
import { AddItemPage, Head, ProjectItems, toBuy } from '../components/ProjectItems'
import { EntryLine, photoName, photoPath, PhotoInput, ProjectSteps, type StepActions } from '../components/ProjectSteps'
import { LinkSheet, MoveIntoSheet, PauseSheet, type LinkTarget } from '../components/ProjectSheets'
import { StatusTag } from '../components/StatusTag'
import { Pencil, Tap } from '../components/Tap'
import { keepStep } from '../lib/bin'
import { moneyIn, vehicleCurrency } from '../lib/currency'
import { fixFlag, flagOfStep, reopenFlag } from '../lib/flags'
import { deleteProject, doAgain, reopenProject, timesDone } from '../lib/jobEnd'
import { addPhotos, addSketch, editorPath, moveIntoProject, savedFor } from '../lib/jobLog'
import { allStagesDone, nextStepInfo, stageGroups } from '../lib/jobStages'
import { landing, useReturn } from '../lib/backStack'
import { moveJob, statusOf, useProjectSort } from '../lib/order'
import { todayDay } from '../lib/reminders'
import { jobSpent, needsOf, plannedOf, purchasesOf, purchasesText, stockPlan, type Need } from '../lib/stuff'
import { fmtDate, shortDayFmt, num, tr } from '../i18n'

/**
 * A project (PAGE-RULES 5): name, status, and four tabs. Overview says where it stands, Steps, Items and Photos hold
 * the work. A completed one starts with when it was done, and has no Overview.
 */
const HIDE = 'garage.ui.project.hidePictures'
const TABS = ['overview', 'steps', 'items', 'photos'] as const
type Tab = (typeof TABS)[number]
const longDay = (d: string) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' })

interface Data { j: Job; miles: MileageEntry[]; photos: Photo[]; vehicles: Vehicle[]; costs: ExtraSpend[]; tools: Tool[]; jobs: Job[]; isWork: (m: MileageEntry) => boolean }

export function JobPage() {
  const { id = '' } = useParams()
  const adding = useSearchParams()[0].get('add') === 'item'
  const data = useLiveQuery(async () => {
    const j = await db.jobs.get(id)
    if (!j) return { j: null }
    const [miles, photos, vehicles, costs, tools, jobs, reminders] = await Promise.all([db.mileage.where('vehicleId').equals(j.vehicleId ?? '').sortBy('at'), db.photos.filter((p) => p.jobId === id).sortBy('createdAt'), db.vehicles.toArray(), db.spends.toArray(), db.tools.toArray(), db.jobs.toArray(), db.reminders.where('vehicleId').equals(j.vehicleId ?? '').toArray()])
    return { j, miles, photos, vehicles, costs, tools, jobs, isWork: workReadings(jobs, reminders) }
  }, [id])
  if (!data) return null
  if (!data.j) return <PageHead title={tr('Project not found')} back="/" />
  const needs = needsOf(data.j, data.tools, stockPlan(data.jobs, data.tools, data.vehicles))
  if (adding) return <AddItemPage j={data.j} tools={data.tools} needs={needs} jobs={data.jobs} vehicles={data.vehicles} />
  return <ProjectView key={id} {...data} needs={needs} />
}

function ProjectView({ j, miles, photos, vehicles, costs, jobs, isWork, needs }: Data & { needs: Need[] }) {
  const navigate = useNavigate(), goTo = useReturn()
  const params = useSearchParams()[0]
  const [hide, setHide] = useState(() => localStorage.getItem(HIDE) === '1')
  const [open, setOpen] = useState<'pause' | 'finish' | 'into' | null>(null)
  const [link, setLink] = useState<LinkTarget | null>(null)
  const edit = useEditMode()

  const over = statusOf(j) === 'done', paused = statusOf(j) === 'paused'
  const vehicle = vehicles.find((v) => v.id === j.vehicleId)
  const cur = vehicleCurrency(vehicle)
  const cash = (n: number) => (Number.isInteger(n) ? moneyIn(n, cur).replace(/[.,]00(?!\d)/, '') : moneyIn(n, cur))
  const links = (j.log ?? []).filter((e) => !e.photoId)
  const empty = !j.steps.length && !j.stages?.length && !needs.length && !photos.length && !links.length
  const done = j.steps.filter((s) => s.done).length, need = over ? [] : toBuy(needs)

  // From search and from links: the step (or what is on no step) or the section to show.
  const target = params.get('step') ?? undefined, section = params.get('section') ?? undefined
  const tabs = over ? TABS.slice(1) : TABS
  // A completed one opens on the first tab with something on it.
  const first: Tab = !over ? 'overview' : j.steps.length || j.stages?.length ? 'steps' : needs.length ? 'items' : photos.length ? 'photos' : 'steps'
  const [tab, setTab] = usePageTab<Tab>(tabs, target === 'none' ? 'photos' : target || section ? 'steps' : first, ['step', 'section'])
  // A new project opens on Steps, and stays there while the first ones are typed.
  const fresh = useRef(empty && !over && !params.get('tab'))
  useEffect(() => { if (fresh.current) { fresh.current = false; setTab('steps') } })
  const [saved] = useState(landing.step)
  const [focusId, setFocusId] = useState(target ?? saved)
  // Back from drawing on a photo: the step it belongs to.
  useEffect(() => {
    if (!saved) return
    landing.step = undefined
    const t = setTimeout(() => document.getElementById(`step-${saved}`)?.scrollIntoView({ block: 'center' }), 200), u = setTimeout(() => setFocusId(undefined), 2200)
    return () => { clearTimeout(t); clearTimeout(u) }
  }, [saved])
  useEffect(() => {
    if (!target || target === 'none') return
    setFocusId(target)
    const t = setTimeout(() => document.getElementById(`step-${target}`)?.scrollIntoView({ block: 'center' }), 200)
    const u = setTimeout(() => setFocusId(undefined), 2200)
    return () => { clearTimeout(t); clearTimeout(u) }
  }, [target])

  const save = (patch: Partial<Job>, said: string) => saveWithUndo(db.jobs, j.id, patch, said)
  async function tick(s: Step) {
    const on = !s.done, was = (await db.jobs.get(j.id))!, status = statusOf(was)
    await db.jobs.update(j.id, {
      steps: was.steps.map((x) => (x.id === s.id ? { ...x, done: on } : x)),
      // The first tick means it has been started.
      ...(on && (status === 'next' || status === 'later') ? { status: 'In progress' as const, quick: undefined } : {}),
      updatedAt: now(),
    })
    // A step that came from an issue fixes it, and opens it again.
    const flag = await flagOfStep(s.id)
    if (flag && !!flag.sortedAt !== on) {
      const undo = on ? await fixFlag(flag) : await reopenFlag(flag)
      showToast(on ? tr('Sorted') : tr('Reopened'), async () => { await undo(); await db.jobs.put(was) })
    }
  }
  /** New photos open straight in the drawing page. Save there comes back to this tab. */
  async function addPictures(files: File[], stepId?: string) {
    const ids = await addPhotos(j, files, stepId)
    await db.jobs.update(j.id, { updatedAt: now() })
    navigate(editorPath(j.id, ids, `/jobs/${j.id}?tab=${tab}`))
  }
  const sketch = async (stepId?: string) => navigate(editorPath(j.id, [await addSketch(j, stepId)], `/jobs/${j.id}?tab=${tab}`))
  const toggleHide = () => { localStorage.setItem(HIDE, hide ? '0' : '1'); setHide(!hide) }

  const act: StepActions = {
    tick: (s) => void tick(s), addPhotos: (f, s) => void addPictures(f, s), sketch: (s) => void sketch(s),
    addLink: (stepId) => setLink({ stepId }), editEntry: (entryId) => setLink({ entryId }),
    saveStep: (s) => {
      const was = j.steps.find((x) => x.id === s.id)
      // Into another section: to the end of it.
      void save({ steps: was?.stageId === s.stageId ? j.steps.map((x) => (x.id === s.id ? s : x)) : [...j.steps.filter((x) => x.id !== s.id), s] }, tr('Saved'))
    },
    // Read again: the last step may not be on screen yet.
    addStep: async (text, stageId) => { const f = (await db.jobs.get(j.id))!; await db.jobs.update(j.id, { steps: [...f.steps, { id: crypto.randomUUID(), text, done: false, stageId }], updatedAt: now() }) },
    removeStep: (s) => void keepStep(j, s).then(() => save({ steps: j.steps.filter((x) => x.id !== s.id) }, tr('Deleted'))),
    move: (steps) => void save({ steps }, tr('Moved')),
    setStages: (stages, said) => save({ stages }, said),
  }

  async function remove() {
    edit.done()
    const { spent, undo } = await deleteProject(j)
    setTimeout(() => goTo(j.vehicleId ? `/garage/${j.vehicleId}` : '/'), 150)
    showToast(spent > 0 ? tr('Deleted. {x} stays in Spending.', { x: gbp(spent) }) : tr('Deleted'), undo)
  }
  async function moveInto(to: Job) {
    setOpen(null); edit.done()
    const undo = await moveIntoProject(j.id, to.id)
    setTimeout(() => navigate(`/jobs/${to.id}`, { replace: true }), 150)
    showToast(tr('Moved into {x}', { x: to.title }), async () => { await undo(); navigate(`/jobs/${j.id}`, { replace: true }) })
  }

  const stepPhotos = j.steps.some((s) => savedFor(j, photos, s.id).some((x) => x.photo))
  const spending = <Link to={`/spending?project=${j.id}`} className="link-btn shrink-0 ms-auto">{tr('Spending')}</Link>

  return (
    <>
      <PageHead back={vehicle ? `/garage/${vehicle.id}` : '/'} title={<LongTitle>{j.title}</LongTitle>} sub={vehicle?.nickname}
        action={!edit.on && <Pencil label={j.title} onClick={edit.start} />} />
      <NoteBody>
        {edit.on ? <EditProject j={j} vehicles={vehicles.filter((v) => !v.archived || v.id === j.vehicleId)} edit={edit} onDelete={() => void remove()} onMoveInto={() => setOpen('into')} />
          : over ? <Completed j={j} miles={miles} isWork={isWork} jobs={jobs} costs={costs} km={vehicle?.unit === 'km'} cash={cash} spending={spending} />
          : <div className="flex flex-wrap items-center gap-4 max-[359px]:gap-2 max-[359px]:[&>.pick-btn]:px-2.5 [&>.pick-btn]:shrink-0">
            <StatusTag job={j} big />
            <span className="flex-1 -me-4 max-[359px]:-me-2" />
            {tab === 'steps' && stepPhotos && <button type="button" aria-pressed={!hide} aria-label={tr('Photos under the steps')} className={`shrink-0 w-11 h-11 rounded-[10px] border flex items-center justify-center ${hide ? 'border-neutral text-muted' : 'border-primary bg-base-300 text-primary'}`} onClick={toggleHide}><Icon name="image" size={20} /></button>}
            {spending}
          </div>}
        {paused && !edit.on && <div className="flex items-center gap-2 mt-2.5">
          <p className="flex-1 min-w-0 text-[15px] leading-snug break-words">{pausedLine(j)}{j.askAt && <span className={`block ${j.askAt <= todayDay() ? 'text-warning' : 'text-muted'}`}>{j.askAt <= todayDay() ? tr('Reminder was {date}', { date: shortDayFmt(j.askAt) }) : tr('Reminder {date}', { date: shortDayFmt(j.askAt) })}</span>}</p>
          <Pencil label={tr('Paused')} onClick={() => setOpen('pause')} />
        </div>}

        <div className={`-mx-4 ${over ? 'mt-3' : 'mt-1'}`}><PageTabs<Tab> label={tr('Project')} value={tab} onChange={setTab} disabled={edit.on} tabs={tabs.map((value) => ({ value, ...{
          overview: { label: tr('Overview') },
          steps: { label: tr('Steps'), count: j.steps.length ? `${done}/${j.steps.length}` : undefined },
          items: { label: tr('Items'), count: (over ? needs.length : need.length) || undefined },
          photos: { label: tr('Photos'), count: photos.length || undefined },
        }[value] }))} /></div>

        <div role="tabpanel" aria-labelledby={`tab-${tab}`} inert={edit.on} className={`pb-6 ${tab === 'overview' ? '' : '-mt-2.5'} ${edit.on ? 'opacity-50' : ''}`}>
          {tab === 'overview' && <Overview {...{ j, photos, needs, need, costs, cash }} onTick={(s) => void tick(s)} onPhotos={(f, s) => void addPictures(f, s)} onFinish={() => setOpen('finish')} />}
          {tab === 'steps' && <div>
            {over && !j.steps.length && !j.stages?.length && <p className="text-muted py-2">{tr('No steps')}</p>}
            {empty && !over && <p className="text-muted py-2">{tr('Nothing here yet. Add the first step, or an item you need.')}</p>}
            <ProjectSteps j={j} photos={photos} show={!hide} currentId={over ? undefined : nextStepInfo(j)?.step.id} focusId={focusId} section={section} act={act} over={over} />
            {!over && allStagesDone(j) && <button type="button" className="btn btn-primary w-full !rounded-[10px] mt-4" onClick={() => setOpen('finish')}>{tr('Complete project')}</button>}
          </div>}
          {tab === 'items' && <ProjectItems j={j} needs={needs} jobs={jobs} costs={costs} over={over} cash={cash} />}
          {tab === 'photos' && <Photos j={j} photos={photos} onPhotos={(f) => void addPictures(f)} onSketch={() => void sketch()} onLink={setLink} />}
        </div>
      </NoteBody>

      <LinkSheet j={j} target={link} onClose={() => setLink(null)} />
      <PauseSheet j={j} open={open === 'pause'} onClose={() => setOpen(null)} />
      <MoveIntoSheet j={j} jobs={jobs} vehicles={vehicles} open={open === 'into'} onClose={() => setOpen(null)} onPick={(x) => void moveInto(x)} />
      <FinishJob job={j} open={open === 'finish'} onClose={() => setOpen(null)} />
    </>
  )
}

/** "Paused since 14 Dec 2026: too cold". */
function pausedLine(j: Job): ReactNode {
  const why = j.status === 'Sent to a shop' ? (j.doneBy ? tr('At {x}', { x: j.doneBy }) : tr('At a garage')) : j.status === 'Paused' ? j.pausedReason : tr('Needs tools or parts')
  const since = j.pausedAt ? tr('Paused since {date}', { date: shortDayFmt(j.pausedAt) }) : tr('Paused')
  return why ? `${since}: ${why}` : since
}

const card = 'rounded-xl bg-base-200 px-3.5'

/** P0: the note, what comes next, how far it is, the money and the last photos. */
function Overview({ j, photos, needs, need, costs, cash, onTick, onPhotos, onFinish }: { j: Job; photos: Photo[]; needs: Need[]; need: Need[]; costs: ExtraSpend[]; cash: (n: number) => string; onTick: (s: Step) => void; onPhotos: (f: File[], stepId: string) => void; onFinish: () => void }) {
  const navigate = useNavigate(), go = (q: string) => navigate(`/jobs/${j.id}?${q}`, { replace: true })
  const next = nextStepInfo(j), groups = stageGroups(j).filter((g) => g.steps.length)
  const done = j.steps.filter((s) => s.done).length, owned = needs.length - need.length, all = j.steps.length + needs.length
  const percent = all ? Math.floor(((done + owned) / all) * 100) : 0
  const said = [j.steps.length ? tr('{done} of {n} steps done', { done, n: j.steps.length }) : '', needs.length ? tr('{done} of {n} items owned', { done: owned, n: needs.length }) : ''].filter(Boolean).join(', ')
  const spent = jobSpent(j, costs), purchases = purchasesOf(j, costs), planned = plannedOf(need)
  const latest = [...photos].reverse().slice(0, 3)
  return (
    <div className="flex flex-col gap-2">
      <NoteBox value={j.notes} onSave={(notes) => saveWithUndo(db.jobs, j.id, { notes: notes || undefined }, tr('Saved'))} />
      {next ? <section aria-label={tr('Next step')} className="rounded-xl border border-primary px-3.5 pt-2.5 pb-2">
        <h2 className="text-sm font-semibold text-primary">{tr('Next step')}</h2>
        <div className="flex items-center gap-1">
          <button type="button" role="checkbox" aria-checked={false} aria-label={next.step.text} className="shrink-0 w-11 h-12 -ms-[9px] flex items-center justify-center" onClick={() => onTick(next.step)}><span className="tick" /></button>
          <span className="flex-1 min-w-0 py-1"><span className="block font-semibold leading-snug break-words">{next.step.text}</span>{next.stage && <span className="block text-sm text-muted leading-snug">{next.stage.name}</span>}</span>
          <PhotoInput className="-me-2" onFiles={(f) => onPhotos(f, next.step.id)} />
        </div>
      </section> : j.steps.length > 0 ? <section className="rounded-xl border border-success px-3.5 py-3">
        <p className="flex items-center gap-2 font-semibold mb-2.5"><Icon name="check" size={20} className="text-success" />{tr('All steps are done')}</p>
        <button type="button" className="btn btn-primary w-full !rounded-[10px]" onClick={onFinish}>{tr('Complete project')}</button>
      </section> : <button type="button" className={`${card} min-h-12 flex items-center gap-2 text-start text-primary font-semibold`} onClick={() => go('tab=steps')}><Icon name="add" size={20} />{tr('Add the first step')}</button>}
      {all > 0 && <section className={`${card} pt-2.5 ${groups.some((g) => g.stage) ? 'pb-0.5' : 'pb-3'}`}>
        <div className="flex items-baseline gap-3 mb-2"><h2 className="flex-1 text-[17px]">{tr('Progress')}</h2><span className="font-display text-xl font-bold tabular">{percent}%</span></div>
        <Bar part={percent / 100} label={said} />
        <p className="text-sm text-muted mt-1.5">{said}</p>
        {groups.some((g) => g.stage) && <ul className="mt-2">{groups.map((g) => {
          const all = g.done === g.steps.length
          return <li key={g.key} className="border-t border-neutral"><Tap className="min-h-11 flex items-center gap-2.5 py-1.5" onClick={() => go(`tab=steps${g.stage ? `&section=${g.stage.id}` : ''}`)}>
            {all ? <Icon name="check" size={18} className="text-success shrink-0" /> : <span className="shrink-0 w-[14px] h-[14px] m-[2px] rounded-full border-2 border-current text-muted" />}
            <span className="flex-1 min-w-0 break-words leading-snug">{g.stage?.name ?? tr('Other steps')}</span>
            <span className={`text-sm tabular shrink-0 ${all ? 'text-success' : 'text-muted'}`}>{all ? tr('Done') : tr('{done} of {n}', { done: g.done, n: g.steps.length })}</span>
            <Icon name="chevron" size={18} className="text-muted shrink-0" />
          </Tap></li>
        })}</ul>}
      </section>}
      {(need.length > 0 || purchases > 0 || spent > 0) && <Tiles>
        <Tile icon="cart" label={tr('Items to buy')} value={need.length && !planned ? tr('No price yet') : cash(planned)} sub={tr('{n} items', { n: need.length })} onClick={() => go('tab=items')} />
        <Tile icon="check" label={tr('Spent')} value={cash(spent)} sub={purchasesText(j, costs)} onClick={() => navigate(`/spending?project=${j.id}`)} />
      </Tiles>}
      {latest.length > 0 && <section className="mt-1">
        <Head action={<button type="button" className="link-btn" onClick={() => go('tab=photos')}>{tr('See all')}</button>}>{tr('Latest photos')}</Head>
        <ul className="grid grid-cols-3 gap-2 mt-1">{latest.map((p) => <li key={p.id}><Link to={photoPath(j.id, p.id, 'overview')} aria-label={photoName(p)} className="block"><MarkedPhoto p={p} className="w-full aspect-square" /></Link></li>)}</ul>
      </section>}
    </div>
  )
}

/** P3: every photo and sketch, newest first, then the links. */
function Photos({ j, photos, onPhotos, onSketch, onLink }: { j: Job; photos: Photo[]; onPhotos: (f: File[]) => void; onSketch: () => void; onLink: (t: LinkTarget) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const place = (stepId?: string) => j.steps.find((s) => s.id === stepId)?.text ?? tr('Not on a step')
  const stepOf = (p: Photo) => { const id = j.log?.find((e) => e.photoId === p.id)?.stepId; return j.steps.find((s) => s.id === id)?.text }
  const entries = (j.log ?? []).filter((e) => !e.photoId)
  const links = [...entries.filter((e) => e.url), ...entries.filter((e) => !e.url)]
  return (
    <>
      <div className="flex flex-wrap justify-end gap-x-5">
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) onPhotos(f) }} />
        <AddButton onClick={() => file.current?.click()}>{tr('Photo')}</AddButton>
        <AddButton onClick={onSketch}>{tr('Sketch')}</AddButton>
        <AddButton onClick={() => onLink({})}>{tr('Link')}</AddButton>
      </div>
      {!photos.length && <p className="text-muted py-2">{tr('No photos yet')}</p>}
      <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">{[...photos].reverse().map((p) => (
        <li key={p.id} className="min-w-0"><Link to={photoPath(j.id, p.id, 'photos')} className="block" aria-label={photoName(p, stepOf(p))}>
          <MarkedPhoto p={p} className="w-full h-28 sm:h-40" />
          <span className="mt-1.5 text-[15px] font-semibold leading-snug break-words line-clamp-2">{photoName(p, stepOf(p) ?? tr('Not on a step'))}</span>
          {(p.name || p.caption || p.sketch) && <span className="text-sm text-muted leading-snug break-words line-clamp-2">{stepOf(p) ?? tr('Not on a step')}</span>}
        </Link></li>
      ))}</ul>
      {links.length > 0 && <section className="mt-5"><Head>{links.some((e) => !e.url) ? tr('Links and notes') : tr('Links')}</Head>
        {links.map((e) => <EntryLine key={e.id} line e={e} sub={place(e.stepId)} onEdit={() => onLink({ entryId: e.id })} />)}
      </section>}
    </>
  )
}

/** P11: the top of the page as boxes. The tabs under it wait. */
function EditProject({ j, vehicles, edit, onDelete, onMoveInto }: { j: Job; vehicles: Vehicle[]; edit: ReturnType<typeof useEditMode>; onDelete: () => void; onMoveInto: () => void }) {
  const [title, setTitle] = useState(j.title), [vid, setVid] = useState(j.vehicleId ?? ''), [start, setStart] = useState(j.startedAt), [picking, setPicking] = useState(false)
  const [sort] = useProjectSort(), open = statusOf(j) !== 'done'
  function save(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    edit.done()
    void saveWithUndo(db.jobs, j.id, { title: title.trim(), vehicleId: vid || undefined, startedAt: start, ...(vid !== (j.vehicleId ?? '') ? { doneReading: undefined } : {}) }, tr('Saved'))
  }
  const move = async (dir: 'up' | 'down') => { const undo = await moveJob(j, dir); if (undo) showToast(tr('Moved'), undo) }
  return (
    <form id="project-edit" onSubmit={save} className={`${card} pt-3 pb-1 mb-2 flex flex-col gap-3`}>
      <FormField label={tr('Name')}><GrowBox className="box-in" value={title} onChange={(e) => { edit.touch(); setTitle(e.target.value) }} /></FormField>
      <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-2.5">
        <FormField label={tr('Vehicle')}><select className="box-in" value={vid} onChange={(e) => { edit.touch(); setVid(e.target.value) }}>
          <option value="">{tr('No vehicle')}</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.nickname}</option>)}
        </select></FormField>
        <div className="min-w-0"><span className="block text-sm text-muted mb-1" aria-hidden="true">{tr('Start (date)')}</span>
          <button type="button" className="box-in !flex items-center gap-2 text-start" aria-label={`${tr('Start (date)')}: ${start ? longDay(start) : tr('Not started')}`} onClick={() => setPicking(true)}><span className={`flex-1 min-w-0 ${start ? '' : 'font-normal text-muted'}`}>{start ? longDay(start) : tr('Not started')}</span><Icon name="event" size={20} className="text-muted shrink-0 max-[359px]:!hidden" /></button>
          <DatePickerSheet open={picking} title={tr('Start (date)')} value={start} max={todayDay()} onPick={(d) => { edit.touch(); setStart(d) }} onClose={() => setPicking(false)} /></div>
      </div>
      {open && <div className="flex flex-wrap gap-x-5">
        <button type="button" className="link-btn" onClick={onMoveInto}>{tr('Move into another project')}<Icon name="chevron" size={18} /></button>
        {sort === 'mine' && <>
          <button type="button" className="link-btn" onClick={() => void move('up')}><Icon name="up" size={20} />{tr('Move up')}</button>
          <button type="button" className="link-btn" onClick={() => void move('down')}><Icon name="down" size={20} />{tr('Move down')}</button>
        </>}
      </div>}
      <button type="button" className="link-btn self-start !text-error" onClick={onDelete}><Icon name="trash" size={20} />{tr('Delete project')}</button>
      <EditBar edit={edit} form="project-edit" disabled={!title.trim()} />
    </form>
  )
}

/** P8: when it was done, and the way back or on to the next time. */
function Completed({ j, miles, isWork, jobs, costs, km, cash, spending }: { j: Job; miles: MileageEntry[]; isWork: Data['isWork']; jobs: Job[]; costs: ExtraSpend[]; km: boolean; cash: (n: number) => string; spending: ReactNode }) {
  const navigate = useNavigate()
  const readingOf = (x: Job) => (x.doneAt && x.vehicleId === j.vehicleId ? doneReadingOf(x, miles, isWork) : undefined)
  const milesText = (n: number) => tr(km ? '{x} km' : '{x} miles', { x: num(n) })
  const reading = readingOf(j), spent = jobSpent(j, costs), times = timesDone(j, jobs)
  const again = async () => {
    const id = await doAgain(j)
    navigate(`/jobs/${id}?tab=${j.steps.length ? 'steps' : 'overview'}`)
    showToast(tr('New project made'), async () => { await db.jobs.delete(id); navigate(`/jobs/${j.id}`, { replace: true }) })
  }
  return (
    <>
      <section className={`rounded-xl border px-3.5 py-3 ${j.status === 'Dropped' ? 'border-neutral' : 'border-success'}`}>
        <div className="flex items-center gap-3">
          <Icon name={j.status === 'Dropped' ? 'close' : 'check'} size={20} className={j.status === 'Dropped' ? 'text-muted' : 'text-success'} />
          <span className="flex-1 min-w-0"><span className="block font-semibold leading-snug">{j.status === 'Dropped' ? tr('Dropped') : j.doneAt ? tr('Completed {date}', { date: longDay(dayOf(j.doneAt)) }) : tr('Completed')}</span>
            <span className="block text-sm text-muted">{[j.doneBy ?? (reading != null ? tr(km ? 'at {x} km' : 'at {x} miles', { x: num(reading) }) : ''), spent ? cash(spent) : ''].filter(Boolean).join(', ')}</span></span>
          {spending}
        </div>
        <div className="grid grid-cols-2 gap-2.5 mt-2.5">
          <button type="button" className="btn btn-primary !rounded-[10px]" onClick={() => void again()}>{tr('Do it again')}</button>
          <button type="button" className="btn choice" onClick={() => void reopenProject(j).then((undo) => showToast(tr('Reopened'), undo))}>{tr('Reopen')}</button>
        </div>
      </section>
      <p className="text-sm text-muted leading-snug mt-2">{tr('Do it again makes a new project with the same steps and items, all unticked. This one stays as it is.')}</p>
      {j.notes && <div className="mt-3"><NoteBox value={j.notes} onSave={(notes) => saveWithUndo(db.jobs, j.id, { notes: notes || undefined }, tr('Saved'))} /></div>}
      {times.length > 1 && <section className="mt-3"><Head>{tr('Every time you did this')}</Head>
        <ul>{times.map((x) => {
          const r = readingOf(x), cost = jobSpent(x, costs), here = x.id === j.id
          const inside = <><Icon name="check" size={18} className="text-success shrink-0" />
            <span className="flex-1 min-w-0"><span className={`block leading-snug ${here ? 'font-semibold' : ''}`}>{x.doneAt ? longDay(dayOf(x.doneAt)) : tr('Completed')}</span>{r != null && <span className="block text-sm text-muted">{milesText(r)}</span>}</span>
            {cost > 0 && <span className="tabular text-[15px]">{cash(cost)}</span>}{here ? <span className="w-5 shrink-0" /> : <Icon name="chevron" size={20} className="text-muted shrink-0" />}</>
          return <li key={x.id} className="note-line">{here ? <div aria-current="page" className="min-h-14 flex items-center gap-3 py-1.5">{inside}</div> : <Tap to={`/jobs/${x.id}`} className="min-h-14 flex items-center gap-3 py-1.5">{inside}</Tap>}</li>
        })}</ul>
      </section>}
    </>
  )
}
