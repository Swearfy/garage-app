import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { Icon } from './Icon'
import { JobCardRow, inOrder } from './ProjectBits'
import { openJotDown } from './JotDown'
import { tr } from '../i18n'

/** A vehicle's open jobs (v9: projects are jobs with stages now). */
export function VehicleWork({ vehicleId }: { vehicleId: string }) {
  const jobs = useLiveQuery(() => db.jobs.where('vehicleId').equals(vehicleId).filter((j) => j.status !== 'Done').toArray(), [vehicleId])
  if (!jobs) return null
  return (
    <>
      {jobs.length === 0 && <p className="text-muted mb-2">{tr('No open jobs.')}</p>}
      <ul>{inOrder(jobs).map((j) => <li key={j.id}><JobCardRow j={j} /></li>)}</ul>
      <div className="flex flex-wrap gap-2 mt-2">
        <button type="button" onClick={() => openJotDown(vehicleId)} className="btn btn-tonal"><Icon name="add" />{tr('Add job')}</button>
      </div>
    </>
  )
}

/** Summary for the fold: "3 open jobs". */
export function useVehicleWorkSummary(vehicleId: string) {
  return useLiveQuery(async () => {
    const j = await db.jobs.where('vehicleId').equals(vehicleId).filter((x) => x.status !== 'Done').count()
    return `${j} open job${j === 1 ? '' : 's'}`
  }, [vehicleId])
}
