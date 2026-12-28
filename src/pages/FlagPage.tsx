import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, type Flag, type FlagWhen, type Job, type Photo, dayOf } from '../db'
import { useLeaveGuard } from '../components/Discard'
import { DrawEditor, type Draft } from '../components/DrawEditor'
import { EditBar, useEditMode, type EditMode } from '../components/EditBar'
import { GrowBox } from '../components/GrowBox'
import { Icon } from '../components/Icon'
import { saveWithUndo, Sheet, showToast } from '../components/inplace'
import { MenuButton, type MenuOption } from '../components/MenuButton'
import { flagWhen, FormField, MarkedPhoto, NoteRow, PageHead, PickField, SaveBar } from '../components/note'
import { LongTitle } from '../components/LongTitle'
import { Pencil } from '../components/Tap'
import { keepPictureOf } from '../lib/bin'
import { useReturn } from '../lib/backStack'
import { deleteFlag, fixFlag, flagAgain, flagAsProject, flagIsAway, flagTitle, flagToProject, reopenFlag } from '../lib/flags'
import { shrinkImageSized } from '../lib/image'
import { inPageOrder, statusName, statusOf } from '../lib/order'
import { photoIdsOf, photoPatch } from '../lib/photoIds'
import { num, shortDayFmt, tr } from '../i18n'

/**
 * An issue (PAGE-RULES 5, P9 and P10): photos you can draw on, a few words, and when. Once it is there every change saves
 * at once, and it can become a project, a step of one, or be ticked as fixed.
 */
export function FlagPage() {
  const { id = '', flagId = 'new' } = useParams()
  return flagId === 'new' ? <NewIssue vehicleId={id} /> : <Issue key={flagId} vehicleId={id} flagId={flagId} />
}

const whens = (): MenuOption<FlagWhen>[] => [{ value: 'soon', label: flagWhen.soon, icon: 'flag', tint: 'text-error' }, { value: 'next', label: flagWhen.next, icon: 'flag' }, { value: 'someday', label: flagWhen.someday, icon: 'flag' }]
const When = ({ value, onPick }: { value: FlagWhen; onPick: (w: FlagWhen) => void }) => <MenuButton<FlagWhen> label={tr('When')} value={value} options={whens()} onPick={onPick} />

async function storePhoto(file: File): Promise<Photo> {
  const { blob, width, height } = await shrinkImageSized(file)
  const p: Photo = { id: newId(), blob, width, height, marks: [], createdAt: now() }
  await db.photos.add(p)
  return p
}
const draftOf = (p: Photo): Draft => ({ marks: p.marks ?? [], caption: p.caption ?? '', name: '' })
/** The circle is what an issue's photo needs first. */
const readyCircle = () => localStorage.setItem('garage.draw.tool', JSON.stringify('circle'))
const FileInput = ({ label, onFile, camera }: { label?: string; onFile: (f: File) => void; camera?: boolean }) =>
  <input type="file" accept="image/*" aria-label={label} {...(camera ? { capture: 'environment' as const } : {})} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />

/** The big photo, small ones when there are more, and Draw, Change photo, + Photo under them. */
function Photos({ photos, at, setAt, onDraw, onChange, onAdd }: { photos: Photo[]; at: number; setAt: (i: number) => void; onDraw: () => void; onChange: (f: File) => void; onAdd: (f: File) => void }) {
  const link = 'link-btn cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-primary rounded-lg'
  if (!photos.length) return (
    <div className="flex gap-2.5">
      <label className="gdock-btn flex-col cursor-pointer !min-h-24"><Icon name="camera" />{tr('Take a photo')}<FileInput camera onFile={onAdd} /></label>
      <label className="gdock-btn flex-col cursor-pointer !min-h-24"><Icon name="image" />{tr('Choose a photo')}<FileInput onFile={onAdd} /></label>
    </div>
  )
  return (
    <div>
      <button type="button" className="block w-full" aria-label={tr('Draw on the photo')} onClick={onDraw}><MarkedPhoto p={photos[at]} className="w-full h-[230px] sm:h-[360px]" /></button>
      {photos[at].caption && <p className="mt-2 text-[15px] leading-snug break-words">{photos[at].caption}</p>}
      {photos.length > 1 && <ul className="flex flex-wrap gap-2 mt-2">{photos.map((p, i) => <li key={p.id}><button type="button" aria-label={tr('{i} of {n}', { i: i + 1, n: photos.length })} aria-pressed={i === at} className={`block rounded-[10px] ${i === at ? 'outline outline-2 outline-primary' : ''}`} onClick={() => setAt(i)}><MarkedPhoto p={p} className="w-14 h-14" /></button></li>)}</ul>}
      <div className="flex flex-wrap items-center gap-x-5 max-[359px]:gap-x-2 max-[359px]:[&>*:not(:last-child)>.icon]:!hidden mt-1">
        <button type="button" className={link} onClick={onDraw}><Icon name="edit" size={18} />{tr('Draw')}</button>
        <label className={link}><Icon name="camera" size={18} />{tr('Change photo')}<FileInput onFile={onChange} /></label>
        <label className={`${link} ms-auto`}><Icon name="add" size={20} />{tr('Photo')}<FileInput onFile={onAdd} /></label>
      </div>
    </div>
  )
}

