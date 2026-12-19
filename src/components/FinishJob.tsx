import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, gbp, type Job, type Photo, type Tool } from '../db'
import { dueOf, kindLabel, markRemindersDoneFromJob, nextFixed, addMonths, addDays, afterDone, remindersForJob, todayDay, type Reminder } from '../lib/reminders'
import { amountText, kindOf, tracked } from '../lib/stuff'
import { shrinkImageSized } from '../lib/image'
import { usePhotoUrl } from '../lib/usePhoto'
import { Sheet } from './inplace'
import { Icon } from './Icon'
import { fmtDate, locale, tr } from '../i18n'

/**
 * Mark (Anya's redesign 18 Dec 22:35, canvas "Finish job"): everything is filled in from the job.
 * Mileage (last reading), Paid (the job's parts + other costs), cover photo, "Reset <reminder>" toggles, and for
 * each bought part "Used up | Keep in Kit" (default from the Kit item's "When a job is finished" setting).
 * Then a clear done card with See history and Undo, instead of jumping away silently.
 */
type Fate = 'used' | 'keep'
/** The Kit item's own setting wins; otherwise parts and materials are used up, tools stay in Kit. */
export const defaultFate = (t?: Tool): Fate => (t?.onFinish ? (t.onFinish === 'keep' ? 'keep' : 'used') : t && kindOf(t) === 'tool' ? 'keep' : 'used')

