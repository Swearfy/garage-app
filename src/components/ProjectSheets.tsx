import { useEffect, useState, type FormEvent } from 'react'
import { db, type Job, type Vehicle } from '../db'
import { addLogLink, webAddress } from '../lib/jobLog'
import { projectsInOrder, statusName, statusOf } from '../lib/order'
import { todayDay } from '../lib/reminders'
import { saveWithUndo, showToast, Sheet } from './inplace'
import { Icon } from './Icon'
import { aheadChips, DateField } from './DatePicker'
import { keepLink } from '../lib/bin'
import { FormField, NoteRow, SaveButton } from './note'
import { tr } from '../i18n'

/** The small forms of the project page. */

/** A link (or an older note) under a step. `target`: an entry id to change, or the step a new link starts on. */
export interface LinkTarget { entryId?: string; stepId?: string }
export function LinkSheet({ j, target, onClose }: { j: Job; target: LinkTarget | null; onClose: () => void }) {
  const [url, setUrl] = useState(''), [name, setName] = useState(''), [step, setStep] = useState(''), [bad, setBad] = useState(false)
  const entry = j.log?.find((e) => e.id === target?.entryId)
  const note = !!entry && !entry.url
  useEffect(() => {
    if (!target) return
    setUrl(entry?.url ?? ''); setName(entry?.text ?? ''); setBad(false)
    const s = entry ? entry.stepId : target.stepId
    setStep(j.steps.some((x) => x.id === s) ? s! : '')
  }, [target]) // eslint-disable-line react-hooks/exhaustive-deps
  async function save(e: FormEvent) {
    e.preventDefault()
    const href = note ? undefined : webAddress(url)
    if (!note && !href) { setBad(true); return }
    if (entry) await saveWithUndo(db.jobs, j.id, { log: j.log!.map((x) => (x.id === entry.id ? { ...x, url: href, text: name.trim() || undefined, stepId: step || undefined } : x)) }, tr('Saved'))
    else {
      const before = (await db.jobs.get(j.id))!
      await addLogLink(j, href!, name, step || undefined)
      showToast(tr('Saved'), () => db.jobs.put(before))
    }
    onClose()
  }
  async function remove() {
    onClose()
    await keepLink(j, entry!)
    await saveWithUndo(db.jobs, j.id, { log: j.log!.filter((x) => x.id !== entry!.id) }, tr('Deleted'))
  }
  return (
    <Sheet open={!!target} title={note ? tr('Note') : entry ? tr('Edit link') : tr('New link')} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4" noValidate>
        {!note && <FormField label={tr('Web address')} hint={bad ? <span className="text-warning">{tr("That doesn't look like a web address.")}</span> : undefined}>
          <input autoFocus={!entry} className="box" inputMode="url" autoCapitalize="none" placeholder={tr('Paste a link')} value={url} onChange={(e) => { setUrl(e.target.value); setBad(false) }} /></FormField>}
        {note ? <FormField label={tr('Note')}><textarea className="box [field-sizing:content]" rows={3} value={name} onChange={(e) => setName(e.target.value)} /></FormField>
          : <FormField label={tr('Name')}><input className="box" placeholder={tr('Optional')} value={name} onChange={(e) => setName(e.target.value)} /></FormField>}
        <FormField label={tr('Step')}>
          <select className="box" value={step} onChange={(e) => setStep(e.target.value)}>
            <option value="">{tr('Not on a step')}</option>
            {j.steps.map((s) => <option key={s.id} value={s.id}>{s.text}</option>)}
          </select>
        </FormField>
        <SaveButton disabled={note ? !name.trim() : !url.trim()} />
        {entry && <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
          {entry.url && <a className="link-btn" href={entry.url} target="_blank" rel="noreferrer"><Icon name="chainLink" size={20} />{tr('Open link')}</a>}
          <button type="button" className="link-btn !text-error" onClick={() => void remove()}><Icon name="trash" size={20} />{note ? tr('Delete') : tr('Delete link')}</button>
        </div>}
      </form>
    </Sheet>
  )
}

/** P6: both the reason and the date can be left empty. On a paused project it changes them. */
export function PauseSheet({ j, open, onClose }: { j: Job; open: boolean; onClose: () => void }) {
  const [why, setWhy] = useState(''), [ask, setAsk] = useState<string>()
  const already = j.status === 'Paused'
  useEffect(() => { if (open) { setWhy(already ? j.pausedReason ?? '' : ''); setAsk(already ? j.askAt : undefined) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  async function save(e: FormEvent) {
    e.preventDefault()
    onClose()
    await saveWithUndo(db.jobs, j.id, { status: 'Paused', quick: undefined, ...(already ? {} : { wasStatus: j.status, pausedAt: todayDay() }), pausedReason: why.trim() || undefined, askAt: ask }, already ? tr('Saved') : statusName.paused)
  }
  return (
    <Sheet open={open} title={already ? tr('Paused') : tr('Pause project')} onClose={onClose}>
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
        <FormField label={tr('Why? (optional)')}><textarea className="box [field-sizing:content]" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} /></FormField>
        <DateField label={tr('Remind me (optional)')} value={ask} onChange={setAsk} quick={aheadChips()} clearable min={todayDay()} placeholder={tr('No reminder')} />
        <SaveButton>{already ? tr('Save') : tr('Pause')}</SaveButton>
      </form>
    </Sheet>
  )
}

/** The projects a note or bare project can go into: its vehicle's, or all of them when it has none. */
export function MoveIntoSheet({ j, jobs, vehicles, open, onClose, onPick }: { j: Job; jobs: Job[]; vehicles: Vehicle[]; open: boolean; onClose: () => void; onPick: (to: Job) => void }) {
  const list = projectsInOrder(jobs.filter((x) => x.id !== j.id && (!j.vehicleId || x.vehicleId === j.vehicleId)), vehicles)
  return (
    <Sheet open={open} title={tr('Move into another project')} onClose={onClose}>
      {!list.length && <p className="text-muted">{tr('No other project to move it into yet.')}</p>}
      <ul>{list.map((x) => <li key={x.id}><NoteRow title={x.title} sub={j.vehicleId ? undefined : vehicles.find((v) => v.id === x.vehicleId)?.nickname} value={statusName[statusOf(x)]} onClick={() => onPick(x)} /></li>)}</ul>
      <p className="text-sm text-muted mt-3">{j.steps.length ? tr('Its headings and steps go along, with its items, photos and costs.') : tr('Its name becomes a step, and its photos, links and notes go with it.')}</p>
    </Sheet>
  )
}
