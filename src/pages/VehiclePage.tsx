import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { dayOf, db, today, type Flag, type Job, type Vehicle } from '../db'
import { useEditMode } from '../components/EditBar'
import { FinishJob } from '../components/FinishJob'
import { openForm } from '../components/FormSheet'
import { Icon } from '../components/Icon'
import { saveWithUndo, showToast } from '../components/inplace'
import { MenuButton } from '../components/MenuButton'
import { AddButton, flagWhen, MarkedPhoto, NoteBody, PageHead } from '../components/note'
import { NoteBox } from '../components/NoteBox'
import { PartsTab } from '../components/PartsTab'
import { PageTabs, usePageTab } from '../components/PageTabs'
import { Pencil, Tap } from '../components/Tap'
import { openReminder } from '../components/ReminderSheet'
import { StatusTag } from '../components/StatusTag'
import { VehicleDetails } from '../components/VehicleDetails'
import { MilesSheet, mileageText, NewProjectSheet } from '../components/VehicleForms'
import { useOpenRow, WorkSheet } from './HistoryPage'
import { noClickAfterDrag } from '../lib/dragClick'
import { dueColour, dueTone, dueWords } from '../lib/dueColour'
import { flagTitle, openFlags, sortFlag } from '../lib/flags'
import { completeNow } from '../lib/jobEnd'
import { nextStepInfo } from '../lib/jobStages'
import { loadHistory, type HistoryRow } from '../lib/history'
import { saveMyOrder, sortProjects, startMyOrder, statusOf, useProjectSort, type ProjectSort } from '../lib/order'
import { useBack } from '../lib/backStack'
import { byEngine, lastTime, loadDue, remindersForJob, type Due, type Reminder } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { bySoonest, mainDue, repeats, type MainKey } from '../lib/vehicleLines'
import { laidUpAs, roadOf, roadOptions, roadOptionsFor, type Road } from '../lib/vehicles'
import { midSentence, pausedLine } from '../lib/waiting'
import { vehicleCurrency } from '../lib/currency'
import { moneyOf, num, shortDayFmt, tr } from '../i18n'

export { waitingWhy } from '../lib/waiting'

/**
 * One vehicle (PAGE-RULES 3 and 15): the header and four tabs. Overview has what needs you, Service what comes round and what was done,
 * Parts what it takes, Details the figures and what it is. Each thing is changed in one place only.
 */
type DueItem = { r: Reminder; due: Due }
const tabs = ['overview', 'service', 'parts', 'details'] as const
const sorts: { value: ProjectSort; label: string; hint: string }[] = [
  { value: 'status', label: tr('Status'), hint: tr('in progress first') }, { value: 'changed', label: tr('Last edited'), hint: tr('newest first') },
  { value: 'added', label: tr('Date added'), hint: tr('newest first') }, { value: 'mine', label: tr('My order'), hint: tr('drag to move') },
]
const SHOW_DONE = 5

export function VehiclePage() {
  const { id = '' } = useParams()
  const [tab, setTab] = usePageTab(tabs)
  const [miles, setMiles] = useState(false)
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const edit = useEditMode()
  const data = useLiveQuery(async () => {
    const v = await db.vehicles.get(id)
    if (!v) return { v: null }
    await db.mileage.count()
    const [flags, jobs, due, history] = await Promise.all([openFlags(id), db.jobs.where('vehicleId').equals(id).toArray(), loadDue(id), loadHistory(id)])
    return { v, flags, jobs, any: history.rows.length > 0, past: history.rows.filter((r) => r.kind !== 'miles' && r.kind !== 'cost'), due: due.filter((x) => x.r.kind !== 'mileage') }
  }, [id])
  if (!data) return null
  if (!data.v) return <PageHead title={tr('Vehicle not found')} back="/" />
  const { v, flags, jobs, due, past, any } = data
  // Selecting takes the whole page, as in Inventory.
  if (tab === 'parts' && picked) return <NoteBody><PartsTab v={v} picked={picked} setPicked={setPicked} /></NoteBody>
  return (
    <>
      <VehicleHead v={v}
        sub={mileageText(v) ? [mileageText(v), v.mileageAt && shortDayFmt(dayOf(v.mileageAt))].filter(Boolean).join(', ') : v.unit === 'km' ? tr('No km yet') : tr('No miles yet')}
        action={<AddButton onClick={() => setMiles(true)}>{tr('Mileage')}</AddButton>} />
      <PageTabs label={v.nickname} value={tab} onChange={setTab} tabs={[{ value: 'overview', label: tr('Overview') }, { value: 'service', label: tr('Service') }, { value: 'parts', label: tr('Parts') }, { value: 'details', label: tr('Details') }]} />
      <NoteBody>
        {tab === 'overview' && <Overview v={v} flags={flags} jobs={jobs} due={due} />}
        {tab === 'service' && <Service v={v} due={due} past={past} any={any} />}
        {tab === 'parts' && <PartsTab v={v} picked={null} setPicked={setPicked} />}
        {tab === 'details' && <VehicleDetails v={v} edit={edit} />}
      </NoteBody>
      <MilesSheet v={v} open={miles} onClose={() => setMiles(false)} />
    </>
  )
}