/** A new one: any one of photo or words is enough. Photos are stored straight away and dropped again if you leave without saving. */
function NewIssue({ vehicleId }: { vehicleId: string }) {
  const goTo = useReturn(), guard = useLeaveGuard(), back = `/garage/${vehicleId}`
  const v = useLiveQuery(() => db.vehicles.get(vehicleId), [vehicleId])
  const [text, setText] = useState(''), [when, setWhen] = useState<FlagWhen>('soon')
  const [photos, setPhotos] = useState<Photo[]>([]), [at, setAt] = useState(0), [draw, setDraw] = useState<Draft | null>(null)
  const unsaved = useRef(new Set<string>())
  useEffect(() => { const left = unsaved.current; return () => { if (left.size) void db.photos.bulkDelete([...left]) } }, [])
  async function add(file: File, instead: boolean) {
    const p = await storePhoto(file)
    unsaved.current.add(p.id); guard.touch()
    const next = instead ? photos.map((x, i) => (i === at ? p : x)) : [...photos, p]
    setPhotos(next); setAt(next.indexOf(p))
    readyCircle(); setDraw(draftOf(p))   // straight into the drawing
  }
  const empty = !text.trim() && !photos.length
  async function save(e: FormEvent) {
    e.preventDefault()
    if (empty) return
    guard.release()
    const t = now(), f: Flag = { id: newId(), createdAt: t, updatedAt: t, vehicleId, text: text.trim(), when, ...photoPatch(photos.map((p) => p.id)) }
    await db.photos.bulkPut(photos)
    for (const p of photos) unsaved.current.delete(p.id)
    await db.flags.put(f)
    showToast(tr('Saved'), async () => { await db.flags.delete(f.id); await db.photos.bulkDelete(photoIdsOf(f)) })
    goTo(back)
  }
  const photo = photos[at]
  return (
    <>
      <PageHead back={back} title={tr('New issue')} sub={v?.nickname} />
      <form id="flag" onSubmit={(e) => void save(e)} className="px-4 pb-6 flex flex-col gap-4">
        <FormField label={tr("What's wrong?")}><GrowBox className="box" autoFocus value={text} placeholder={tr('e.g. Exhaust bolt might snap')} onChange={(e) => { guard.touch(); setText(e.target.value) }} /></FormField>
        <PickField<FlagWhen> label={tr('When')} value={when} options={whens()} onPick={(x) => { guard.touch(); setWhen(x) }} />
        <Photos photos={photos} at={at} setAt={setAt} onDraw={() => { readyCircle(); setDraw(draftOf(photo)) }} onChange={(f) => void add(f, true)} onAdd={(f) => void add(f, false)} />
      </form>
      <SaveBar form="flag" disabled={empty} back={back} />
      {draw && photo && <DrawEditor photos={[photo]} drafts={{ [photo.id]: draw }} index={0} setIndex={() => {}} setDraft={(_, d) => setDraw(d)}
        onClose={() => setDraw(null)} onSave={() => { setPhotos(photos.map((p) => (p === photo ? { ...p, marks: draw.marks, caption: draw.caption.trim() || undefined } : p))); setDraw(null) }}
        onDelete={() => { setPhotos(photos.filter((p) => p !== photo)); setAt(0); setDraw(null) }} />}
    </>
  )
}

