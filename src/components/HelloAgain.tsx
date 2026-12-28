import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { answer, endHello, helloQuestions, saveGuess, useHello, type Question } from '../lib/helloAgain'
import { markDone } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { num, shortDayFmt, tr } from '../i18n'
import { showToast } from './inplace'
import { DoneDialog } from './ReminderRow'
import { MilesSheet } from './VehicleForms'

/** After a long break: at most three questions, one at a time, all of it gone with Skip all. */
export function HelloAgain() {
  const hello = useHello()
  return hello ? <Questions {...hello} /> : null
}

function Questions({ from, answered }: { from: string; answered: Question[] }) {
  const nav = useNavigate()
  const [typing, setTyping] = useState(false), [doneOpen, setDoneOpen] = useState(false)
  // Asked once, so an answer doesn't bring up the next vehicle or date.
  const [asked] = useState(() => helloQuestions(from))
  const x = useLiveQuery(() => asked, [asked])
  if (!x) return null
  const { miles, date, wishlist } = x
  // The date first: it matters most. One question at a time; an answer brings the next one.
  const all: Question[] = [...(date ? ['date' as const] : []), ...(miles ? ['miles' as const] : []), ...(wishlist ? ['bought' as const] : [])]
  const left = all.filter((q) => !answered.includes(q)), now = left[0]
  if (!now) return null
  const next = (q: Question) => { if (left.length > 1) answer(q); else endHello() }
  const notYet = (q: Question, label = tr('Not yet')) => <button type="button" className="choice" onClick={() => next(q)}>{label}</button>
  return (
    <section aria-label={tr('Hello again')} className="mt-2.5 rounded-[14px] border border-neutral px-3.5 pt-1 pb-3.5">
      <div className="flex items-center gap-1"><h2 className="flex-1 text-lg">{tr('Hello again')}</h2>
        <span className="text-sm text-muted tabular">{tr('{a} of {n}', { a: all.indexOf(now) + 1, n: all.length })}</span>
        <button type="button" className="link-btn !px-2 -me-2" onClick={endHello}>{tr('Skip all')}</button></div>
      {now === 'date' && <Ask text={tr('{x} was due {date}. Is it done?', { x: [date!.v?.nickname, date!.r.title].filter(Boolean).join(': '), date: shortDayFmt(date!.due.date!) })}>
        <button type="button" className="choice" onClick={() => setDoneOpen(true)}>{tr('Yes, enter date')}</button>{notYet('date')}
      </Ask>}
      {now === 'miles' && <Ask text={miles!.guess ? tr(miles!.v.unit === 'km' ? '{name}: about {x} km now?' : '{name}: about {x} miles now?', { name: miles!.v.nickname, x: num(miles!.guess) }) : tr(miles!.v.unit === 'km' ? '{name}: how many km now?' : '{name}: how many miles now?', { name: miles!.v.nickname })}>
        {miles!.guess && <button type="button" className="choice" onClick={async () => { const undo = await saveGuess(miles!.v, miles!.guess!); next('miles'); showToast(tr('Saved'), undo) }}>{tr('About right')}</button>}
        <button type="button" className="choice" onClick={() => setTyping(true)}>{tr('Type it in')}</button>{notYet('miles')}
      </Ask>}
      {now === 'bought' && <Ask text={tr('Bought anything while you were away?')}>
        <button type="button" className="choice" onClick={() => { next('bought'); nav('/stuff?tab=buy') }}>{tr('Yes, tick it off')}</button>{notYet('bought', tr('No'))}
      </Ask>}
      {miles && <MilesSheet v={miles.v} open={typing} onClose={() => setTyping(false)} onSaved={() => next('miles')} />}
      {date && <DoneDialog askDate open={doneOpen} r={date.r} v={date.v} onClose={() => setDoneOpen(false)} onSave={async (o) => {
        setDoneOpen(false); const undo = await markDone(date.r, date.v, o); void syncNotifications(); next('date')
        showToast(tr('Saved'), async () => { await undo(); void syncNotifications() })
      }} />}
    </section>
  )
}

const Ask = ({ text, children }: { text: string; children: ReactNode }) => <div><p className="mb-2">{text}</p><div className="flex gap-2">{children}</div></div>
