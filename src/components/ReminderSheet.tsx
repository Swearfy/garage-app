import { useSyncExternalStore, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp } from '../db'
import { dueOf, kindLabel, parseDay, type Reminder } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { InlineText, Sheet, saveWithUndo, showToast } from './inplace'
import { ReminderIcon } from './ReminderIcon'
import { SheetActions } from './ui'
import { openForm } from './FormSheet'
import { locale } from '../i18n'
import { tr } from '../i18n'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-center gap-3 min-h-12"><dt className="text-muted w-[120px] shrink-0">{label}</dt><dd className="flex-1 min-w-0">{children}</dd></div>
}

// One sheet for the whole app, so it stays open when an edit moves the reminder to another list (Due soon → Coming up).
let openId: string | null = null
const subs = new Set<() => void>()
export function openReminder(id: string | null) { openId = id; subs.forEach((f) => f()) }
export function ReminderSheetHost() {
  const id = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => openId)
  return <ReminderSheet id={id} onClose={() => openReminder(null)} />
}

const dayText = (d: string) => parseDay(d).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * Mark (Anya 22:45, build order step 4): a reminder opens as a sheet, not a page. Its details edit in place
 * with "Saved · Undo"; phone alerts are rescheduled after every change. The full form stays behind "More details"
 * for the rarer rules (alert timing, source, confidence).
 */
export function ReminderSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const r = useLiveQuery(() => (id ? db.reminders.get(id) : undefined), [id])
  const v = useLiveQuery(() => (r?.vehicleId ? db.vehicles.get(r.vehicleId) : undefined), [r?.vehicleId])
  if (!id || !r) return null
  const unit = v?.unit === 'km' ? 'km' : 'miles'
  const save = async (patch: Partial<Reminder>) => { await saveWithUndo(db.reminders, r.id, patch); void syncNotifications() }
  const num = (x: string) => { const n = Number(x.replace(/[£,\s]/g, '')); return x && n >= 0 ? n : undefined }
  const due = dueOf(r, v)
  const repeats = r.kind === 'service' || r.kind === 'other'
  const dated = r.kind === 'mot' || r.kind === 'tax' || r.kind === 'insurance' || r.kind === 'other'
  return (
    <Sheet open title={r.title.trim().toLowerCase() === kindLabel[r.kind].toLowerCase() ? tr("Reminder") : kindLabel[r.kind]} onClose={onClose}>
      <div className="flex items-center gap-3 mb-3">
        <ReminderIcon r={r} due={due} size={48} />
        <span className="flex-1 min-w-0">
          <span className="block text-lg font-bold">
            <InlineText label={tr('Name')} value={r.title} onSave={(x) => { if (x) return save({ title: x }) }} inputClass="text-lg font-bold" />
          </span>
          <span className="block text-muted">{v ? `${v.nickname} · ` : ''}{r.off ? tr("Not needed (off)") : due.text}</span>
        </span>
      </div>

      <dl className="mb-4 divide-y divide-neutral border-y border-neutral">
        {repeats && <Row label={`Every (${unit})`}><InlineText type="number" label={`Every, in ${unit}`} placeholder={tr('Not set')} value={r.every?.toString()}
          format={(x) => `${Number(x).toLocaleString(locale())} ${unit}`} onSave={(x) => save({ every: num(x) })} /></Row>}
        {repeats && <Row label={tr('Every (months)')}><InlineText type="number" label={tr('Every, in months')} placeholder={tr('Not set')} value={r.everyMonths?.toString()}
          format={(x) => `${x} ${x === '1' ? 'month' : 'months'}`} onSave={(x) => save({ everyMonths: num(x) })} /></Row>}
        {repeats && <Row label={tr('Last done at')}><InlineText type="number" label={`Last done at, in ${unit}`} placeholder={tr('Not set')} value={r.lastDoneReading?.toString()}
          format={(x) => `${Number(x).toLocaleString(locale())} ${unit}`} onSave={(x) => save({ lastDoneReading: num(x) })} /></Row>}
        {repeats && <Row label={tr('Last done on')}><InlineText type="date" label={tr('Last done on')} placeholder={tr('Not set')} value={r.lastDoneAt?.slice(0, 10)}
          format={dayText} onSave={(x) => save({ lastDoneAt: x || undefined })} /></Row>}
        {dated && <Row label={r.kind === 'mot' ? tr("Due on") : r.kind === 'other' ? tr("Date") : tr("Ends on")}><InlineText type="date" label={tr('Date')} placeholder={tr('Add a date')} value={r.dueDate}
          format={dayText} onSave={(x) => save({ dueDate: x || undefined })} /></Row>}
        {(r.kind === 'tax' || r.kind === 'insurance') && <Row label={r.payment === 'monthly' ? tr("Per month") : tr("Cost")}><InlineText type="number" label={tr('Cost')} placeholder={tr('Not added')} value={r.amount?.toString()}
          format={(x) => gbp(Number(x))} onSave={(x) => save({ amount: num(x) })} /></Row>}
      </dl>

      <div className="mb-4">
        <span className="block text-muted mb-1">{tr('Notes')}</span>
        <InlineText multiline label={tr('Notes')} value={r.notes} placeholder={tr('Add a note')} onSave={(x) => save({ notes: x || undefined })} />
      </div>

      <SheetActions actions={[
        { label: r.off ? 'Turn back on' : 'Not needed', icon: 'bellOff', onClick: () => save({ off: r.off ? undefined : true }) },
        { label: tr('More details'), icon: 'tune', onClick: () => { onClose(); openForm({ kind: 'reminder', id: r.id }, true) } },
      ]} onDelete={async () => {
        const before = r
        onClose()
        await db.reminders.delete(r.id); void syncNotifications()
        showToast('Deleted', async () => { await db.reminders.put(before); void syncNotifications() })
      }} />
    </Sheet>
  )
}
