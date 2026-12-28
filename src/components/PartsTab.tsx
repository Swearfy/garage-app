import { useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Vehicle } from '../db'
import { useBackCloses } from '../lib/backCloses'
import { numberWords } from '../lib/fits'
import { noBreak, partsOf, unwantPart, wantedText, wantParts, type PartGroup, type PartRow, type PartState } from '../lib/parts'
import { loadDue } from '../lib/reminders'
import { matches, parseQuery } from '../lib/search'
import { AddToProject } from './AddToProject'
import { Icon } from './Icon'
import { showToast } from './inplace'
import { SearchBox } from './ListBar'
import { AddButton, DockSlot } from './note'
import { Tap } from './Tap'
import { tr } from '../i18n'

const SEARCH_FROM = 13
const tone: Record<PartState, string> = { enough: 'text-success', wishlist: 'text-primary', some: 'text-warning', low: 'text-warning', none: '' }
const Status = ({ r }: { r: PartRow }) => (r.text ? <span className={`shrink-0 max-w-[45%] text-end text-sm leading-snug font-medium ${tone[r.state]}`}>{r.text}</span> : null)
/** A name with its grade (0W-20) in one piece. Copying it gives the normal hyphen. */
export const Grade = ({ name }: { name: string }) => <>{name.split(/(\d+W-\d+)/i).map((x, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{x}</span> : x))}</>
const Words = ({ r }: { r: PartRow }) => (
  <span className="flex-1 min-w-0"><span className="block font-semibold leading-snug break-words"><Grade name={r.name} /></span>{r.number && <span className="block text-sm leading-snug text-muted break-words">{r.number}</span>}</span>
)

