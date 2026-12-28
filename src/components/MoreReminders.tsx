import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Vehicle } from '../db'
import { presetDistance } from '../lib/remindersPresets'
import { getTemplates, pickerItems, toVehicleUnit, type PickerItem } from '../lib/remindersTemplates'
import type { Reminder } from '../lib/reminders'
import { Icon } from './Icon'
import { Sheet } from './inplace'
import { NoteRow } from './note'
import { locale, num, tr } from '../i18n'

/** One thing from More, with your own numbers if you saved some, in the vehicle's unit. */
export type MoreItem = PickerItem & { dist?: number }

export function moreItems(v: Vehicle, templates: Awaited<ReturnType<typeof getTemplates>>): MoreItem[] {
  return pickerItems(v, templates).map((p) => ({ ...p, dist: p.mine || !p.preset ? toVehicleUnit(p.miles, v) : presetDistance(p.preset, v) }))
}

/** "Every 30,000 miles or 4 years". */
export function everyText(dist: number | undefined, months: number | undefined, unit: Vehicle['unit']) {
  const time = months ? (months % 12 === 0 ? tr('{n} year', { n: months / 12 }) : tr('{n} month', { n: months })) : ''
  return tr('Every {x}', { x: [dist ? `${num(dist)} ${unit === 'km' ? 'km' : tr('miles')}` : '', time].filter(Boolean).join(tr(' or ')) })
}

/** More (design R13): the general service reminders for this vehicle, one tap fills the form. */
export function MoreReminders({ open, v, have, onPick, onAdded, onClose }: { open: boolean; v: Vehicle; have: Reminder[]; onPick: (p: MoreItem) => void; onAdded: (r: Reminder) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const templates = useLiveQuery(() => getTemplates(), [])
  const word = q.trim().toLocaleLowerCase(locale())
  const rows = open && templates ? moreItems(v, templates).filter((p) => p.title.toLocaleLowerCase(locale()).includes(word)).sort((a, b) => a.title.localeCompare(b.title, locale())) : []
  // The same name, or the name its suggestion has now.
  const mine = (p: MoreItem) => have.find((r) => r.vehicleId === v.id && [p.title, p.preset?.title].some((t) => t?.toLocaleLowerCase(locale()) === r.title.trim().toLocaleLowerCase(locale())))
  return (
    <Sheet open={open} title={tr('More reminders')} onClose={onClose}>
      <label className="box flex items-center gap-2 !py-0 focus-within:!border-primary">
        <Icon name="search" size={20} className="text-muted shrink-0" />
        <input type="search" aria-label={tr('Search')} placeholder={tr('Search')} value={q} onChange={(e) => setQ(e.target.value)} className="flex-1 min-w-0 bg-transparent !outline-none min-h-11" />
      </label>
      <ul>{rows.map((p) => {
        const r = mine(p)
        return <li key={p.key}><NoteRow title={p.title} sub={everyText(p.dist, p.months, v.unit)} value={r ? tr('Added') : undefined} end="chevron" onClick={() => (r ? onAdded(r) : onPick(p))} /></li>
      })}</ul>
      {open && templates && rows.length === 0 && <p className="text-muted py-3">{tr('Nothing matches')}</p>}
      <p className="text-sm text-muted mt-3">{tr('General intervals, not for your model. Your handbook wins.')}</p>
    </Sheet>
  )
}