function Issue({ vehicleId, flagId }: { vehicleId: string; flagId: string }) {
  const nav = useNavigate(), goTo = useReturn(), guard = useLeaveGuard(), edit = useEditMode(), back = `/garage/${vehicleId}`
  const data = useLiveQuery(async () => {
    const f = await db.flags.get(flagId)
    return { f, v: await db.vehicles.get(vehicleId), job: f?.jobId ? await db.jobs.get(f.jobId) : undefined, photos: f ? (await db.photos.bulkGet(photoIdsOf(f))).filter((p) => p != null) : [] }
  }, [flagId, vehicleId])
  const [at, setAt] = useState(0), [picking, setPicking] = useState(false), [draw, setDraw] = useState<{ p: Photo; d: Draft } | null>(null)
  const gone = !!data && !data.f
  useEffect(() => { if (gone) goTo(back) }, [gone]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!data?.f) return null
  const { v, job, photos } = data, f = data.f
  const away = flagIsAway(f, job), shown = Math.min(at, Math.max(0, photos.length - 1)), photo = photos[shown]

  /** Saved at once. The photo it replaces goes to Recently deleted. */
  async function add(file: File, instead?: Photo) {
    const p = await storePhoto(file), ids = photos.map((x) => x.id)
    if (instead) { await keepPictureOf('flags', f.id, instead.id, flagTitle(f)); await db.photos.delete(instead.id) }
    const next = instead ? ids.map((x) => (x === instead.id ? p.id : x)) : [...ids, p.id]
    await db.flags.update(f.id, { ...photoPatch(next), updatedAt: now() })
    setAt(next.indexOf(p.id)); readyCircle(); setDraw({ p, d: draftOf(p) })
  }
  async function saveDrawing() {
    const { p, d } = draw!
    setDraw(null); guard.release()
    await db.photos.update(p.id, { marks: d.marks, caption: d.caption.trim() || undefined })
    showToast(tr('Saved'), () => db.photos.put(p))
  }
  async function removePhoto() {
    const { p } = draw!
    setDraw(null); guard.release()
    await keepPictureOf('flags', f.id, p.id, flagTitle(f))
    await db.flags.update(f.id, { ...photoPatch(photos.map((x) => x.id).filter((x) => x !== p.id)), updatedAt: now() })
    await db.photos.delete(p.id); setAt(0)
    showToast(tr('Deleted'), async () => { await db.photos.put(p); await db.flags.put(f) })
  }
  async function start() {
    const { jobId, undo } = await flagAsProject(f)
    nav(`/jobs/${jobId}?tab=${photos.length ? 'overview' : 'steps'}`, { replace: true })
    showToast(tr('Moved to Projects'), async () => { await undo(); nav(`${back}/forget/${f.id}`, { replace: true }) })
  }
  async function addTo(to: Job) {
    setPicking(false)
    showToast(tr('Added to {x}', { x: to.title }), await flagToProject(f, to))
  }
  async function fixed() {
    const undo = await fixFlag(f)
    goTo(back)
    showToast(tr('Sorted'), undo)
  }
  async function again() {
    const { id, undo } = await flagAgain(f)
    nav(`${back}/forget/${id}`, { replace: true })
    showToast(tr('New issue made'), async () => { nav(`${back}/forget/${f.id}`, { replace: true }); await undo() })
  }
  const sub = f.sortedAt ? (f.fixedReading != null ? tr(v?.unit === 'km' ? 'Fixed {date} at {x} km' : 'Fixed {date} at {x} miles', { date: shortDayFmt(dayOf(f.sortedAt)), x: num(f.fixedReading) }) : tr('Fixed {date}', { date: shortDayFmt(dayOf(f.sortedAt)) }))
    : [v?.nickname, tr('added {date}', { date: shortDayFmt(dayOf(f.createdAt)) })].filter(Boolean).join(', ')
  const outline = 'btn choice'
  return (
    <>
      <PageHead back={back} title={<LongTitle>{flagTitle(f)}</LongTitle>} sub={sub} action={!edit.on && <Pencil label={flagTitle(f)} onClick={edit.start} />} />
      <div className="px-4 pb-6 flex flex-col gap-3">
        {edit.on && <Words f={f} edit={edit} onDelete={() => { edit.done(); setTimeout(() => void deleteFlag(f), 150) /* the closing box drops its own history entry first; then the page goes back by itself */ }} />}
        <div inert={edit.on} className={`flex flex-col gap-3 ${edit.on ? 'opacity-50' : ''}`}>
        {!f.sortedAt && !away && <div><When value={f.when} onPick={(when) => void saveWithUndo(db.flags, f.id, { when }, flagWhen[when])} /></div>}
        {away && <Link to={`/jobs/${job!.id}${f.stepId ? `?tab=steps&step=${f.stepId}` : ''}`} className="rounded-xl bg-base-200 px-3.5 min-h-14 flex items-center gap-3 py-2">
          <Icon name="checklist" size={20} className="text-muted" /><span className="flex-1 min-w-0"><span className="block text-sm text-muted">{f.stepId ? tr('A step in') : tr('Now a project')}</span><span className="block font-semibold leading-snug break-words">{job!.title}</span></span><Icon name="chevron" size={20} className="text-muted" /></Link>}
        {(photos.length > 0 || !f.sortedAt) && <Photos photos={photos} at={shown} setAt={setAt} onDraw={() => { readyCircle(); setDraw({ p: photo, d: draftOf(photo) }) }} onChange={(x) => void add(x, photo)} onAdd={(x) => void add(x)} />}
        {f.sortedAt ? <>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" className={outline} onClick={() => void reopenFlag(f).then((undo) => showToast(tr('Reopened'), undo))}>{tr('Reopen')}</button>
            <button type="button" className="btn btn-primary !rounded-[10px] !px-2" onClick={() => void again()}>{tr('It happened again')}</button>
          </div>
          <p className="text-sm text-muted leading-snug">{tr("Reopen is for a mistake: it goes back to Issues. It happened again makes a new issue with today's date and keeps this one in history.")}</p>
        </> : away ? <button type="button" className={`${outline} w-full`} onClick={() => void fixed()}>{tr('Tick as fixed')}</button> : <>
          <button type="button" className="btn btn-primary w-full !rounded-[10px]" onClick={() => void start()}>{tr('Start as a project')}</button>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" className={outline} onClick={() => setPicking(true)}>{tr('Add to a project')}</button>
            <button type="button" className={outline} onClick={() => void fixed()}>{tr('Tick as fixed')}</button>
          </div>
          <p className="text-sm text-muted leading-snug">{tr('As a project it leaves Issues and takes its photo along. Complete the project and the issue is fixed too. Delete the project and the issue comes back.')}</p>
        </>}
        </div>
      </div>
      <PickProject vehicleId={vehicleId} open={picking} onClose={() => setPicking(false)} onPick={(j) => void addTo(j)} />
      {draw && <DrawEditor photos={[draw.p]} drafts={{ [draw.p.id]: draw.d }} index={0} setIndex={() => {}} setDraft={(_, d) => { guard.touch(); setDraw({ ...draw, d }) }}
        onClose={() => { guard.release(); setDraw(null) }} onSave={() => void saveDrawing()} onDelete={() => void removePhoto()} />}
    </>
  )
}

