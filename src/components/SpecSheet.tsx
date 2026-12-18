import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { Icon } from './Icon'
import { tr } from '../i18n'

/** Link card for the vehicle page: opens the torque and fluids sheet and says how many figures still need checking. */
export function SpecSheet({ vehicleId }: { vehicleId: string }) {
  const rows = useLiveQuery(() => db.specRows.where('vehicleId').equals(vehicleId).toArray(), [vehicleId])
  if (!rows) return null
  const unsure = rows.filter((r) => !r.confirmed).length
  return (
    <Link to={`/garage/${vehicleId}/specs`} className="list-row-link">
      <span className="flex-1">
        <span className="block">{tr('Torque and fluids sheet')}</span>
        <span className="block text-sm opacity-80">
          {rows.length ? `${rows.length} figures${unsure ? ` · ${unsure} not confirmed` : ''}` : tr("No figures yet")}
        </span>
      </span>
      <Icon name="chevron" />
    </Link>
  )
}
