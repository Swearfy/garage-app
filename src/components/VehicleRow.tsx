import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Vehicle } from '../db'
import { Icon } from './Icon'
import { usePhotoUrl } from '../lib/usePhoto'
import { kindIcon } from '../lib/vehicles'
import { loadDue, kindLabel } from '../lib/reminders'
import { boardSummary, jobsFor } from '../lib/board'
import { tr } from '../i18n'

/** Garage vehicle card: photo (or Add a photo panel), name, one line. */
export function VehicleRow({ v }: { v: Vehicle }) {
  const url = usePhotoUrl(v.photoId)
  // Nearest reminder first (Anya 22:21): "Oil and filter in 400 miles".
  const nearest = useLiveQuery(async () => (await loadDue(v.id)).find((x) => x.r.kind !== 'mileage' && (x.due.state === 'overdue' || x.due.state === 'soon' || x.due.state === 'ok')), [v.id])
  const doing = useLiveQuery(async () => (await jobsFor(v.id)).filter((j) => j.status === 'In progress').length, [v.id])
  const board = useLiveQuery(() => boardSummary(v.id), [v.id])
  // QA AN1/CH24: one card for every vehicle: a 136 px photo, or a same-size panel with the type icon and "Add a photo".
  // Then the name and ONE line: nearest reminder first, then how many jobs are in progress ("MOT in 57 days · 1 doing").
  const line = nearest
    ? [`${nearest.r.title || kindLabel[nearest.r.kind]} ${nearest.due.text.replace(tr('Due {when}', { when: '' }), '').toLowerCase()}`, doing ? tr('{n} doing', { n: doing }) : ''].filter(Boolean).join(' · ')
    : board || tr('Nothing planned yet')
  return (
    <Link to={`/garage/${v.id}`} className="block p-2 rounded-[20px] bg-base-200">
      <span className="block h-[136px] rounded-[14px] overflow-hidden bg-base-300">
        {url ? <img src={url} alt="" className="w-full h-full object-cover" />
          : <span className="w-full h-full flex flex-col items-center justify-center gap-1 text-muted"><Icon name={kindIcon[v.kind]} size={40} /><span className="text-sm">{tr('Add a photo')}</span></span>}
      </span>
      <span className="flex items-center gap-3 px-2 pt-2 pb-1">
        <span className="flex-1 min-w-0">
          <span className="block text-[19px] font-bold line-clamp-2">{v.nickname}</span>
          {v.owner && <span className="block text-sm text-muted">{tr('{name}\'s', { name: v.owner })}</span>}
          <span className={`block text-sm line-clamp-2 ${nearest && nearest.due.state !== 'ok' ? 'text-primary font-bold' : 'text-muted'}`}>{line}</span>
        </span>
        <Icon name="chevron" />
      </span>
    </Link>
  )
}