/** What this vehicle takes, by what it is for (PAGE-RULES 15). Each row says what you have, and the cart adds only what is short. */
export function PartsTab({ v, picked, setPicked }: { v: Vehicle; /** selecting: which ones, by item id */ picked: Set<string> | null; setPicked: (s: Set<string> | null) => void }) {
  const nav = useNavigate(), slot = useContext(DockSlot)
  const [params, setParams] = useSearchParams(), q = params.get('q') ?? ''
  const [adding, setAdding] = useState(false)
  const groups = useLiveQuery(async () => partsOf(v, { tools: await db.tools.toArray(), jobs: await db.jobs.toArray(), vehicles: await db.vehicles.toArray(), due: await loadDue(v.id) }), [v])
  useBackCloses(!!picked && !adding, () => setPicked(null))
  if (!groups) return null
  const all = groups.flatMap((g) => g.rows), searching = all.length >= SEARCH_FROM && !!q.trim(), query = parseQuery(q)
  const shown = !searching ? groups : groups.map((g) => ({ ...g, rows: g.rows.filter((r) => matches(query, r.item.name, numberWords(r.item), g.title)) })).filter((g) => g.rows.length)
  // In the address, so Back from an item finds the same list.
  const search = (x: string) => setParams((old) => { const p = new URLSearchParams(old); if (x) p.set('q', x); else p.delete('q'); return p }, { replace: true })
  const box = all.length >= SEARCH_FROM && <div className="flex mt-1 mb-1.5"><SearchBox value={q} onChange={search} /></div>
  const nothing = all.length > 0 && !shown.length && <p className="text-muted py-4">{tr('Nothing matches')}</p>

  if (picked) {
    const visible = shown.flatMap((g) => g.rows), chosen = visible.filter((r) => picked.has(r.item.id))
    const flip = (rows: PartRow[], on: boolean) => { const next = new Set(picked); for (const r of rows) if (on) next.add(r.item.id); else next.delete(r.item.id); setPicked(next) }
    async function toWishlist() {
      const { added, owned, undo } = await wantParts(v, chosen)
      setPicked(null)
      showToast(added.length || owned ? owned ? tr('{n} added, {m} you already own', { n: added.length, m: owned }) : added.length === 1 ? tr('On your wishlist: {x}', { x: noBreak(wantedText(added[0])) }) : tr('{n} added to your wishlist', { n: added.length }) : tr('Already on your wishlist'), added.length ? undo : undefined)
    }
    return <>
      <div className="flex items-center gap-1 pt-[calc(8px+env(safe-area-inset-top))] pb-2">
        <button type="button" className="w-11 h-11 -ms-2.5 shrink-0 flex items-center justify-center" aria-label={tr('Stop selecting')} onClick={() => setPicked(null)}><Icon name="close" /></button>
        <h2 aria-live="polite" className="flex-1 min-w-0 text-[21px] leading-tight">{tr('{n} selected', { n: chosen.length })}</h2>
        <button type="button" className="link-btn" onClick={() => flip(visible, true)}>{tr('Select all')}</button>
      </div>
      {box}{nothing}
      {shown.map((g) => {
        const on = g.rows.every((r) => picked.has(r.item.id))
        return <GroupBox key={g.key} g={g} end={<button type="button" aria-pressed={on} aria-label={`${g.title}: ${on ? tr('Selected') : tr('Select {n}', { n: g.rows.length })}`} className={`link-btn shrink-0 ${on ? '!text-muted' : ''}`} onClick={() => flip(g.rows, !on)}>{on ? tr('Selected') : tr('Select {n}', { n: g.rows.length })}</button>}>
          {(r) => { const is = picked.has(r.item.id); return (
            <button type="button" role="checkbox" aria-checked={is} className={`flex items-center gap-3 min-h-[60px] py-1.5 border-b border-neutral w-[calc(100%+2rem)] -mx-4 px-4 text-start ${is ? 'bg-base-300' : ''}`} onClick={() => flip([r], !is)}>
              <span className={`w-[26px] h-[26px] shrink-0 rounded-full border-2 flex items-center justify-center ${is ? 'border-primary bg-primary text-primary-content' : 'border-muted'}`}>{is && <Icon name="check" size={18} />}</span>
              <Words r={r} /><Status r={r} />
            </button>) }}
        </GroupBox>
      })}
      {slot && createPortal(<div className="flex gap-2.5 py-1">
        <button type="button" data-savebar disabled={!chosen.length} className="btn choice !px-2 disabled:opacity-45" onClick={() => void toWishlist()}>{tr('Add to wishlist')}</button>
        <button type="button" disabled={!chosen.length} className="btn btn-primary flex-1 min-w-0 !px-2 !rounded-[10px] disabled:opacity-45" onClick={() => setAdding(true)}>{tr('Add to a project')}</button>
      </div>, slot)}
      <AddToProject v={v} items={chosen} open={adding} onClose={() => setAdding(false)} onDone={(undo, text) => { setAdding(false); setPicked(null); showToast(text, undo) }} />
    </>
  }

  // A project wants it, and it leaves the wishlist when that no longer needs it; or it was put there for no vehicle and fits several.
  const opens = (r: PartRow) => r.state === 'wishlist' && (r.project || (!r.item.carts?.length && (r.item.fits?.length ?? 0) > 1))
  async function cart(r: PartRow) {
    if (opens(r)) { nav(`/stuff?item=${r.item.id}`); return }
    if (r.state === 'wishlist') { showToast(noBreak(tr('Off your wishlist: {x}', { x: r.item.name })), await unwantPart(r.item, v.id)); return }
    showToast(noBreak(tr('On your wishlist: {x}', { x: wantedText(r) })), (await wantParts(v, [r])).undo)
  }
  return <>
    <div className="flex items-center gap-2 min-h-11 -mt-1">
      <h2 className="flex-1 min-w-0 text-[19px] leading-tight">{tr('Parts')}{all.length > 0 && <> <span className="tabular">{all.length}</span></>}</h2>
      {all.length > 0 && <button type="button" className="w-11 h-11 shrink-0 flex items-center justify-center text-primary" aria-label={tr('Select several')} onClick={() => { getSelection()?.removeAllRanges(); setPicked(new Set()) }}><Icon name="checklist" size={22} /></button>}
      <AddButton onClick={() => nav(`/garage/${v.id}/parts/new`)}>{tr('Part')}</AddButton>
    </div>
    {!all.length && <p className="text-muted pb-1">{tr('No parts yet')}</p>}
    {box}{nothing}
    {shown.map((g) => <GroupBox key={g.key} g={g}>{(r) => (
      <div className="flex items-center gap-2.5 min-h-[60px] py-1.5 border-b border-neutral">
        <Tap to={`/stuff?item=${r.item.id}`} className="flex-1 min-w-0 min-h-11 flex items-center gap-2.5"><Words r={r} /><Status r={r} /></Tap>
        {r.state === 'enough' ? <span className="w-11 h-11 shrink-0 flex items-center justify-center text-success"><Icon name="check" size={20} /></span>
          : <button type="button" aria-pressed={r.state === 'wishlist'} aria-label={opens(r) ? tr('On your wishlist: {x}', { x: r.item.name }) : r.state === 'wishlist' ? tr('Take {x} off your wishlist', { x: r.item.name }) : tr('Add {x} to wishlist', { x: r.item.name })}
              className={`w-11 h-11 shrink-0 rounded-[10px] border flex items-center justify-center ${r.state === 'wishlist' ? 'border-primary bg-primary text-primary-content' : 'border-neutral text-primary'}`} onClick={() => void cart(r)}><Icon name="cart" size={20} /></button>}
      </div>)}</GroupBox>)}
  </>
}

function GroupBox({ g, end, children }: { g: PartGroup; end?: React.ReactNode; children: (r: PartRow) => React.ReactNode }) {
  return <section className="mt-2">
    <div className="flex items-center gap-3 min-h-11"><h3 className="flex-1 min-w-0 font-display font-bold text-[17px] leading-tight break-words">{g.title}</h3>{end}</div>
    <ul>{g.rows.map((r) => <li key={r.item.id}>{children(r)}</li>)}</ul>
  </section>
}