/** Always two lines: the plate stands beside the name, or, when it doesn't fit there, in front of the miles under it. */
function VehicleHead({ v, sub, action }: { v: Vehicle; sub?: string; action: ReactNode }) {
  const goBack = useBack('/')
  const all = useRef<HTMLDivElement>(null), name = useRef<HTMLSpanElement>(null), [beside, setBeside] = useState(true)
  useLayoutEffect(() => {
    const box = all.current!
    const look = () => {
      const plate = box.querySelector<HTMLElement>('.plate')?.offsetWidth ?? 0, button = box.querySelector<HTMLElement>('.add-btn')?.offsetWidth ?? 0
      setBeside(!plate || name.current!.offsetWidth + 10 + plate + 12 + button <= box.clientWidth)
    }
    const watch = new ResizeObserver(look)
    look(); watch.observe(box); watch.observe(name.current!)
    return () => watch.disconnect()
  }, [v.nickname, v.reg])
  const plate = v.reg && <span className="plate plate-s font-sans shrink-0">{v.reg}</span>
  // A long name is set smaller, as on a project.
  const size = v.nickname.length > 24 ? 'text-[20px]' : 'text-[26px] max-[359px]:text-[22px]'
  const title = <h1 className={`flex-1 min-w-0 flex items-center gap-2.5 ${size} leading-tight`}><span className="min-w-0 break-words">{v.nickname}</span>{beside && plate}</h1>
  return (
    <header className="flex items-start gap-1 px-4 pt-[calc(14px+env(safe-area-inset-top))] pb-2 min-h-16">
      <a href="#/" onClick={(e) => { e.preventDefault(); goBack() }} aria-label={tr('Back')} className="w-11 h-11 -ms-2 shrink-0 flex items-center justify-center"><Icon name="arrowBack" /></a>
      <div ref={all} className={`relative flex-1 min-w-0 ${beside ? 'flex items-start gap-3 [&>div]:pt-1.5' : 'pt-1.5'}`}>
        {/* Only there to be measured: clipped, or a long name would make the page wider than the screen. */}
        <span aria-hidden className="absolute inset-0 overflow-clip invisible"><span ref={name} className={`inline-block whitespace-nowrap font-display font-bold ${size}`}>{v.nickname}</span></span>
        {beside ? <><div className="flex-1 min-w-0">{title}{sub && <p className="text-sm text-muted">{sub}</p>}</div>{action}</>
          : <><div className="flex items-start gap-3 [&>.add-btn]:-mt-1.5">{title}{action}</div><p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-sm text-muted">{plate}{sub}</p></>}
      </div>
    </header>
  )
}

const Head = ({ title, n, children }: { title: string; n?: number; children?: ReactNode }) => (
  <div className="flex items-center gap-2 min-h-11"><h2 className="flex-1 min-w-0 text-[19px] leading-tight">{title}{!!n && <> <span className="tabular">{n}</span></>}</h2>{children}</div>
)
const None = ({ children }: { children: string }) => <p className="text-muted pb-1">{children}</p>

// ---------- Overview ----------
function Overview({ v, flags, jobs, due }: { v: Vehicle; flags: Flag[]; jobs: Job[]; due: DueItem[] }) {
  const nav = useNavigate()
  const [adding, setAdding] = useState(false), [finishing, setFinishing] = useState<Job | null>(null)
  const [sort, setSort] = useProjectSort()
  const list = sortProjects(jobs, sort), sortName = sorts.find((x) => x.value === sort)!.label

  async function tick(j: Job) {
    // Anything left to look at (steps, items, a reminder to restart) asks first. Only a bare project completes at once.
    if (j.steps.some((s) => !s.done) || j.parts.length || (await remindersForJob(j)).length) { setFinishing(j); return }
    showToast(tr('{x} is done', { x: j.title }), await completeNow(j))
  }
  async function road(s: Road) {
    await saveWithUndo(db.vehicles, v.id, { laidUp: laidUpAs(s, v.laidUp?.since ?? today()) }, roadOptions.find((x) => x.value === s)!.label)
    void syncNotifications()
  }
  const addMain: Record<MainKey, Record<string, string>> = { mot: { kind: 'mot' }, tax: { kind: 'tax' }, oil: { kind: 'service', title: tr('Oil change') } }
  return <>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-[359px]:gap-x-2">
      <MenuButton<Road> label={tr('Status')} value={roadOf(v)} options={roadOptionsFor(v.kind)} onPick={(s) => void road(s)} />
      <span className={`flex-1 min-w-min max-w-full break-words ${(v.owner ?? '').length >= 14 ? 'order-last basis-full' : (v.owner ?? '').length > 5 ? 'max-[359px]:order-last max-[359px]:basis-full' : ''}`}>{v.owner || tr('Mine')}</span>
      <Link to={`/spending?vehicle=${v.id}`} className="link-btn shrink-0 ms-auto max-[359px]:!text-[14px]">{tr('Spending')}</Link>
    </div>
    <div className="due-boxes mt-2.5">{mainDue(v, due).map((m) => (
      <button key={m.key} type="button" className={`due-box !justify-start ${dueColour[m.tone].border}`} onClick={() => (m.item ? openReminder(m.item.r.id) : openForm({ kind: 'reminder', q: { vehicle: v.id, ...addMain[m.key] } }))}>
        <span className={`flex items-center gap-1.5 text-[13px] font-semibold ${dueColour[m.tone].text}`}><Icon name={m.unset ? 'add' : m.noDate ? 'event' : dueColour[m.tone].icon} size={14} />{m.label}</span>
        <span className="text-sm break-words">{m.words}</span>
      </button>
    ))}</div>
    <div className="mt-2.5"><NoteBox value={v.notes} onSave={(text) => saveWithUndo(db.vehicles, v.id, { notes: text || undefined }, tr('Saved'))} /></div>

    <section className="mt-3">
      <Head title={tr('Issues')} n={flags.length}><AddButton onClick={() => nav(`/garage/${v.id}/forget/new`)}>{tr('Issue')}</AddButton></Head>
      {flags.length ? <>
        <ul>{flags.map((f) => <FlagLine key={f.id} f={f} vehicleId={v.id} />)}</ul>
        <p className="text-sm text-muted pt-2">{tr('Start fixing one and it moves to Projects.')}</p>
      </> : <None>{tr('No issues')}</None>}
    </section>

    <section className="mt-3">
      <Head title={tr('Projects')} n={list.length}>
        {list.length > 1 && <MenuButton<ProjectSort> className="add-btn !text-muted" label={`${tr('Sort projects')}: ${sortName}`} value={sort} options={sorts} onPick={(x) => void (x === 'mine' ? startMyOrder() : Promise.resolve()).then(() => setSort(x))}><Icon name="swapVert" size={18} />{sortName}</MenuButton>}
        <AddButton onClick={() => setAdding(true)}>{tr('Project')}</AddButton>
      </Head>
      {list.length ? <ProjectLines jobs={list} all={list} drag={sort === 'mine'} onTick={(j) => void tick(j)} /> : <None>{tr('No projects yet')}</None>}
    </section>

    <NewProjectSheet vehicleId={v.id} open={adding} onClose={() => setAdding(false)} onAdded={(x) => nav(`/jobs/${x}`)} />
    {finishing && <FinishJob job={finishing} open onClose={() => setFinishing(null)} />}
  </>
}

const flagTone: Record<Flag['when'], string> = { soon: 'text-error', next: 'text-warning', someday: 'text-muted' }
/** The square tick = fixed. The rest of the line opens the issue. */
function FlagLine({ f, vehicleId }: { f: Flag; vehicleId: string }) {
  const photo = useLiveQuery(() => (f.photoId ? db.photos.get(f.photoId) : undefined), [f.photoId])
  return (
    <li className="note-line flex items-center gap-1.5">
      <button type="button" className="tick-btn" aria-label={tr('Mark {x} as fixed', { x: flagTitle(f) })} onClick={() => void sortFlag(f)}><span className="tick" /></button>
      <Tap to={`/garage/${vehicleId}/forget/${f.id}`} className="flex-1 min-w-0 flex items-center gap-2.5 py-2 min-h-16">
        {photo ? <MarkedPhoto p={photo} className="w-12 h-12 shrink-0" /> : <span className={`line-pic ${flagTone[f.when]}`}><Icon name="flag" size={22} /></span>}
        <span className="flex-1 min-w-0">
          <span className="block leading-snug break-words font-medium">{flagTitle(f)}</span>
          <span className={`flex items-center gap-1.5 text-sm font-semibold ${flagTone[f.when]}`}><Icon name="flag" size={15} />{flagWhen[f.when]}</span>
        </span>
        <Icon name="chevron" size={20} className="text-muted" />
      </Tap>
    </li>
  )
}

/** In My order, hold a project's tick box to drag it (its words can be selected). */
function ProjectLines({ jobs, all, drag, onTick }: { jobs: Job[]; all: Job[]; drag: boolean; onTick: (j: Job) => void }) {
  const key = all.map((j) => j.id).join()
  // The new order shows at once, before the database has caught up.
  const [moved, setMoved] = useState<{ from: string; ids: string[] } | null>(null)
  const byId = new Map(jobs.map((j) => [j.id, j]))
  const order = moved?.from === key ? moved.ids : jobs.map((j) => j.id)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )
  function drop({ active, over }: DragEndEvent) {
    noClickAfterDrag()
    if (!over || over.id === active.id) return
    const ids = arrayMove(order, order.indexOf(String(active.id)), order.indexOf(String(over.id)))
    setMoved({ from: key, ids })
    void saveMyOrder([...ids, ...all.map((j) => j.id).filter((x) => !ids.includes(x))]).then((undo) => { setMoved(null); showToast(tr('Moved'), undo) })
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop} onDragCancel={noClickAfterDrag}>
      <SortableContext items={order} strategy={verticalListSortingStrategy} disabled={!drag}>
        <ul>{order.map((id) => byId.get(id)).map((j) => j && <ProjectLine key={j.id} j={j} onTick={() => onTick(j)} />)}</ul>
      </SortableContext>
    </DndContext>
  )
}

