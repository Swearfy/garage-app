import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now } from '../db'
import { jotIdea } from '../lib/board'
import { matchStuff } from '../lib/stuff'
import { Icon } from './Icon'

/** Mark v9: "Jot down" bottom sheet (Anya v3 item 2). An idea lands on a board's Ideas; something to buy lands on To buy. */
export function JotDown({ open, onClose }: { open: boolean; onClose: () => void }) {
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
    setVid(((id) => (id === 'general' ? '' : id))(loc.pathname.match(/^\/garage\/([^/]+)$/)?.[1] ?? ''))
    setText(''); setKind('idea')
  }, [open, loc.pathname])

  if (!open) return null
  const vName = vehicles?.find((v) => v.id === vid)?.nickname
  const where = kind === 'idea' ? (vName ? `Goes to ${vName}'s board, under Ideas.` : 'Goes to the General board, under Ideas.') : `Goes on your Kit shopping list${vName ? ` (for ${vName})` : ''}.`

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
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60" onClick={onClose}>
      <form role="dialog" aria-modal="true" aria-labelledby="jot-h" onSubmit={save} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-base-200 rounded-t-[20px] p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3 mb-3">
          <Icon name="note" />
          <h2 id="jot-h" className="flex-1 text-xl font-bold">Jot down</h2>
          <button type="button" className="btn btn-text" onClick={onClose}>Cancel</button>
        </div>
        <label className="block mb-3"><span className="sr-only">What's on your mind?</span>
          <textarea autoFocus className="textarea w-full text-lg" rows={3} placeholder="What's on your mind?" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <fieldset className="mb-3"><legend className="text-sm font-bold mb-2">For (optional)</legend>
          <div className="flex flex-wrap gap-2">
            {vehicles?.map((v) => <button key={v.id} type="button" aria-pressed={vid === v.id} className={chip(vid === v.id)} onClick={() => setVid(v.id)}>{v.nickname}</button>)}
            <button type="button" aria-pressed={!vid} className={chip(!vid)} onClick={() => setVid('')}>General</button>
          </div>
        </fieldset>
        <fieldset className="mb-3"><legend className="text-sm font-bold mb-2">It's</legend>
          <div className="flex gap-2">
            <button type="button" aria-pressed={kind === 'idea'} className={chip(kind === 'idea')} onClick={() => setKind('idea')}>An idea</button>
            <button type="button" aria-pressed={kind === 'buy'} className={chip(kind === 'buy')} onClick={() => setKind('buy')}>Something to buy</button>
          </div>
        </fieldset>
        {matches.length > 0 && (
          <div className="mb-4" aria-live="polite">
            <p className="font-bold mb-1">Already in your Stuff</p>
            <ul>
              {matches.slice(0, 3).map((m) => (
                <li key={m.id}>
                  <button type="button" className="w-full min-h-11 flex items-center gap-3 text-left" onClick={() => { onClose(); nav(`/stuff/${m.id}`) }}>
                    <span className="flex-1 min-w-0">{m.name}</span>
                    <span className={m.state === 'owned' ? 'text-success' : 'text-primary'}>{m.state === 'owned' ? 'You have it' : 'On To buy'}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-muted text-sm">Tap one to open it, or Save to add a new one anyway.</p>
          </div>
        )}
        <p className="text-muted mb-4">{where}</p>
        <button className="btn btn-primary w-full">Save</button>
      </form>
    </div>
  )
}
