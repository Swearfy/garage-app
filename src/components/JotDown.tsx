import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now } from '../db'
import { jotIdea } from '../lib/board'
import { matchStuff } from '../lib/stuff'
import { Sheet } from './inplace'
import { tr } from '../i18n'

// Mark 18 Dec: one Jot down for the app, so "Add job" on a vehicle opens it with that vehicle picked.
let jotOpen: { vid?: string } | null = null
const jsubs = new Set<() => void>()
const jemit = () => jsubs.forEach((f) => f())
export function openJotDown(vehicleId?: string) { jotOpen = { vid: vehicleId }; jemit() }
export function closeJotDown() { jotOpen = null; jemit() }
export function useJotDown() { return useSyncExternalStore((f) => { jsubs.add(f); return () => jsubs.delete(f) }, () => jotOpen) }

/** Mark v9: "Jot down" bottom sheet (Anya v3 item 2). An idea lands on a board's Ideas; something to buy lands on To buy. */
export function JotDown({ open, preset, onClose }: { open: boolean; preset?: string; onClose: () => void }) {
  const loc = useLocation()
  const nav = useNavigate()
  const vehicles = useLiveQuery(() => db.vehicles.orderBy('nickname').filter((v) => !v.archived).toArray(), [])
  const [text, setText] = useState('')
  const [vid, setVid] = useState('')
  const [kind, setKind] = useState<'idea' | 'buy'>('idea')
  const stuff = useLiveQuery(() => db.tools.toArray(), [])
  // Rule 12: look in Stuff first, so the same oil or filter isn't added twice.
  const matches = kind === 'buy' && stuff ? matchStuff(stuff, text) : []

  // Opened from a vehicle page: that vehicle is preselected.
  useEffect(() => {
    if (!open) return
    setVid(preset ?? ((id) => (id === 'general' ? '' : id))(loc.pathname.match(/^\/garage\/([^/]+)$/)?.[1] ?? ''))
    setText(''); setKind('idea')
  }, [open, preset, loc.pathname])

  if (!open) return null
  const vName = vehicles?.find((v) => v.id === vid)?.nickname
  const where = kind === 'idea' ? (vName ? tr("Goes to {x}'s board, under Ideas.", { x: vName }) : tr('Goes to the General board, under Ideas.')) : (vName ? tr('Goes on your Kit shopping list (for {x}).', { x: vName }) : tr('Goes on your Kit shopping list.'))

  async function save(e: FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    if (kind === 'idea') {
      await jotIdea(t, vid || undefined)
      onClose()
      nav(`/garage/${vid || 'general'}?lane=ideas`)
    } else {
      const cat = await db.categories.orderBy('order').first()
      await db.tools.add({ id: newId(), name: t, categoryId: cat?.id ?? '', state: 'wishlist', kind: 'material', vehicleId: vid || undefined, createdAt: now(), updatedAt: now() })
      onClose()
      nav('/stuff?tab=buy')
    }
  }

  const chip = (on: boolean) => `min-h-11 px-4 rounded-xl border font-bold ${on ? 'bg-base-content text-base-100 border-base-content' : 'border-neutral'}`
  return (
    // shadcn Sheet (18 Dec), like every other sheet: focus stays inside, returns to Jot down on close.
    <Sheet open title={tr('Quick add')} onClose={onClose}>
      <form onSubmit={save}>
        <label className="block mb-3"><span className="block text-sm font-bold mb-1">{tr('What is it?')}</span>
          <textarea autoFocus className="textarea w-full text-lg" rows={3} placeholder={tr('e.g. Check sill rust')} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <fieldset className="mb-3"><legend className="text-sm font-bold mb-2">{tr('For (optional)')}</legend>
          <div className="flex flex-wrap gap-2">
            {vehicles?.map((v) => <button key={v.id} type="button" aria-pressed={vid === v.id} className={chip(vid === v.id)} onClick={() => setVid(v.id)}>{v.nickname}</button>)}
            <button type="button" aria-pressed={!vid} className={chip(!vid)} onClick={() => setVid('')}>{tr('General')}</button>
          </div>
        </fieldset>
        <fieldset className="mb-3"><legend className="text-sm font-bold mb-2">{tr('It\'s')}</legend>
          <div className="flex gap-2">
            <button type="button" aria-pressed={kind === 'idea'} className={chip(kind === 'idea')} onClick={() => setKind('idea')}>{tr('An idea')}</button>
            <button type="button" aria-pressed={kind === 'buy'} className={chip(kind === 'buy')} onClick={() => setKind('buy')}>{tr('Something to buy')}</button>
          </div>
        </fieldset>
        {matches.length > 0 && (
          <div className="mb-4" aria-live="polite">
            <p className="font-bold mb-1">{tr('Already in your Stuff')}</p>
            <ul>
              {matches.slice(0, 3).map((m) => (
                <li key={m.id}>
                  <button type="button" className="w-full min-h-11 flex items-center gap-3 text-left" onClick={() => { onClose(); nav(`/stuff/${m.id}`) }}>
                    <span className="flex-1 min-w-0">{m.name}</span>
                    <span className={m.state === 'owned' ? 'text-success' : 'text-primary'}>{m.state === 'owned' ? tr("You have it") : tr("On To buy")}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-muted text-sm">{tr('Tap one to open it, or Save to add a new one anyway.')}</p>
          </div>
        )}
        <p className="text-muted mb-4">{where}</p>
        <button className="btn btn-primary w-full">{kind === 'idea' ? (vName ? tr("Save to {x}'s ideas", { x: vName }) : tr('Save to General ideas')) : tr("Add to Kit shopping")}</button>
      </form>
    </Sheet>
  )
}
