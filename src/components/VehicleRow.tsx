import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Vehicle } from '../db'
import { Icon } from './Icon'
import { usePhotoUrl } from '../lib/usePhoto'
import { describe, kindIcon } from '../lib/vehicles'
import { loadDue, kindLabel } from '../lib/reminders'
import { boardSummary } from '../lib/board'

/** Compact vehicle row for Garage: thumbnail, name, model, reg, mileage and how many things are due. */
export function VehicleRow({ v }: { v: Vehicle }) {
  const url = usePhotoUrl(v.photoId)
  // Nearest reminder first (Anya 22:21): "Oil and filter in 400 miles".
  const nearest = useLiveQuery(async () => (await loadDue(v.id)).find((x) => x.r.kind !== 'mileage' && (x.due.state === 'overdue' || x.due.state === 'soon' || x.due.state === 'ok')), [v.id])
  // Board summary, e.g. "2 doing · 1 paused · next: Rust".
  const board = useLiveQuery(() => boardSummary(v.id), [v.id])
  return (
    <Link to={`/garage/${v.id}`} className="block p-2 rounded-[20px] bg-base-200">
      {/* No photo yet: a small tile instead of a big empty box, so more vehicles fit above the fold. */}
      {url && <span className="block h-[136px] rounded-[14px] overflow-hidden bg-base-300"><img src={url} alt="" className="w-full h-full object-cover" /></span>}
      <span className={`flex items-center gap-3 px-2 ${url ? 'pt-2 pb-1' : 'py-2'}`}>
        {!url && <span className="w-14 h-14 shrink-0 rounded-[14px] bg-base-300 text-muted flex items-center justify-center"><Icon name={kindIcon[v.kind]} /></span>}
        <span className="flex-1 min-w-0">
          <span className="block text-[19px] font-bold line-clamp-2">{v.nickname}</span>
          <span className="block text-sm text-muted line-clamp-2">{[v.reg, describe(v)].filter(Boolean).join(' · ') || 'No details yet'}</span>
          {(nearest || board) && (
            <span className="block text-sm line-clamp-2">
              {nearest && <b className={nearest.due.state === 'ok' ? 'font-normal' : 'text-primary'}>{nearest.r.title || kindLabel[nearest.r.kind]}: {nearest.due.text.replace(/^Due /, '').toLowerCase()}</b>}
              {nearest && board && ' · '}{board}
            </span>
          )}
        </span>
        <Icon name="chevron" />
      </span>
    </Link>
  )
}
