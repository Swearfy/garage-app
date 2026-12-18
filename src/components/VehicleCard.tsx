import { Link } from 'react-router'
import type { Vehicle } from '../db'
import { usePhotoUrl } from '../lib/usePhoto'
import { describe, kindIcon, distance } from '../lib/vehicles'
import { Icon } from './Icon'
import { QuickLook } from './QuickLook'
import { RemindersDue } from './RemindersDue'
import { VehicleWork, useVehicleWorkSummary } from './VehicleWork'
import { tr } from '../i18n'

/** Photo card: the vehicle's picture behind its key figures, with its jobs folded underneath. */
export function VehicleCard({ v }: { v: Vehicle }) {
  const url = usePhotoUrl(v.photoId)
  const summary = useVehicleWorkSummary(v.id)

  return (
    <article className="card bg-base-200 overflow-hidden">
      <Link to={`/garage/${v.id}`} className="relative block min-h-56 bg-neutral" aria-label={`Open ${v.nickname}`}>
        {url
          ? <img src={url} alt="" className="absolute inset-0 w-full h-full object-cover" />
          : <span className="absolute inset-0 flex items-center justify-center text-neutral-content opacity-40"><Icon name={kindIcon[v.kind]} size={96} /></span>}
        {/* Dark wash so white text stays readable on any photo. */}
        <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/50 to-black/10" />
        <span className="relative flex flex-col justify-end min-h-56 p-4 text-white">
          <span className="flex items-start justify-between gap-2">
            <span>
              <span className="block text-2xl font-bold">{v.nickname}</span>
              <span className="block opacity-90">{describe(v) || tr("No details yet")}</span>
            </span>
            {v.reg && <span className="font-mono font-bold bg-yellow-300 text-black px-2 py-1 rounded">{v.reg}</span>}
          </span>
          {v.mileage != null && <span className="block mb-2">{distance(v.mileage, v.unit)}</span>}
          <RemindersDue vehicleId={v.id} onPhoto />
          <QuickLook v={v} onPhoto />
        </span>
      </Link>

      {/* Mao: projects, then jobs not in a project */}
      <details className="collapse collapse-arrow rounded-none">
        <summary className="collapse-title font-bold">{tr('Projects and jobs')}{' '}<span className="font-normal text-muted">({summary})</span></summary>
        <div className="collapse-content"><VehicleWork vehicleId={v.id} /></div>
      </details>
    </article>
  )
}
