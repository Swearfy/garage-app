import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { db, newId, now, type Job, type Tool, type Vehicle } from '../db'
import { keepProject } from '../lib/bin'
import { jotIdea } from '../lib/board'
import { moveIntoProject } from '../lib/jobLog'
import { isOpen } from '../lib/order'
import { GrowBox } from './GrowBox'
import { Icon } from './Icon'
import { Sheet, showToast } from './inplace'
import { FormField, NoteRow, PickField, SaveButton } from './note'
import { tr } from '../i18n'

const LAST = 'garage.note.vehicle'
const SHOW = 3

/** One line, saved under a vehicle's projects as Later, or under No vehicle. Starts on the vehicle used last. */
export function QuickNote({ open, onClose, vehicles }: { open: boolean; onClose: () => void; vehicles: Vehicle[] }) {
  const [text, setText] = useState(''), [vid, setVid] = useState('')
  useEffect(() => {
    if (!open) return
    const last = localStorage.getItem(LAST)
    setText(''); setVid(vehicles.length === 1 ? vehicles[0].id : vehicles.find((v) => v.id === last)?.id ?? '')
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    const id = await jotIdea(text, vid || undefined)
    localStorage.setItem(LAST, vid)
    onClose()
    showToast(tr('Saved under {x}', { x: vehicles.find((v) => v.id === vid)?.nickname ?? tr('No vehicle') }), () => db.jobs.delete(id))
  }
  return (
    <Sheet open={open} title={tr('Quick note')} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <FormField label={tr('What is it?')}><GrowBox autoFocus className="box" placeholder={tr('e.g. Look for a roof box')} value={text} onChange={(e) => setText(e.target.value)} /></FormField>
        {vehicles.length > 0 && <PickField label={tr('Vehicle')} value={vid} onPick={setVid} options={[{ value: '', label: tr('None') }, ...vehicles.map((v) => ({ value: v.id, label: v.nickname }))]} />}
        <SaveButton disabled={!text.trim()} />
      </form>
    </Sheet>
  )
}

/** A note that was tapped (design/screens Z6): make it a project, a step of one, or something to buy. */
export function NoteSheet({ note, jobs, vehicles, onClose }: { note: Job | null; jobs: Job[]; vehicles: Vehicle[]; onClose: () => void }) {
  const nav = useNavigate()
  const [text, setText] = useState(''), [all, setAll] = useState(false)
  useEffect(() => { if (note) { setText(note.title); setAll(false) } }, [note?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const others = jobs.filter((j) => j.id !== note?.id && isOpen(j) && !j.quick).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const title = text.trim() || (note?.title ?? '')
  /** What was typed is saved by itself. */
  const keep = async () => { if (note && title !== note.title) await db.jobs.update(note.id, { title, updatedAt: now() }) }
  const back = () => db.jobs.put({ ...note!, title })

  async function project() {
    const n = note!
    await db.jobs.update(n.id, { title, quick: undefined, status: 'Planned', updatedAt: now() })
    onClose()
    setTimeout(() => nav(`/jobs/${n.id}`), 150)
    showToast(tr('{x} is a project now', { x: title }), async () => { await back(); nav('/') })
  }
  async function step(to: Job) {
    await keep()
    const undo = await moveIntoProject(note!.id, to.id)
    onClose()
    showToast(tr('Moved into {x}', { x: to.title }), undo)
  }
  async function wish() {
    const t = now(), item: Tool = { id: newId(), name: title, kind: 'tool', categoryId: '', state: 'wishlist', notes: note!.notes, createdAt: t, updatedAt: t }
    await db.transaction('rw', db.tools, db.jobs, async () => { await db.tools.add(item); await db.jobs.delete(note!.id) })
    onClose()
    showToast(tr('Added to wishlist'), async () => { await db.tools.delete(item.id); await back() })
  }
  async function remove() {
    await keepProject(note!)
    await db.jobs.delete(note!.id)
    onClose()
    showToast(tr('Deleted'), back)
  }
  return (
    <Sheet open={!!note} title={tr('Quick note')} onClose={() => { onClose(); const n = note!; if (title !== n.title) void keep().then(() => showToast(tr('Saved'), () => db.jobs.put(n))) }}>
      <FormField label={tr('Note')}><GrowBox className="box" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => void keep()} /></FormField>
      <button type="button" className="btn btn-primary w-full !rounded-[10px] mt-3" onClick={() => void project()}>{tr('Make it a project')}</button>
      {others.length > 0 && <>
        <h3 className="mt-4 font-semibold">{tr('Or add it as a step to')}</h3>
        <ul>{(all ? others : others.slice(0, SHOW)).map((j) => <li key={j.id}><NoteRow title={j.title} value={vehicles.find((v) => v.id === j.vehicleId)?.nickname} end="chevron" onClick={() => void step(j)} /></li>)}</ul>
        {others.length > SHOW && !all && <button type="button" className="link-btn" onClick={() => setAll(true)}>{tr('Show {n} more', { n: others.length - SHOW })}</button>}
      </>}
      <div className="flex flex-wrap gap-x-6 gap-y-2 mt-3">
        <button type="button" className="link-btn" onClick={() => void wish()}><Icon name="cart" size={20} />{tr('Add to wishlist')}</button>
        <button type="button" className="link-btn !text-error" onClick={() => void remove()}><Icon name="trash" size={20} />{tr('Delete')}</button>
      </div>
    </Sheet>
  )
}
