import { useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { loadDue } from './reminders'
import { useRemembered } from '../components/ui'
import { tr } from '../i18n'

/** Shared by the Reminders tab and its "Later and done" page: remembered vehicle chip + the filtered list. */
export function useReminderView() {
  const [params] = useSearchParams()
  const [remembered, setFilter] = useRemembered<string>('reminders.vehicle', 'all')
  const filter = params.get('vehicle') ?? remembered
  const all = useLiveQuery(async () => { await db.vehicles.count(); await db.mileage.count(); return loadDue() }, [])
  const vehicles = [...new Map((all ?? []).filter((x) => x.v).map((x) => [x.v!.id, x.v!])).values()].sort((a, b) => a.nickname.localeCompare(b.nickname))
  const current = filter === 'all' || vehicles.some((v) => v.id === filter) ? filter : 'all'
  const list = (all ?? []).filter((x) => current === 'all' || x.v?.id === current)
  const chips = [{ value: 'all', label: tr('All') }, ...vehicles.map((v) => ({ value: v.id, label: v.nickname }))]
  return { all, list, current, setFilter, chips, showChips: vehicles.length > 1, showVehicle: current === 'all' }
}
