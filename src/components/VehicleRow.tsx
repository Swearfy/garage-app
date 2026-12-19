import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Vehicle } from '../db'
import { Icon } from './Icon'
import { usePhotoUrl } from '../lib/usePhoto'
import { kindIcon, distance, roadStatus } from '../lib/vehicles'
import { loadDue, kindLabel } from '../lib/reminders'
import { boardSummary, jobsFor } from '../lib/board'
import { tr } from '../i18n'

/** Garage vehicle tile (final look K1+): 112 px photo with status + mileage chips, then name and one muted line. */
export function VehicleRow({ v }: { v: Vehicle }) {
  const url = usePhotoUrl(v.photoId)
  // Nearest reminder first (Anya 22:21): "Oil and filter in 400 miles".
  const nearest = useLiveQuery(async () => (await loadDue(v.id)).find((x) => x.r.kind !== 'mileage' && (x.due.state === 'overdue' || x.due.state === 'soon' || x.due.state === 'ok')), [v.id])
  const doing = useLiveQuery(async () => (await jobsFor(v.id)).filter((j) => j.status === 'In progress').length, [v.id])
  const board = useLiveQuery(() => boardSummary(v.id), [v.id])
  const line = nearest
    ? [`${nearest.r.title || kindLabel[nearest.r.kind]} ${nearest.due.text.replace(tr('Due {when}', { when: '' }), '').toLowerCase()}`, doing ? tr('{n} doing', { n: doing }) : ''].filter(Boolean).join(' · ')
    : board || tr('Nothing planned yet')
  const st = roadStatus(v)
  return (
    <Link to={`/garage/${v.id}`} className="flex flex-col h-full rounded-lg bg-base-200 overflow-hidden">
      <span className="relative block h-[112px] bg-base-300 shrink-0">
        {url ? <img src={url} alt="" className="w-full h-full object-cover" />
          : <span className="w-full h-full flex items-center justify-center text-muted"><Icon name={kindIcon[v.kind]} size={36} /></span>}
        <span className="photo-chip absolute top-2 left-2"><span className="status-dot" style={{ background: st.color }} />{st.word}</span>
        {v.mileage != null && <span className="photo-chip absolute bottom-2 left-2 tabular">{distance(v.mileage, v.unit)}</span>}
      </span>
      <span className="block p-3">
        <span className="block font-display text-[20px] leading-tight text-strong line-clamp-2">{v.nickname}</span>
        {v.owner && <span className="block text-sm text-muted">{tr('{name}\'s', { name: v.owner })}</span>}
        <span className={`block text-sm line-clamp-2 mt-0.5 ${nearest && nearest.due.state !== 'ok' ? 'text-primary font-bold' : 'text-muted'}`}>{line}</span>
      </span>
    </Link>
  )
}
