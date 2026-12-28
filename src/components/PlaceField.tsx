import { useState } from 'react'
import { usePlaces } from '../lib/kitManage'
import { samePlace } from '../lib/kitFilter'
import { GrowBox } from './GrowBox'
import { Icon } from './Icon'
import { PickerList, Sheet } from './inplace'
import { tr } from '../i18n'

/**
 * Where it is kept: type a new location, or pick one of yours from the list. The browser's own suggestions only showed
 * locations matching what was already typed, and nothing at all in some app frames.
 * `inTile`: only the box, for a tile that has the name on it already; `todo` marks it as still missing.
 */
export function PlaceField({ label, value, placeholder, onChange, inTile, todo }: { label: string; value: string; placeholder?: string; onChange: (v: string) => void; inTile?: boolean; todo?: boolean }) {
  const places = usePlaces() ?? []
  const [open, setOpen] = useState(false)
  const input = (
    <span className="relative block w-full">
      <GrowBox className={`${inTile ? 'box-in !py-[10px]' : 'box'} ${todo ? 'todo' : ''} ${places.length ? '!pe-11 max-[359px]:!pe-8' : ''}`} autoComplete="off" aria-label={inTile ? label : undefined} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {places.length > 0 && <button type="button" className="absolute end-0 inset-y-0 w-11 flex items-center justify-center max-[359px]:justify-end max-[359px]:pe-1.5 text-muted" aria-label={tr('Pick a location')} aria-haspopup="dialog" onClick={(e) => { e.preventDefault(); setOpen(true) }}><Icon name="expand" size={20} /></button>}
    </span>
  )
  return (
    <div className="min-w-0 flex-1">
      {inTile ? input : <label className="block"><span className="block text-sm text-muted mb-1">{label}</span>{input}</label>}
      <Sheet open={open} title={label} onClose={() => setOpen(false)}>
        <PickerList value={places.find((p) => samePlace(p.name, value))?.name ?? ''} options={[...places.map((p) => ({ value: p.name, label: p.name })), { value: '', label: tr('None') }]} onPick={(v) => { onChange(v); setOpen(false) }} />
      </Sheet>
    </div>
  )
}
