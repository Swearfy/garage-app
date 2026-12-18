import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Job } from '../db'
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { laneOf, byOrder, moveInLane, setOrder, jotIdea, jobLine, jobsFor, GENERAL, type Lane } from '../lib/board'
import { JobStatusPicker } from './JobStatusPicker'
import { FinishJob } from './FinishJob'
import { Icon } from './Icon'
import { tr } from '../i18n'

/** Mark: a board per vehicle, one list: Doing, Next (in order), Paused, Ideas folded. Done lives in Upkeep. */
export function VehicleBoard({ vehicleId }: { vehicleId: string }) {
  const jobs = useLiveQuery(() => jobsFor(vehicleId), [vehicleId])
  const boardName = useLiveQuery(async () => (vehicleId === GENERAL ? '' : (await db.vehicles.get(vehicleId))?.nickname ?? ''), [vehicleId])
  const [jot, setJot] = useState('')
  // "Jot down" sends you here with ?lane=ideas: open Ideas so you see what you just added.
  const [params, setParams] = useSearchParams()
  const [ideasOpen, setIdeasOpen] = useState(false)
  useEffect(() => {
    if (params.get('lane') === 'ideas') { setIdeasOpen(true); setParams({}, { replace: true }) }
  }, [params, setParams])
  const [jotting, setJotting] = useState(false)
  if (!jobs) return null
  const inLane = (l: Lane) => jobs.filter((j) => laneOf(j.status) === l).sort(byOrder)
  const doing = inLane('doing'), next = inLane('next'), paused = inLane('paused'), ideas = inLane('ideas')

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!jot.trim()) return
    await jotIdea(jot, vehicleId === GENERAL ? undefined : vehicleId)
    setJot(''); setJotting(false); setIdeasOpen(true)
  }

  return (
    <section className="mb-4" aria-label={tr('Board')}>
      {/* Anya 22:21 (U7): one list with headings, no second tab row. Empty groups are hidden. */}
      {!doing.length && !next.length && !paused.length && <p className="mx-4 my-3 text-muted">{tr('Nothing planned yet. Jot an idea down, then tap its status to move it to Next.')}</p>}
      <Group title={tr('Doing')} jobs={doing} all={jobs} />
      <Group title={tr('Next, in order')} jobs={next} all={jobs} numbered />
      <Group title={tr('Paused')} jobs={paused} all={jobs} />
      {ideas.length > 0 && (
        <details className="fold mx-4 mb-3" open={ideasOpen} onToggle={(e) => setIdeasOpen((e.target as HTMLDetailsElement).open)}>
          <summary className="list-none flex items-center gap-2 min-h-11 cursor-pointer section-label"><Icon name="chevron" className="fold-chevron" size={18} />{tr('Ideas ·')}{' '}{ideas.length}</summary>
          <Rows jobs={ideas} all={jobs} />
        </details>
      )}
      <div className="mx-4 mt-3">
        {jotting ? (
          <form onSubmit={add}>
            <label className="block mb-2"><span className="block text-sm font-bold mb-1">{tr('New idea')}</span>
              <input autoFocus className="input w-full" placeholder={tr('e.g. Check sill rust')} value={jot} onChange={(e) => setJot(e.target.value)} /></label>
            <button className="btn btn-primary w-full">{boardName ? tr('Save to {x}\'s ideas', { x: boardName }) : tr('Save to General ideas')}</button>
          </form>
        ) : (
          <button type="button" className="w-full min-h-14 rounded-[14px] border-2 border-dashed border-neutral text-muted font-bold flex items-center justify-center gap-2" onClick={() => setJotting(true)}>
            <Icon name="add" />{tr('Jot something down')}
          </button>
        )}
      </div>
    </section>
  )
}

function Group({ title, jobs, all, numbered }: { title: string; jobs: Job[]; all: Job[]; numbered?: boolean }) {
  if (!jobs.length) return null
  return (
    <div className="mb-3">
      <h3 className="section-label mx-4 mb-2">{title}</h3>
      <Rows jobs={jobs} all={all} numbered={numbered} />
    </div>
  )
}