/** "2 of 5, grind the left sill". Paused: "1 of 4, paused: too cold, back 1 Mar". */
function projectSub(j: Job): string {
  const n = j.steps.length ? tr('{done} of {n}', { done: j.steps.filter((s) => s.done).length, n: j.steps.length }) : ''
  const next = nextStepInfo(j)?.step.text
  if (statusOf(j) !== 'paused') return [n, next && midSentence(next)].filter(Boolean).join(', ')
  const why = pausedLine(j)
  return [n, why && (n ? tr('paused: {x}', { x: why }) : tr('Paused: {x}', { x: why }))].filter(Boolean).join(', ')
}

function ProjectLine({ j, onTick }: { j: Job; onTick: () => void }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: j.id })
  const first = j.log?.find((e) => e.photoId)?.photoId, photo = useLiveQuery(() => (first ? db.photos.get(first) : undefined), [first])
  const paused = statusOf(j) === 'paused', sub = projectSub(j)
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={`note-line flex items-center gap-1.5 ${isDragging ? 'relative z-10 bg-base-200 rounded-[10px]' : ''}`}>
      <button type="button" {...listeners} className="tick-btn select-none [-webkit-touch-callout:none]" aria-label={tr('Mark {x} as done', { x: j.title })} onClick={onTick}><span className="tick" /></button>
      <Tap to={`/jobs/${j.id}`} className="flex-1 min-w-0 flex items-center gap-2.5 py-2 min-h-16">
        {photo ? <MarkedPhoto p={photo} className="w-12 h-12 shrink-0" /> : <span className="line-pic text-muted"><Icon name="build" size={21} /></span>}
        <span className="flex-1 min-w-0">
          <span className="block leading-snug break-words font-medium">{j.title}</span>
          {sub && <span className={`block text-sm leading-snug break-words ${paused ? 'paused-text' : 'text-muted'}`}>{sub}</span>}
          {/* A small phone has no room for it beside the words. */}
          <span className="min-[360px]:hidden flex mt-1.5"><StatusTag job={j} /></span>
        </span>
      </Tap>
      <span className="max-[359px]:hidden"><StatusTag job={j} /></span>
    </li>
  )
}

