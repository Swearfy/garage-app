import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Job, dayOf } from '../db'
import { HelloAgain } from '../components/HelloAgain'
import { Icon } from '../components/Icon'
import { AddButton, NoteBody, NoteRow, PageHead } from '../components/note'
import { NoteSheet, QuickNote } from '../components/QuickNotes'
import { openReminder } from '../components/ReminderSheet'
import { StatusTag } from '../components/StatusTag'
import { NewProjectSheet } from '../components/VehicleForms'
import { VehiclePic } from '../components/VehiclePic'
import { dueColour, dueTone, dueWords } from '../lib/dueColour'
import { sortProjects } from '../lib/order'
import { cardInfo } from '../lib/vehicleLines'
import { enterDemo } from '../lib/demoMode'
import { openFlags } from '../lib/flags'
import { hasPersonal } from '../lib/personal'
import { loadDue } from '../lib/reminders'
import { shortDayFmt, tr } from '../i18n'

/**
 * The first screen (PAGE-RULES 2): search, a card for each vehicle, then quick notes and what belongs to no vehicle.
 * Nothing on a card is repeated below; the rest is on the vehicle's own page.
 */
const SHOW = 4

export function VehiclesPage() {
  const nav = useNavigate()
  const [open, setOpen] = useState<'note' | 'project' | null>(null), [tapped, setTapped] = useState<Job | null>(null)
  const data = useLiveQuery(async () => {
    const [vehicles, flags, due, jobs] = await Promise.all([db.vehicles.filter((v) => !v.archived).sortBy('createdAt'), openFlags(), loadDue(), db.jobs.toArray()])
    return { vehicles, flags, due, jobs }
  }, [])
  if (!data) return null
  const { vehicles } = data
  const byId = new Map(vehicles.map((v) => [v.id, v]))
  // A vehicle that is put away takes its projects and notes with it.
  const jobs = data.jobs.filter((j) => !j.vehicleId || byId.has(j.vehicleId))
  // A note stays here until it gets a When or a step, or is completed.
  const isNote = (j: Job) => !!j.quick && j.status === 'Idea' && !j.steps.length
  const notes = jobs.filter(isNote).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const loose = sortProjects(jobs.filter((j) => !j.vehicleId && !isNote(j)), 'status')
  // Reminders that belong to no vehicle have no card to be on.
  const own = data.due.filter((x) => !x.r.vehicleId && x.r.kind !== 'mileage' && x.due.state !== 'off')
  const cards = vehicles.map((v) => ({ v, info: cardInfo(v, data.due.filter((x) => x.r.vehicleId === v.id), data.flags.filter((f) => f.vehicleId === v.id), jobs.filter((j) => j.vehicleId === v.id && !isNote(j))) }))
  // With four or more, the ones that need something come first, so nothing urgent hides below.
  if (cards.length >= 4) cards.sort((a, b) => Number(b.info.needs) - Number(a.info.needs))

  const quick = <Few title={tr('Quick notes')} items={notes} row={(j) => <NoteRow key={j.id} bold title={j.title} sub={j.vehicleId && byId.get(j.vehicleId)?.nickname} end="chevron" onClick={() => setTapped(j)} value={shortDayFmt(dayOf(j.createdAt))} />} />
  return (
    <>
      <PageHead title={tr('Vehicles')} action={<span className="flex items-center gap-2 -me-2.5">
        <Link to="/spending" className="link-btn">{tr('Spending')}</Link>
        <Link to="/settings" aria-label={tr('Settings')} className="w-11 h-11 flex items-center justify-center text-primary"><Icon name="settings" size={22} /></Link>
      </span>} />
      <NoteBody>
        {vehicles.length === 0 ? <><Welcome />{quick}</> : <>
          <div className="flex gap-2">
            <Link to="/search" aria-label={tr('Search everything')} className="box !w-auto flex-1 min-w-12 flex items-center !bg-transparent text-muted !text-base">{/* With no room for the word, it drops out of sight and the glass stays. */}<span className="flex flex-wrap items-center gap-x-2.5 gap-y-4 h-[1.5em] overflow-hidden"><Icon name="search" size={20} className="h-[1.5em]" /><span className="sm:hidden">{tr('Search')}</span><span className="hidden sm:inline">{tr('Search everything')}</span></span></Link>
            <button type="button" className="top-btn" aria-label={tr('Quick note')} onClick={() => setOpen('note')}><Icon name="add" size={18} />{tr('Note')}</button>
            <Link to="/garage/new" className="top-btn" aria-label={tr('Add a vehicle')}><Icon name="add" size={18} />{tr('Vehicle')}</Link>
          </div>
          <HelloAgain />
          <ul className="vpics mt-2.5">{cards.map(({ v, info }) => <li key={v.id} className="min-w-0"><VehiclePic v={v} info={info} /></li>)}</ul>
          <div className={`grid gap-x-8 ${notes.length ? 'min-[700px]:grid-cols-2' : ''}`}>
            {quick}
            <Few title={tr('Not for a vehicle')} action={<AddButton onClick={() => setOpen('project')}>{tr('Project')}</AddButton>} items={[...own, ...loose]} none={tr('No projects yet')} row={(x) => {
              if ('r' in x) { const c = dueColour[dueTone(x.r, x.due)]; return <NoteRow key={x.r.id} bold title={x.r.title} value={<span className={c.text}>{dueWords(x.due)}</span>} end="edit" onClick={() => openReminder(x.r.id)} /> }
              return <div key={x.id} className="note-line flex items-center gap-2 [&>.tap]:min-w-0">
                <NoteRow line={false} bold title={x.title} sub={x.steps.length > 0 && tr('{done} of {n}', { done: x.steps.filter((s) => s.done).length, n: x.steps.length })} to={`/jobs/${x.id}`} />
                <StatusTag job={x} />
              </div>
            }} />
          </div>
        </>}
      </NoteBody>
      <QuickNote open={open === 'note'} onClose={() => setOpen(null)} vehicles={vehicles} />
      <NewProjectSheet open={open === 'project'} onClose={() => setOpen(null)} onAdded={(id) => nav(`/jobs/${id}`)} />
      <NoteSheet note={tapped} jobs={jobs} vehicles={vehicles} onClose={() => setTapped(null)} />
    </>
  )
}