/**
 * Anya 22:45 + "Agreed with Mark 22:43": each row = link to the job, a status chip (bottom sheet picker,
 * with Move up / Move down for Next), and in "Next, in order" a ⋮⋮ grip on the right to drag (dnd-kit, handle only).
 */
function Rows({ jobs, all, numbered }: { jobs: Job[]; all: Job[]; numbered?: boolean }) {
  const [finishing, setFinishing] = useState<Job | null>(null)
  const [order, setLocal] = useState<string[] | null>(null)   // optimistic order while the drop saves
  const ids = jobs.map((j) => j.id)
  useEffect(() => { setLocal(null) }, [ids.join()])
  const shown = order ? order.map((id) => jobs.find((j) => j.id === id)!).filter(Boolean) : jobs
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return
    const from = ids.indexOf(String(e.active.id)), to = ids.indexOf(String(e.over.id))
    const next = arrayMove(ids, from, to)
    setLocal(next)
    void setOrder(next)
  }
  const list = (
    <ul className="mx-4 card bg-base-200 divide-y divide-neutral">
      {shown.map((j, i) => (
        <Row key={j.id} job={j} all={all} n={numbered ? i + 1 : undefined} drag={numbered && jobs.length > 1}
          moves={numbered && jobs.length > 1 ? { up: i > 0 ? () => moveInLane(j, -1) : undefined, down: i < jobs.length - 1 ? () => moveInLane(j, 1) : undefined } : undefined}
          onFinish={() => setFinishing(j)} />
      ))}
    </ul>
  )
  return (
    <>
      {numbered && jobs.length > 1 ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}
          accessibility={{ screenReaderInstructions: { draggable: 'To move a job, press space or enter on its grip, use the up and down arrow keys, then press space or enter again. Or use Move up and Move down in its status menu.' } }}>
          <SortableContext items={shown.map((j) => j.id)} strategy={verticalListSortingStrategy}>{list}</SortableContext>
        </DndContext>
      ) : list}
      {finishing && <FinishJob job={finishing} open onClose={() => setFinishing(null)} />}
    </>
  )
}

function Row({ job: j, all, n, drag, moves, onFinish }: {
  job: Job; all: Job[]; n?: number; drag?: boolean; moves?: { up?: () => void; down?: () => void }; onFinish: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: j.id, disabled: !drag })
  const style = drag ? { transform: CSS.Transform.toString(transform), transition, position: 'relative' as const, zIndex: isDragging ? 2 : undefined } : undefined
  return (
    <li ref={drag ? setNodeRef : undefined} style={style} className={`flex items-center gap-2 pl-4 pr-1 ${isDragging ? 'bg-base-300 rounded-[14px] shadow-lg' : ''}`}>
      {/* 360 px: the chip sits on the second line, under the name, so long names keep their width. */}
      {n != null && <Link to={`/jobs/${j.id}`} tabIndex={-1} aria-hidden="true" className="shrink-0 py-3">
        {/* Anya (Impeccable pass): every row in a group has the same status, so no status tile; the number is data, it stays. */}
        {n != null && <span className="w-10 h-10 rounded-xl bg-base-300 flex items-center justify-center font-bold tabular">{n}</span>}
      </Link>}
      <span className="flex-1 min-w-0 py-2 ps-1">
        <Link to={`/jobs/${j.id}`} className="block font-bold break-words min-h-8 pt-1">{n != null && <span className="sr-only">{tr('Number')}{' '}{n}: </span>}{j.title}</Link>
        <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
          <JobStatusPicker job={j} onFinish={onFinish} moves={moves} />
          <span>{jobLine(j, all)}</span>
        </span>
      </span>
      {drag && (
        <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={tr('Drag to reorder {x}', { x: j.title })}
          className="w-12 min-h-12 flex items-center justify-center text-muted cursor-grab touch-none rounded-[10px] focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary">
          <span aria-hidden="true" className="text-xl leading-none tracking-[-2px]">⋮⋮</span>
        </button>
      )}
    </li>
  )
}