export function FinishJob({ job, open, onClose }: { job: Job; open: boolean; onClose: () => void; onFinished?: (addPhoto: boolean) => void }) {
  const nav = useNavigate()
  const v = useLiveQuery(() => (job.vehicleId ? db.vehicles.get(job.vehicleId) : undefined), [job.vehicleId])
  const reminders = useLiveQuery(() => (job.vehicleId ? db.reminders.where('vehicleId').equals(job.vehicleId).toArray() : []), [job.vehicleId])
  const tools = useLiveQuery(() => db.tools.toArray(), [])
  const photos = useLiveQuery(() => db.photos.filter((p) => p.jobId === job.id && !p.sketch).toArray(), [job.id])
  const suggested = useLiveQuery(async () => new Set((await remindersForJob(job)).map((r) => r.id)), [job.id, job.title, job.vehicleId])
  const [reading, setReading] = useState<string | null>(null)
  const [paid, setPaid] = useState<string | null>(null)
  const [cover, setCover] = useState<string | null>(null)
  const [reset, setReset] = useState<Record<string, boolean>>({})
  const [fate, setFate] = useState<Record<string, Fate>>({})
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [doneCard, setDoneCard] = useState<{ undo: () => Promise<void>; text: string } | null>(null)

  const close = () => { setDoneCard(null); setReading(null); setPaid(null); setCover(null); setReset({}); setFate({}); setMore(false); onClose() }
  const du = v?.unit === 'km' ? 'km' : 'mi'
  const partsTotal = job.parts.filter((p) => p.bought).reduce((s, p) => s + (p.price ?? 0) * (p.qty ?? 1), 0)
  const prefillPaid = partsTotal + (job.shopCost ?? 0)
  const readingText = reading ?? (v?.mileage != null ? String(v.mileage) : '')
  const paidText = paid ?? (prefillPaid ? prefillPaid.toFixed(2) : '')
  const photoList = photos ?? []
  const coverId = cover ?? job.coverPhotoId ?? photoList[photoList.length - 1]?.id
  const itemOf = (id?: string) => tools?.find((t) => t.id === id)
  const live = (reminders ?? []).filter((r) => !r.off && r.kind !== 'mileage')
  const resetOn = (r: Reminder) => reset[r.id] ?? !!suggested?.has(r.id)
  const shown = live.filter((r) => suggested?.has(r.id) || reset[r.id] != null)
  const others = live.filter((r) => !shown.includes(r))
  // Bought for this job, or taken from stock you track (Mao's rule 3: "Used 4 L of oil?" is asked here now).
  const bought = job.parts.filter((p) => p.used === undefined && (p.bought || tracked(itemOf(p.itemId))))
  const fateOf = (pid: string, t?: Tool) => fate[pid] ?? defaultFate(t)
  const n = Number(readingText)
  const readingOk = readingText === '' || (Number.isFinite(n) && n >= 0)

  /** When the reminder is next due once it's reset today at this reading. */
  function nextText(r: Reminder) {
    const day = todayDay()
    if (!afterDone(r)) return fmtDate(nextFixed(r, r.dueDate ?? day), { month: 'short', year: 'numeric' })
    const d = r.everyMonths ? addMonths(day, r.everyMonths) : r.everyDays ? addDays(day, r.everyDays) : undefined
    const at = r.every != null ? (readingText !== '' ? n : v?.mileage ?? 0) + r.every : undefined
    return [d && fmtDate(d, { month: 'short', year: 'numeric' }), at != null && `${at.toLocaleString(locale())} ${du}`].filter(Boolean).join(tr(' or '))
  }

  async function finish(e: FormEvent) {
    e.preventDefault()
    if (!readingOk || busy) return
    setBusy(true)
    const day = todayDay()
    // Snapshot for Undo: the job, the vehicle, the reminders and the Kit items this touches.
    const before = { job: (await db.jobs.get(job.id))!, vehicle: v ? await db.vehicles.get(v.id) : undefined, rems: await db.reminders.bulkGet(live.filter(resetOn).map((r) => r.id)), tools: [] as Tool[] }
    let mileageId: string | undefined
    if (v && readingText !== '' && n !== v.mileage) {
      mileageId = newId()
      await db.mileage.add({ id: mileageId, vehicleId: v.id, at: now(), reading: n, unit: v.unit })
      await db.vehicles.update(v.id, { mileage: n, mileageAt: now(), updatedAt: now() })
    }
    const newTools: string[] = []
    const parts = await Promise.all(job.parts.map(async (p) => {
      if (!bought.includes(p)) return p
      const t = itemOf(p.itemId)
      if (t) before.tools.push(t)
      if (fateOf(p.id, t) === 'used') {
        const used = p.qty ?? 1
        if (t && tracked(t)) await db.tools.update(t.id, { amount: Math.max(0, (t.amount ?? 0) - used), updatedAt: now() })
        return { ...p, used }
      }
      // Keep in Kit: it's yours now. Make the Kit item if there isn't one.
      if (t) { await db.tools.update(t.id, { state: 'owned', low: false, wishStatus: undefined, updatedAt: now() }); return { ...p, used: false as const } }
      const id = newId(); newTools.push(id)
      const cat = (await db.categories.toCollection().first())?.id ?? ''
      await db.tools.add({ id, name: p.name, categoryId: cat, state: 'owned', kind: 'material', vehicleId: job.vehicleId, createdAt: now(), updatedAt: now() })
      return { ...p, itemId: id, used: false as const }
    }))
    const paidN = paidText === '' ? undefined : Number(paidText)
    const extra = paidN != null && paidN > partsTotal ? Math.round((paidN - partsTotal) * 100) / 100 : undefined
    await db.jobs.update(job.id, { parts, status: 'Done', doneAt: now(), updatedAt: now(), shopCost: extra ?? (paidN != null && paidN <= partsTotal ? undefined : job.shopCost), coverPhotoId: coverId })
    const resets = live.filter(resetOn)
    if (resets.length) await markRemindersDoneFromJob(resets.map((r) => r.id), { reading: readingText !== '' ? n : v?.mileage, at: day, jobId: job.id })
    setBusy(false)
    const total = partsTotal + (extra ?? 0)
    setDoneCard({
      text: [v ? tr("Saved to {x}'s history", { x: v.nickname }) : tr('Saved to History'), fmtDate(day, { day: 'numeric', month: 'short' }), total ? gbp(total) : ''].filter(Boolean).join(' · '),
      undo: async () => {
        await db.jobs.put(before.job)
        if (before.vehicle) await db.vehicles.put(before.vehicle)
        if (mileageId) await db.mileage.delete(mileageId)
        await db.reminders.bulkPut(before.rems.filter((r): r is Reminder => !!r))
        await db.tools.bulkPut(before.tools)
        if (newTools.length) await db.tools.bulkDelete(newTools)
        const { syncNotifications } = await import('../lib/remindersNotify'); await syncNotifications()
      },
    })
  }

  if (!open) return null
  if (doneCard) return (
    <Sheet open title={tr('Finish job')} onClose={close}>
      <div role="status" className="rounded-lg p-4 mb-4" style={{ background: 'color-mix(in oklab, #86C98F 18%, transparent)' }}>
        <p className="flex items-center gap-2 text-lg font-bold text-strong"><span className="w-8 h-8 rounded-md flex items-center justify-center bg-[#86C98F] text-black"><Icon name="check" size={20} /></span>{tr('{x} is done', { x: job.title })}</p>
        <p className="text-muted mt-1">{doneCard.text}</p>
      </div>
      <div className="flex gap-3">
        <button type="button" className="btn btn-primary flex-1" onClick={() => { localStorage.setItem('garage.ui.vehicleTab2', 'history'); close(); nav(job.vehicleId ? `/garage/${job.vehicleId}` : '/garage/general') }}>{tr('See history')}</button>
        <button type="button" className="btn btn-tonal flex-1" onClick={async () => { await doneCard.undo(); close() }}>{tr('Undo')}</button>
      </div>
    </Sheet>
  )

  const seg = (on: boolean) => `flex-1 min-h-11 rounded-md px-2 ${on ? 'bg-[var(--nav-pill)] text-strong font-bold' : 'text-muted'}`
  return (
    <Sheet open title={tr('Finish job')} onClose={close}>
      <form onSubmit={(e) => void finish(e)} className="flex flex-col gap-5 pb-1">
        <div>
          <p className="font-bold text-strong">{job.title}{v ? ` · ${v.nickname}` : ''}</p>
          <p className="text-sm text-muted">{tr("Everything is filled in from the job. Change what's wrong, skip what you don't care about.")}</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {v && <label className="flex flex-col gap-1"><span className="text-sm text-muted">{tr('Mileage')} ({du})</span>
            <input className="input w-full tabular" inputMode="numeric" value={readingText} aria-invalid={!readingOk} onChange={(e) => setReading(e.target.value.replace(/[^\d]/g, ''))} /></label>}
          <label className={`flex flex-col gap-1 ${v ? '' : 'col-span-2'}`}><span className="text-sm text-muted">{tr('Paid')}</span>
            <input className="input w-full tabular" inputMode="decimal" value={paidText} placeholder={gbp(0)} onChange={(e) => setPaid(e.target.value.replace(/[^\d.]/g, ''))} /></label>
        </div>
        {partsTotal > 0 && <p className="text-sm text-muted -mt-3">{tr('Parts {x}. Anything over that counts as other costs.', { x: gbp(partsTotal) })}</p>}

        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted">{tr('Cover photo')}</span>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {photoList.map((p) => <CoverThumb key={p.id} p={p} on={p.id === coverId} onPick={() => setCover(p.id)} />)}
            <label className="shrink-0 w-20 h-20 rounded-lg border-2 border-dashed border-neutral flex flex-col items-center justify-center text-sm text-muted cursor-pointer">
              <Icon name="camera" />{tr('Take one')}
              <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = ''
                if (!f) return
                const { blob, width, height } = await shrinkImageSized(f)
                const id = newId()
                await db.photos.add({ id, blob, width, height, jobId: job.id, marks: [], createdAt: now() })
                setCover(id)
              }} />
            </label>
          </div>
        </div>

        {(shown.length > 0 || others.length > 0) && (
          <ul className="rounded-lg bg-base-300 divide-y divide-neutral">
            {shown.map((r) => (
              <li key={r.id}>
                <label className="flex items-center gap-3 min-h-14 px-4 py-2 cursor-pointer">
                  <span className="flex-1"><span className="block text-strong">{tr('Reset "{x}" reminder', { x: r.title || kindLabel[r.kind] })}</span>
                    <span className="text-sm text-muted">{resetOn(r) ? tr('Next: {x}', { x: nextText(r) }) : dueOf(r, v ?? undefined).text}</span></span>
                  <input type="checkbox" className="toggle toggle-primary" checked={resetOn(r)} onChange={(e) => setReset({ ...reset, [r.id]: e.target.checked })} />
                </label>
              </li>
            ))}
            {others.length > 0 && (
              <li>
                {more
                  ? <ul className="divide-y divide-neutral">{others.map((r) => (
                      <li key={r.id}><button type="button" className="w-full min-h-12 px-4 text-left" onClick={() => setReset({ ...reset, [r.id]: true })}>+ {r.title || kindLabel[r.kind]}</button></li>))}</ul>
                  : <button type="button" className="w-full min-h-12 px-4 text-left text-accent" onClick={() => setMore(true)}>{tr('Reset another reminder')}</button>}
              </li>
            )}
          </ul>
        )}

        {bought.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-sm text-muted">{tr('Parts and materials for this job')}</span>
            <ul className="flex flex-col gap-2">
              {bought.map((p) => {
                const t = itemOf(p.itemId), f = fateOf(p.id, t)
                return (
                  <li key={p.id} className="rounded-lg bg-base-300 px-3 py-2">
                    <p className="flex gap-2 text-strong mb-2"><span className="flex-1 min-w-0 break-words">{p.name}{t && tracked(t) ? <span className="text-muted"> · {amountText(p.qty ?? 1, t.unit)}</span> : null}</span>{p.price != null && <span className="text-muted tabular">{gbp(p.price * (p.qty ?? 1))}</span>}</p>
                    <div role="radiogroup" aria-label={p.name} className="flex gap-1 p-1 rounded-md bg-base-200">
                      <button type="button" role="radio" aria-checked={f === 'used'} className={seg(f === 'used')} onClick={() => setFate({ ...fate, [p.id]: 'used' })}>{tr('Used up')}</button>
                      <button type="button" role="radio" aria-checked={f === 'keep'} className={seg(f === 'keep')} onClick={() => setFate({ ...fate, [p.id]: 'keep' })}>{tr('Keep in Kit')}</button>
                    </div>
                  </li>
                )
              })}
            </ul>
            <p className="text-sm text-muted">{tr("Used up parts stay in this job's log with their price. Nothing is lost.")}</p>
          </div>
        )}

        <button className="btn btn-primary w-full" disabled={busy || !readingOk}>{tr('Finish job')}</button>
      </form>
    </Sheet>
  )
}

function CoverThumb({ p, on, onPick }: { p: Photo; on: boolean; onPick: () => void }) {
  const url = usePhotoUrl(p.id)
  return (
    <button type="button" aria-pressed={on} aria-label={p.caption || tr('Job photo')} onClick={onPick}
      className={`shrink-0 w-20 h-20 rounded-lg overflow-hidden bg-base-300 ${on ? 'outline outline-3 outline-primary outline-offset-2' : ''}`}>
      {url && <img src={url} alt="" className="w-full h-full object-cover" />}
    </button>
  )
}
