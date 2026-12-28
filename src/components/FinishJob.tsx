import { useEffect, useState, type FormEvent } from 'react'
import { keepDeleted } from '../lib/bin'
import { keepWanted, unboughtParts, wantedElsewhere } from '../lib/jobEnd'
import { useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { restartsItself } from '../lib/dupes'
import { db, newId, now, type Job, type Tool } from '../db'
import { syncVehicleMileage } from '../lib/history'
import { buyMany } from '../lib/itemActions'
import { amountText, countName, kindOf, needsOf, offWishlist, stockPlan, tracked, usedUp, type Need } from '../lib/stuff'
import { dueOf, kindLabel, markRemindersDoneFromJob, remindersForJob, todayDay, type Reminder } from '../lib/reminders'
import { milesOf, milesShown, typedMiles } from '../lib/typedMiles'
import { typedMoney } from '../lib/typedMoney'
import { settleFlags } from '../lib/flags'
import { NextFields, nextOf, type Mine } from './ReminderRow'
import { showToast, Sheet } from './inplace'
import { backChips, DateField } from './DatePicker'
import { Icon } from './Icon'
import { MenuButton } from './MenuButton'
import { AddButton, FormField, SaveButton } from './note'
import { shopLine, wishlistNow } from './ProjectItems'
import { currencySign, num, tr } from '../i18n'

/**
 * P7: Complete project. Date and mileage, then only what applies: items never ticked, reminders to restart, how much of
 * the counted materials was used. One Undo takes all of it back.
 */
type Fate = 'used' | 'keep'
type Left = 'bought' | 'keep' | 'remove'
/** The item's own setting wins; otherwise parts and materials are used up, tools are kept. */
const defaultFate = (t?: Tool): Fate => (t?.onFinish ? (t.onFinish === 'keep' ? 'keep' : 'used') : t && kindOf(t) === 'tool' ? 'keep' : 'used')

/** "2 x Sheet steel", or "Engine oil, 2 L". */
function neededName(n: Need) {
  const much = n.stock && !n.stock.enough ? n.stock.short : n.qty
  return n.item?.unit && n.item.unit !== 'pcs' ? `${n.name}, ${amountText(much, n.item!.unit)}` : countName(n.name, much)
}

export function FinishJob({ job, open, onClose }: { job: Job; open: boolean; onClose: () => void }) {
  const nav = useNavigate()
  const data = useLiveQuery(async () => ({
    v: job.vehicleId ? await db.vehicles.get(job.vehicleId) : undefined,
    reminders: job.vehicleId ? await db.reminders.where('vehicleId').equals(job.vehicleId).toArray() : [],
    tools: await db.tools.toArray(),
    jobs: await db.jobs.toArray(),
    vehicles: await db.vehicles.toArray(),
    suggested: new Set((await remindersForJob(job)).map((r) => r.id)),
  }), [job.id, job.title, job.vehicleId])
  const [day, setDay] = useState(todayDay())
  const [reading, setReading] = useState<string | null>(null)
  const [labour, setLabour] = useState<string | null>(null)
  const [restart, setRestart] = useState<Record<string, boolean>>({}), [mine, setMine] = useState<Record<string, Mine>>({})
  const [fate, setFate] = useState<Record<string, Fate>>({}), [left, setLeft] = useState<Record<string, Left>>({})
  const [amount, setAmount] = useState<Record<string, string>>({})
  const [lower, setLower] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setDay(todayDay()); setReading(null); setLabour(null); setRestart({}); setMine({}); setFate({}); setLeft({}); setAmount({}); setLower(false); setBusy(false) } }, [open])
  if (!open || !data) return null

  const { v, reminders, tools, suggested } = data
  const past = day !== todayDay()
  // For an earlier day today's mileage would be a guess: that box starts empty.
  const readingText = reading ?? (!past && v?.mileage != null ? String(v.mileage) : '')
  const n = milesOf(readingText) ?? 0
  const itemOf = (id?: string) => tools.find((t) => t.id === id)
  const live = reminders.filter((r) => !r.off && r.kind !== 'mileage')
  const isOn = (r: Reminder) => restart[r.id] ?? (suggested.has(r.id) && restartsItself(r, job.title))
  const shown = live.filter((r) => suggested.has(r.id) || restart[r.id] != null)
  const others = live.filter((r) => !shown.includes(r))
  /** Everything it needed and doesn't have, old tool links and half-covered stock included. */
  const never = needsOf(job, tools, stockPlan(data.jobs, tools, data.vehicles)).filter((x) => !x.have)
  const leftOf = (key: string): Left => left[key] ?? 'bought'
  // Bought for this project or taken from counted stock. Tools and single things are simply kept or used by their own setting.
  const items = job.parts.filter((p) => { const t = itemOf(p.itemId); return p.used === undefined && !never.some((x) => x.part?.id === p.id) && (p.bought || tracked(t)) })
  const asked = items.filter((p) => { const t = itemOf(p.itemId); return t && kindOf(t) === 'material' })
  const fateOf = (pid: string, t?: Tool) => fate[pid] ?? defaultFate(t)
  const notDone = job.steps.filter((s) => !s.done).length
  /** How much of a counted thing went: what was typed, else the project's quantity, never more than there is. */
  const usedOf = (p: Job['parts'][number], t: Tool) => Math.min(t.amount ?? 0, Math.max(0, Number((amount[p.id] ?? String(p.qty ?? 1)).replace(',', '.')) || 0))
  const done = { at: day, reading: readingText !== '' ? n : past ? undefined : v?.mileage }

  async function complete(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!lower && !past && v?.mileage != null && readingText !== '' && n < v.mileage) { setLower(true); return }
    setBusy(true)
    // What wasn't ticked was bought after all: the same as ticking it on the Items tab. Its undo runs last.
    const lines = await wishlistNow()
    const bought = never.filter((x) => leftOf(x.key) === 'bought').map((x) => shopLine(job, x, lines))
    const unbuyAll = bought.length ? await buyMany(bought) : undefined

    const fresh = (await db.jobs.get(job.id))!, freshTools = await db.tools.toArray()
    const unbought = unboughtParts(fresh, freshTools, await db.jobs.toArray(), data!.vehicles)
    const resets = live.filter(isOn)
    // Everything this touches, so Undo can put it back.
    const before = { job: fresh, vehicle: v ? await db.vehicles.get(v.id) : undefined, rems: await db.reminders.bulkGet(resets.map((r) => r.id)), tools: [] as Tool[] }
    const at = past ? `${day}T12:00:00.000Z` : now()
    let mileageId: string | undefined
    if (v && readingText !== '' && (past || n !== v.mileage)) {
      mileageId = newId()
      await db.mileage.add({ id: mileageId, vehicleId: v.id, at, reading: n, unit: v.unit, work: true })
    }
    const made: string[] = []
    const parts: Job['parts'] = []
    let toolIds = fresh.toolIds
    for (const p of fresh.parts) {
      const t = p.itemId ? await db.tools.get(p.itemId) : undefined
      const open = never.find((x) => x.part?.id === p.id), choice = open && leftOf(open.key)
      if (open && choice === 'remove') { await dropWanted(p.itemId, before.tools); continue }
      if (open && choice === 'keep') {
        const kept = unbought.some((x) => x.id === p.id) ? await keepWanted(fresh, p, before.tools, made) : p
        // Some of it is there, not all: it stays owned and is marked low, so it is on the wishlist too.
        const item = kept.itemId ? await db.tools.get(kept.itemId) : undefined
        if (item?.state === 'owned' && !item.low) { before.tools.push(item); await db.tools.update(item.id, { ...(kindOf(item) === 'tool' ? { again: true } : { low: true }), updatedAt: now() }) }
        parts.push(kept); continue
      }
      // Topped up a counted stock, such as oil: what the project needed is gone from it, only the rest is still there.
      const had = open && itemOf(p.itemId)
      if (open && t && had && tracked(had) && (had.amount ?? 0) > 0 && tracked(t) && fateOf(p.id, t) === 'used') {
        before.tools.push(t); const used = Math.min(t.amount ?? 0, p.qty ?? 1)
        await db.tools.update(t.id, usedUp(t, used)); parts.push({ ...p, used }); continue
      }
      // Bought a moment ago: it is simply owned now.
      if (open) { parts.push({ ...p, used: false }); continue }
      if (!items.some((x) => x.id === p.id)) { parts.push(p); continue }
      if (t) before.tools.push(t)
      if (fateOf(p.id, t) === 'used') {
        const used = t && tracked(t) ? usedOf(p, t) : p.qty ?? 1
        // With no quantity to take from, it is used up: none left.
        if (t && (tracked(t) || (t.state === 'owned' && kindOf(t) !== 'tool'))) await db.tools.update(t.id, usedUp(t, used))
        parts.push({ ...p, used })
      } else if (t) {
        await db.tools.update(t.id, { state: 'owned', low: false, wishStatus: undefined, updatedAt: now() })
        parts.push({ ...p, used: false })
      } else {
        // Kept, but it had no item yet: make one so it shows in Owned.
        const id = newId(); made.push(id)
        await db.tools.add({ id, name: p.name, categoryId: '', state: 'owned', kind: 'material', vehicleId: job.vehicleId, createdAt: now(), updatedAt: now() })
        parts.push({ ...p, itemId: id, used: false })
      }
    }
    // Old tool links that were never bought.
    for (const x of never) if (!x.part && x.item && leftOf(x.key) === 'remove') { toolIds = toolIds.filter((i) => i !== x.item!.id); await dropWanted(x.item.id, before.tools) }

    const cost = labour == null ? fresh.shopCost : labour.trim() === '' ? undefined : Number(labour)
    await db.jobs.update(job.id, { parts, toolIds, status: 'Done', wasStatus: fresh.status, quick: undefined, doneAt: at, doneReading: done.reading, updatedAt: now(), shopCost: cost != null && Number.isFinite(cost) ? cost : undefined, ...(fresh.status === 'Paused' ? {} : { pausedReason: undefined, askAt: undefined }) })
    if (resets.length) await markRemindersDoneFromJob(resets.map((r) => r.id), { ...done, jobId: job.id, next: Object.fromEntries(resets.flatMap((r) => { const x = nextOf(r, done, mine[r.id]); return x ? [[r.id, x]] : [] })) })
    // After the job has its day: a lower number typed here stays on the project and never lowers the vehicle's miles.
    if (v && mileageId) await syncVehicleMileage(v.id)
    const unfix = await settleFlags(job.id, done)
    const undo = async () => {
      await unfix()
      await db.jobs.put(before.job)
      if (mileageId) await db.mileage.delete(mileageId)
      if (before.vehicle) await db.vehicles.put(before.vehicle)
      await db.reminders.bulkPut(before.rems.filter((r): r is Reminder => !!r))
      await db.tools.bulkPut(before.tools)
      if (made.length) await db.tools.bulkDelete(made)
      await unbuyAll?.()
      const { syncNotifications } = await import('../lib/remindersNotify'); await syncNotifications()
    }
    onClose()
    // After the sheet has gone, or the message would be drawn inside it and leave with it.
    setTimeout(() => showToast(tr('Project completed'), undo), 200)
    // Opened from a list: go and show the completed project, once the sheet's history entry is gone.
    if (!location.hash.startsWith(`#/jobs/${job.id}`)) setTimeout(() => nav(`/jobs/${job.id}`), 150)
  }

  /** "Remove": it comes off the wishlist too, unless another project still wants it. */
  async function dropWanted(id: string | undefined, was: Tool[]) {
    const t = id ? await db.tools.get(id) : undefined
    // A part that is "not owned" with no vehicle left is on no list but this project's.
    if (!t || !(t.state === 'wishlist' || (t.state === 'listed' && !t.fits?.length)) || (await wantedElsewhere(t.id, job.id)) || (await db.jobs.filter((x) => x.id !== job.id && x.status !== 'Done' && x.status !== 'Dropped' && x.toolIds.includes(t.id)).count())) return
    was.push(t)
    // On a vehicle's parts list: off the wishlist, still in Parts.
    if (await offWishlist(t)) return
    await keepDeleted('item', t.name, [{ table: 'tools', value: t }])
    await db.tools.delete(t.id)
  }

  return (
    <Sheet open title={job.title.length > 36 ? tr('Complete project') : tr('Complete {x}', { x: job.title })} onClose={onClose}>
      <form onSubmit={(e) => void complete(e)} className="flex flex-col gap-4">
        {notDone > 0 && <p className="text-[15px] text-warning flex items-center gap-2"><Icon name="warn" size={18} />{tr('{n} steps are not done', { n: notDone })}</p>}
        <div className="grid grid-cols-2 gap-2.5 items-start">
          <DateField label={tr('Date')} value={day} onChange={(d) => { setDay(d ?? todayDay()); setLower(false) }} quick={backChips()} max={todayDay()} />
          {v && <FormField label={v.unit === 'km' ? tr('Km') : tr('Mileage')}>
            <input className="box tabular" inputMode="numeric" placeholder={past ? tr('On that day') : undefined} value={milesShown(readingText)} onChange={(e) => { setReading(typedMiles(e.target.value)); setLower(false) }} /></FormField>}
        </div>
        {lower && <p role="status" className="text-[15px] text-warning -mt-2">{tr('That is lower than last time ({x}). Save it anyway?', { x: num(v!.mileage!) })}</p>}

        {never.length > 0 && <section>
          <h3 className="text-[15px] font-semibold">{tr('{n} items were never ticked', { n: never.length })}</h3>
          <ul className="flex flex-col gap-2 mt-2">{never.map((x) => (
            <li key={x.key} className="flex items-center gap-3">
              <span className="flex-1 min-w-0 break-words leading-snug">{neededName(x)}</span>
              <MenuButton<Left> label={x.name} value={leftOf(x.key)} onPick={(c) => setLeft({ ...left, [x.key]: c })} options={[
                { value: 'bought', label: tr('Bought (state)'), hint: tr('Goes to Owned and Spending') }, { value: 'keep', label: tr('Keep (choice)'), hint: tr('Stays on the wishlist') }, { value: 'remove', label: tr('Remove'), hint: tr('Off the wishlist too') }]} />
            </li>
          ))}</ul>
        </section>}

        {asked.length > 0 && <section>
          <h3 className="text-[15px] font-semibold">{tr('Materials')}</h3>
          <ul className="flex flex-col gap-3.5 mt-2">{asked.map((p) => {
            const t = itemOf(p.itemId)!, f = fateOf(p.id, t), counted = tracked(t)
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="flex-1 min-w-32"><span className="block break-words leading-snug">{p.name}</span>
                  <span className="block text-sm text-muted">{f === 'keep' ? (counted ? tr('{x} owned', { x: amountText(t.amount!, t.unit) }) : tr('Stays in Owned')) : counted && t.amount! > usedOf(p, t) ? tr('{x} left', { x: amountText(Number((t.amount! - usedOf(p, t)).toFixed(3)), t.unit) }) : tr('None left after this')}</span></span>
                <span className="ms-auto flex items-center gap-2">{f === 'used' && counted && <span className="flex items-center gap-2"><input className="box tabular !w-18 !px-3 text-end" inputMode="decimal" aria-label={tr('How much of {x} was used', { x: p.name })} value={amount[p.id] ?? String(usedOf(p, t))} onChange={(e) => { const x = e.target.value.replace(/[^\d.,]/g, ''); setAmount({ ...amount, [p.id]: Number(x.replace(',', '.')) > t.amount! ? String(t.amount) : x }) }} />{t.unit && t.unit !== 'pcs' && <span className="text-[15px] text-muted">{t.unit}</span>}</span>}
                <MenuButton<Fate> label={p.name} value={f} onPick={(x) => setFate({ ...fate, [p.id]: x })} options={[{ value: 'used', label: tr('Used') }, { value: 'keep', label: tr('Keep (choice)') }]} /></span>
              </li>
            )
          })}</ul>
        </section>}

        {shown.length > 0 && <section>
          <h3 className="text-[15px] font-semibold">{tr('Reminders to restart')}</h3>
          <ul className="flex flex-col gap-2">{shown.map((r) => (
            <li key={r.id}><label className="flex items-center gap-3 min-h-12 cursor-pointer">
              <input type="checkbox" className="checkbox" checked={isOn(r)} onChange={(e) => setRestart({ ...restart, [r.id]: e.target.checked })} />
              <span className="flex-1 min-w-0"><span className="block break-words">{r.title || kindLabel[r.kind]}</span><span className="block text-sm text-muted">{dueOf(r, v).text}</span></span>
            </label>
              {isOn(r) && <div className="pb-1"><NextFields r={r} v={v} done={done} mine={mine[r.id] ?? {}} onChange={(m) => setMine({ ...mine, [r.id]: m })} /></div>}</li>
          ))}</ul>
        </section>}

        {labour != null || job.shopCost != null ? <FormField label={tr('Labour cost ({c})', { c: currencySign() })}>
          <input className="box tabular" inputMode="decimal" autoFocus={labour === ''} value={labour ?? String(job.shopCost)} onChange={(e) => setLabour(typedMoney(e.target.value))} /></FormField> : null}
        {(others.length > 0 || (labour == null && job.shopCost == null)) && <div className="flex flex-wrap gap-x-5 -my-2 [&>*]:!ms-[-4px]">
          {labour == null && job.shopCost == null && <AddButton onClick={() => setLabour('')}>{tr('Labour cost')}</AddButton>}
          {others.length > 0 && <MenuButton label={tr('Another reminder')} className="add-btn" options={others.map((r) => ({ value: r.id, label: r.title || kindLabel[r.kind], hint: dueOf(r, v).text }))} onPick={(id) => setRestart({ ...restart, [id]: true })}><Icon name="add" size={20} />{tr('Another reminder')}</MenuButton>}
        </div>}

        <SaveButton disabled={busy}>{lower ? tr('Save it anyway') : tr('Complete project')}</SaveButton>
      </form>
    </Sheet>
  )
}
