import { useEffect, useState } from 'react'
import { gbp, type Job, type Tool } from '../db'
import { amountText, kindOf, matchStuff, mergedItem, otherPlaceNote, priceOf, twoPlaces, typeOf, type MergePlace } from '../lib/stuff'
import { Icon } from './Icon'
import { Sheet } from './inplace'
import { Chip } from './note'
import { tr } from '../i18n'

const howMuch = (t: Tool) => (kindOf(t) !== 'material' ? '' : t.amount != null ? amountText(t.amount, t.unit) : t.ownedDetail ?? '')
/** "multi meter" and "multimeter" are one name. */
const tight = (s: string) => s.toLowerCase().replace(/[\s\-_/.]/g, '')
/** Words that say what a thing is: no sizes, no short words. */
const words = (s: string) => s.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 2)

/** Merge duplicates (Y7, Y8): pick the same thing, see what comes out, then agree. The one you pick stays. */
export function MergeSheet({ item, tools, jobs, jobLabel, open, onClose, onMerge }: { item: Tool; tools: Tool[]; jobs: Job[]; jobLabel: (j: Job) => string; open: boolean; onClose: () => void; onMerge: (into: Tool, place: MergePlace) => void }) {
  const [q, setQ] = useState(''), [into, setInto] = useState<Tool | null>(null), [place, setPlace] = useState<MergePlace>('both')
  useEffect(() => { if (open) { setQ(''); setInto(null); setPlace('both') } }, [open])
  const others = tools.filter((t) => t.id !== item.id && typeOf(t) === typeOf(item))
  const mine = words(item.name)
  const list = (q.trim() ? others.filter((t) => matchStuff([t], q).length) : others.filter((t) => words(t.name).some((w) => mine.includes(w)) || tight(t.name) === tight(item.name)))
    .sort((a, b) => Number(a.state !== 'owned') - Number(b.state !== 'owned') || a.name.localeCompare(b.name))
  const out = into && mergedItem(item, into)
  const on = into ? jobs.filter((j) => [item.id, into.id].some((id) => j.toolIds.includes(id) || j.parts.some((p) => p.itemId === id))) : []
  const two = !!into && twoPlaces(item, into)
  const line = (label: string, value?: string) => value && <div className="note-row note-line"><span className="w-[116px] shrink-0 text-sm text-muted">{label}</span><span className="flex-1 min-w-0 break-words py-1">{value}</span></div>
  return (
    <Sheet open={open} title={into ? tr('Merge into {x}?', { x: into.name }) : tr('Same as another item?')} onClose={onClose}>
      {into && out ? <>
        {line(tr('How much'), howMuch(out))}
        {!two && line(tr('Where'), out.where)}
        {line(tr('Price paid'), out.paid != null ? gbp(out.paid) : undefined)}
        {line(tr('Projects'), on.map(jobLabel).join('; '))}
        {two && <div role="group" aria-label={tr('They are in two places. Where are they now?')} className="mt-3">
          <span className="block text-sm text-muted mb-1.5">{tr('They are in two places. Where are they now?')}</span>
          <div className="flex flex-wrap gap-2"><Chip on={place === 'from'} onClick={() => setPlace('from')}>{item.where}</Chip><Chip on={place === 'into'} onClick={() => setPlace('into')}>{into.where}</Chip><Chip on={place === 'both'} onClick={() => setPlace('both')}>{tr('Both')}</Chip></div>
          {place === 'both' && <p className="text-sm text-muted mt-2">{tr('Both adds "{x}" to the notes.', { x: otherPlaceNote(item) })}</p>}
        </div>}
        <p className="text-sm text-muted my-3">{tr('{x} stays. {y} is removed, and its details fill anything empty.', { x: into.name, y: item.name })}</p>
        <button type="button" className="btn btn-primary w-full !rounded-[10px]" onClick={() => onMerge(into, place)}>{tr('Merge')}</button>
      </> : <>
        <p className="text-sm text-muted mb-3">{tr('Which one is the same as {x}?', { x: item.name })}</p>
        <label className="box flex items-center gap-2 !py-0 focus-within:!border-primary"><Icon name="search" size={20} className="text-muted shrink-0" />
          <input type="search" aria-label={tr('Search')} placeholder={tr('Search')} value={q} onChange={(e) => setQ(e.target.value)} className="flex-1 min-w-0 bg-transparent !outline-none min-h-11" /></label>
        {list.length === 0 && <p className="text-muted py-3">{q.trim() ? tr('Nothing matches') : tr('No similar items. Search for one.')}</p>}
        <ul>{list.map((t) => {
          const sub = t.state === 'owned' ? [howMuch(t), t.where].filter(Boolean).join(', ') : priceOf(t) != null ? gbp(priceOf(t)!) : ''
          return <li key={t.id}><button type="button" className="note-row note-line" onClick={() => setInto(t)}>
            <span className="flex-1 min-w-0 py-1"><span className="block font-semibold leading-snug break-words">{t.name}</span>{sub && <span className="block text-sm text-muted">{sub}</span>}</span>
            {t.state === 'owned' ? <span className="flex items-center gap-1.5 text-sm font-semibold text-success"><Icon name="check" size={18} />{tr('Got')}</span> : t.state === 'listed' ? <span className="text-sm font-semibold text-muted">{tr('Not owned')}</span> : <span className="flex items-center gap-1.5 text-sm font-semibold text-primary"><Icon name="cart" size={18} />{tr('To buy')}</span>}
          </button></li>
        })}</ul>
      </>}
    </Sheet>
  )
}