/** A heading with its first few lines. Nothing in it and nothing to say about that = nothing shown. */
function Few<T>({ title, action, items, row, none }: { title: string; action?: ReactNode; items: T[]; row: (x: T) => ReactNode; /** the line for an empty list */ none?: string }) {
  const [all, setAll] = useState(false)
  if (!items.length && !none) return null
  return (
    <section className="min-w-0 mt-5">
      <div className="flex items-center gap-3 min-h-11"><h2 className="flex-1 min-w-0 text-[19px] leading-tight">{title}</h2>{action}</div>
      {!items.length && <p className="text-muted">{none}</p>}
      {(all ? items : items.slice(0, SHOW)).map(row)}
      {items.length > SHOW && <button type="button" className="link-btn" onClick={() => setAll(!all)}>{all ? tr('Show fewer') : tr('Show {n} more', { n: items.length - SHOW })}</button>}
    </section>
  )
}

function Welcome() {
  return (
    <section className="mt-5">
      <h2 className="note-h">{tr('Start with one vehicle')}</h2>
      <p className="mb-1">{tr('Only the name is needed')}</p>
      <Link to="/garage/new" className="btn btn-primary w-full !rounded-[10px] my-2">{tr('Add a vehicle')}</Link>
      <button type="button" className="link-btn" onClick={enterDemo}>{tr('Try it with made-up data')}</button>
      <p className="text-sm text-muted">{tr('The made-up data is kept apart from yours.')}</p>
      {hasPersonal && <Link to="/import" className="link-btn mt-2">{tr('Bring in my notes')}</Link>}
    </section>
  )
}
