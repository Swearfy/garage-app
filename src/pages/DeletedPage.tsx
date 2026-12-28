import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { dayOf, db, today, type BinEntry } from '../db'
import { ConfirmDialog } from '../components/ui'
import { Icon } from '../components/Icon'
import { showToast } from '../components/inplace'
import { NoteBody, PageHead } from '../components/note'
import { listDeleted, parentOf, restoreDeleted, type BinKind } from '../lib/bin'
import { syncNotifications } from '../lib/remindersNotify'
import { shortDayFmt, tr } from '../i18n'

const words: Record<BinKind, string> = {
  project: tr('Project'), step: tr('Step'), item: tr('Item'), vehicle: tr('Vehicle'), reminder: tr('Reminder'), issue: tr('Issue'), expense: tr('Expense'),
  photo: tr('Photo'), sketch: tr('Sketch'), link: tr('Link'), record: tr('Service record'), mileage: tr('Mileage'),
}

/** Settings, Recently deleted (design/screens Z8): what was deleted in the last 30 days, and a way back. */
export function DeletedPage() {
  const [all, setAll] = useState(false)
  const list = useLiveQuery(async () => Promise.all((await listDeleted()).map(async (b) => ({ b, parent: await parentOf(b) }))).then((l) => l.filter((x) => x.b.kind !== 'step' || !x.parent.gone)), [])
  if (!list) return null
  async function restore(b: BinEntry) {
    if (!(await restoreDeleted(b.id))) return
    void syncNotifications()
    showToast(tr('Restored'))
  }
  return (
    <>
      <PageHead back="/settings" title={tr('Recently deleted')} sub={tr('Kept for 30 days')} />
      <NoteBody>
        {list.length === 0 && <p className="text-muted py-2">{tr('Nothing deleted in the last 30 days')}</p>}
        <ul>{list.map(({ b, parent }) => {
          const day = dayOf(b.at), kind = b.kind === 'step' && parent.name ? tr('Step in {x}', { x: parent.name }) : [words[b.kind as BinKind], parent.name].filter(Boolean).join(', ')
          return (
            <li key={b.id} className="note-line flex items-center gap-3 min-h-14 py-1.5">
              <span className="flex-1 min-w-0"><span className="block font-semibold leading-snug break-words">{b.title}</span>
                <span className="block mt-0.5 text-sm text-muted leading-snug">{kind}, {day === today() ? tr('deleted today') : tr('deleted {date}', { date: shortDayFmt(day) })}</span></span>
              {parent.gone ? parent.name && <span className="text-sm text-muted max-w-[45%] text-end">{tr('Restore {x} first', { x: parent.name })}</span>
                : <button type="button" className="link-btn shrink-0" aria-label={`${tr('Restore')}: ${b.title}`} onClick={() => void restore(b)}>{tr('Restore')}</button>}
            </li>
          )
        })}</ul>
        {list.length > 0 && <button type="button" className="link-btn !text-error mt-3" onClick={() => setAll(true)}><Icon name="trash" size={20} />{tr('Delete all now')}</button>}
      </NoteBody>
      <ConfirmDialog open={all} title={tr('Delete all of it for good?')} text={tr("These can't be restored after that.")} confirm={tr('Delete')} onConfirm={() => { setAll(false); void db.bin.clear() }} onCancel={() => setAll(false)} />
    </>
  )
}
