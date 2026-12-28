import { useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Tool } from '../db'
import { Grade } from '../components/PartsTab'
import { useLeaveGuard } from '../components/Discard'
import { FactBox, FactCard, FactRow } from '../components/Facts'
import { GrowBox } from '../components/GrowBox'
import { Icon } from '../components/Icon'
import { Sheet, showToast } from '../components/inplace'
import { ItemIcon } from '../components/ItemIcon'
import { MenuButton } from '../components/MenuButton'
import { FormField, NoteBody, PageHead, SaveBar, SaveButton, SaveMore } from '../components/note'
import { useReturn } from '../lib/backStack'
import { fitOn, fitsShown, numbersOf, numberWords } from '../lib/fits'
import { addPart, oilHint, renameUse, groupNames } from '../lib/parts'
import { matches, parseQuery } from '../lib/search'
import { amountText, buyLines, kindOf, matchStuff, parseAmount, ranOut, tracked } from '../lib/stuff'
import { tr } from '../i18n'

const flat = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
/** Choices of the menu that aren't a group. */
const OTHER = '', NEW = '\u0000new', RENAME = '\u0000rename'

/** A part for one vehicle (D3-New): a new item that isn't owned yet, or one that is already there. */
export function NewPartPage() {
  const { id = '' } = useParams(), here = `/garage/${id}?tab=parts`
  const goTo = useReturn(), guard = useLeaveGuard(), nameBox = useRef<HTMLTextAreaElement>(null), busy = useRef(false)
  const [name, setName] = useState(''), [number, setNumber] = useState(''), [much, setMuch] = useState(''), [use, setUse] = useState(OTHER)
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null)
  const data = useLiveQuery(async () => {
    const v = await db.vehicles.get(id), tools = await db.tools.toArray(), vehicles = await db.vehicles.toArray()
    return { v, tools, vehicles, reminders: await db.reminders.where('vehicleId').equals(id).toArray(), wanted: new Set(buyLines(tools, await db.jobs.toArray(), vehicles).map((l) => l.item?.id)), categories: await db.categories.toArray() }
  }, [id])
  if (!data) return null
  const { v, tools } = data
  if (!v) return <PageHead title={tr('Vehicle not found')} back="/" />

  const names = groupNames(v.id, tools, data.reminders), group = tools.some((t) => (fitOn(t, v.id)?.use ?? '') === use && !!use)
  const wrong = !!much.trim() && !((parseAmount(much)?.amount ?? 0) > 0), same = tools.filter((t) => kindOf(t) !== 'tool' && flat(t.name) === flat(name)), twin = same.find((t) => fitOn(t, v.id)), there = same[0]
  // The same name again would be a second record: one on this list opens above, any other joins the list.
  const ok = !!name.trim() && !wrong && !twin
  // By its name, or by the number on the old part.
  const items = tools.filter((t) => kindOf(t) !== 'tool'), typed = number.trim().length > 3 ? parseQuery(number) : undefined
  const found = [...new Set([...(name.trim().length > 1 ? matchStuff(items, name) : []), ...(typed ? items.filter((t) => matches(typed, numberWords(t))) : [])])].slice(0, 5)
  const whereIs = (t: Tool) => fitOn(t, v.id) ? tr('Already on this list')
    : [t.state === 'owned' && !ranOut(t) ? tracked(t) ? tr('{x} owned', { x: amountText(t.amount!, t.unit) }) : tr('Owned') : data.wanted.has(t.id) ? tr('Wishlist') : tr('Not owned'),
      t.state === 'owned' ? t.where && t.where[0].toLocaleLowerCase() + t.where.slice(1) : fitsShown(t).map((f) => data.vehicles.find((x) => x.id === f.vehicleId)?.nickname).filter(Boolean).join(', ')].filter(Boolean).join(', ')

  async function save(item?: Tool, more = false) {
    if (busy.current || (item ? wrong || (more && !ok) : !ok)) return
    busy.current = true
    const { undo } = await addPart(v!, { itemId: item?.id, name, numbers: [{ number }], much, use })
    busy.current = false
    guard.release()
    showToast(item ? tr('Added to {x}', { x: v!.nickname }) : tr('Saved'), undo)
    if (!more) { goTo(here); return }
    setName(''); setNumber(''); setMuch('')
    nameBox.current?.focus()
  }
  const touch = <T,>(set: (x: T) => void) => (x: T) => { guard.touch(); set(x) }
  const words = (set: (x: string) => void) => (e: { target: { value: string } }) => touch(set)(e.target.value)
  return (
    <>
      <PageHead back={here} title={tr('New part')} sub={v.nickname} />
      <NoteBody>
        <form id="new-part" className="flex flex-col gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); if (e.target === e.currentTarget) void save(there) }}>
          <FactCard>
            <FactRow><FactBox label={tr('Name')}><GrowBox box={nameBox} autoFocus className="box-in !py-[10px]" autoComplete="off" value={name} onChange={words(setName)} /></FactBox></FactRow>
            {found.length > 0 && <div role="status" className="mb-3">
              <p className="text-sm text-muted">{found.every((t) => fitOn(t, v.id)) ? tr('Already there') : tr('Already there, tap to add')}</p>
              <ul>{found.map((t) => {
                const mine = !!fitOn(t, v.id), cls = 'w-full flex items-center gap-2.5 min-h-[60px] py-1.5 text-start'
                const inside = <><ItemIcon item={t} category={data.categories.find((c) => c.id === t.categoryId)} /><span className="flex-1 min-w-0"><span className="block font-semibold leading-snug break-words"><Grade name={t.name} /></span><span className="block text-sm leading-snug text-muted break-words">{[whereIs(t), !mine && numbersOf(t)[0]?.number].filter(Boolean).join(', ')}</span></span><Icon name={mine ? 'chevron' : 'add'} size={20} className={mine ? 'text-muted' : 'text-primary'} /></>
                return <li key={t.id} className="border-b border-neutral">{mine ? <Link to={`/stuff?item=${t.id}`} className={cls}>{inside}</Link> : <button type="button" className={cls} onClick={() => void save(t)}>{inside}</button>}</li>
              })}</ul>
            </div>}
            <FactRow><FactBox label={tr('Part number')}><GrowBox className="box-in !py-[10px]" autoComplete="off" placeholder={tr('Optional')} value={number} onChange={words(setNumber)} /></FactBox></FactRow>
            <FactRow pair>
              <FactBox label={tr('How much for {x}', { x: v.nickname })}><GrowBox className="box-in !py-[10px]" autoComplete="off" placeholder={oilHint(name, v) ?? '1'} value={much} onChange={words(setMuch)} /></FactBox>
              <FactBox as="div" label={tr('For what')}><MenuButton<string> className="box-in pick-box" label={tr('For what')} value={use}
                options={[...names.map((x) => ({ value: x, label: x })), ...(use && !names.includes(use) ? [{ value: use, label: use }] : []), { value: OTHER, label: tr('Other') }, { value: NEW, label: tr('New group…'), icon: 'add', tint: 'text-primary' }, ...(group ? [{ value: RENAME, label: tr('Rename {x}', { x: use }), icon: 'edit' as const, tint: 'text-primary' }] : [])]}
                // The closing menu drops its own step first.
                onPick={(x) => { if (x === NEW || x === RENAME) setTimeout(() => setNaming(x === NEW ? 'new' : 'rename'), 150); else touch(setUse)(x) }} /></FactBox>
            </FactRow>
            {wrong && <p role="status" className="text-[15px] text-warning pb-3 -mt-1">{tr('Type a number, such as 3 or 4 L.')}</p>}
          </FactCard>
          <SaveMore disabled={!ok} onClick={() => void save(there, true)} />
        </form>
      </NoteBody>
      <GroupName open={naming} was={naming === 'rename' ? use : ''} onClose={() => setNaming(null)} onSave={async (x) => {
        const old = use, was = naming
        setNaming(null); touch(setUse)(names.find((n) => n.toLocaleLowerCase() === x.toLocaleLowerCase()) ?? x)
        if (was === 'rename') { const undo = await renameUse(v.id, old, x); showToast(tr('Saved'), async () => { await undo(); setUse(old) }) }
      }} />
      <SaveBar form="new-part" disabled={!ok} back={here} />
    </>
  )
}

/** A name for a new group, or another one for a group: then every part in it follows. */
export function GroupName({ open, was, onClose, onSave }: { open: 'new' | 'rename' | null; was: string; onClose: () => void; onSave: (name: string) => void | Promise<void> }) {
  return (
    <Sheet open={!!open} title={open === 'rename' ? tr('Rename {x}', { x: was }) : tr('New group…').replace('…', '')} onClose={onClose}>
      {open && <GroupForm key={was} was={was} onSave={onSave} />}
    </Sheet>
  )
}
function GroupForm({ was, onSave }: { was: string; onSave: (name: string) => void | Promise<void> }) {
  const [text, setText] = useState(was), name = text.trim().replace(/\s+/g, ' ')
  return <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (name) void onSave(name) }}>
    <FormField label={tr('Name of the group')}><input autoFocus className="box" value={text} onChange={(e) => setText(e.target.value)} /></FormField>
    <SaveButton disabled={!name || name === was} />
  </form>
}