// ---------- Service ----------
function Service({ v, due, past, any }: { v: Vehicle; due: DueItem[]; past: HistoryRow[]; any: boolean }) {
  const [adding, setAdding] = useState(false), [showOff, setShowOff] = useState(false)
  /** "Last 20 May, 63,700", or how it comes back when it was never done. */
  const second = (r: Reminder) => {
    if (byEngine(r, v)) return tr('By this engine')
    const last = lastTime(r)
    return last ? tr('Last {x}', { x: [shortDayFmt(last.at), last.reading != null && num(last.reading)].filter(Boolean).join(', ') }) : repeats(r, v)
  }
  const list = bySoonest(v, due), on = list.filter((x) => !x.r.off), off = list.filter((x) => x.r.off)
  const line = ({ r, due: d }: DueItem) => {
    const c = dueColour[dueTone(r, d, v)], noDate = d.state === 'unknown'
    return (
      <li key={r.id} className="note-line flex items-center gap-2.5 min-h-[53px] py-1">
        <Icon name={noDate ? 'event' : c.icon} size={20} className={`shrink-0 ${c.text}`} />
        <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3">
          <span className="grow shrink basis-32 min-w-0"><span className="block leading-snug break-words font-medium">{r.title}</span><span className="block text-sm leading-snug text-muted">{second(r)}</span></span>
          <span className={`text-[15px] tabular ${c.text}`}>{noDate ? tr('Add a date (due)') : dueWords(d, v)}</span>
        </span>
        <Pencil label={r.title} onClick={() => openReminder(r.id)} />
      </li>
    )
  }
  const [openRow, record] = useOpenRow(v)
  const cur = vehicleCurrency(v), lines = past.slice(0, SHOW_DONE), wide = (l: string[]) => `${Math.max(0, ...l.map((x) => x.length))}ch`
  const miles = wide(lines.map((r) => (r.reading != null ? num(r.reading) : ''))), costs = wide(lines.map((r) => (r.cost != null ? moneyOf(r.cost, cur) : '')))
  const long = lines.some((r) => /\d{4}$/.test(shortDayFmt(r.day)))
  return <>
    <div className="-mt-2.5"><Head title={tr('Coming up')}><AddButton onClick={() => openForm({ kind: 'reminder', q: { vehicle: v.id } })}>{tr('Reminder')}</AddButton></Head></div>
    {due.length === 0 && <None>{tr('No reminders yet')}</None>}
    <ul>{on.map((x) => line(x))}</ul>
    {off.length > 0 && <>
      <button type="button" className="link-btn !text-muted" aria-expanded={showOff} onClick={() => setShowOff(!showOff)}>{tr('Off, {n}', { n: off.length })}<Icon name="chevron" size={18} className={showOff ? '-rotate-90' : 'rotate-90'} /></button>
      {showOff && <ul>{off.map((x) => line(x))}</ul>}
    </>}
    <section className="mt-3">
      <Head title={tr('History')}>
        {any && <Link to={`/garage/${v.id}/history`} className="add-btn">{tr('See all')}</Link>}
        <AddButton onClick={() => setAdding(true)}>{tr('Record')}</AddButton>
      </Head>
      {past.length === 0 && <None>{tr('No records yet')}</None>}
      <ul>{lines.map((r) => (
        <li key={r.key}><Tap onClick={() => openRow(r)} className="note-line w-full flex items-baseline gap-2.5 py-3 text-start">
          <span className={`${long ? 'w-22' : 'w-13'} shrink-0 whitespace-nowrap text-sm text-muted`}>{shortDayFmt(r.day)}</span>
          <span className="flex-1 min-w-0 leading-snug break-words">{r.title}</span>
          <span className="shrink-0 text-end text-sm text-muted tabular" style={{ minWidth: miles }}>{r.reading != null ? num(r.reading) : ''}</span>
          <span className="shrink-0 text-end text-[15px] tabular" style={{ minWidth: costs }}>{r.cost != null ? moneyOf(r.cost, cur) : ''}</span>
        </Tap></li>
      ))}</ul>
    </section>
    {record}
    <WorkSheet v={v} open={adding} onClose={() => setAdding(false)} />
  </>
}