/** Its words, changed where they stand. */
function Words({ f, edit, onDelete }: { f: Flag; edit: EditMode; onDelete: () => void }) {
  const [text, setText] = useState(f.text), can = !!text.trim() || !!f.photoId
  function save(e: FormEvent) {
    e.preventDefault()
    if (!can) return
    edit.done()
    if (text.trim() !== f.text) void saveWithUndo(db.flags, f.id, { text: text.trim() }, tr('Saved'))
  }
  return (
    <form id="issue-edit" className="rounded-xl bg-base-200 px-3.5 pt-3 pb-1 flex flex-col gap-2" onSubmit={save}>
      <FormField label={tr("What's wrong?")}><GrowBox autoFocus className="box-in" value={text} onChange={(e) => { edit.touch(); setText(e.target.value) }} /></FormField>
      <button type="button" className="link-btn self-start !text-error" onClick={onDelete}><Icon name="trash" size={20} />{tr('Delete issue')}</button>
      <EditBar edit={edit} form="issue-edit" disabled={!can} />
    </form>
  )
}

function PickProject({ vehicleId, open, onClose, onPick }: { vehicleId: string; open: boolean; onClose: () => void; onPick: (j: Job) => void }) {
  const jobs = useLiveQuery(async () => { const all = await db.jobs.where('vehicleId').equals(vehicleId).toArray(); return [...inPageOrder(all), ...all.filter((j) => j.status === 'Paused')] }, [vehicleId])
  return (
    <Sheet open={open} title={tr('Add to a project')} onClose={onClose}>
      {jobs && !jobs.length && <p className="text-muted">{tr('No projects yet')}</p>}
      <ul>{jobs?.map((j) => <li key={j.id}><NoteRow title={j.title} value={statusName[statusOf(j)]} onClick={() => onPick(j)} /></li>)}</ul>
      {!!jobs?.length && <p className="text-sm text-muted mt-3">{tr('It becomes a step, with its photo.')}</p>}
    </Sheet>
  )
}
