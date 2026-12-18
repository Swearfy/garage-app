import type { Vehicle } from '../db'
import type { Confidence } from './reminders'

/** Suggested defaults from research/service-intervals.md. Suggestions only: the maker's schedule wins. */
export interface Preset {
  key: string; title: string; miles?: number; km?: number; months?: number
  confidence: Confidence; for: 'car' | 'bike'; note?: string
  /** Skipped for electric vehicles. */ notEV?: boolean; petrolOnly?: boolean; dieselOnly?: boolean
  /** Off by default: only some vehicles need it. */ optIn?: boolean
}

export const presetSource = 'Suggested from RAC, Haynes, Carwow and maker schedules (research/service-intervals.md). Check your handbook.'

export const presets: Preset[] = [
  // Cars and vans
  { key: 'service', title: 'Full service', miles: 12000, km: 19300, months: 12, confidence: 'medium', for: 'car' },
  { key: 'oil', title: 'Oil and filter', miles: 10000, km: 16000, months: 12, confidence: 'medium', for: 'car', notEV: true },
  { key: 'oil-ll', title: 'Oil and filter (long-life)', miles: 18000, km: 29000, months: 24, confidence: 'medium', for: 'car', notEV: true, optIn: true, note: 'Only if your car is set to long-life oil.' },
  { key: 'interim', title: 'Interim service', miles: 6000, km: 9700, months: 6, confidence: 'medium', for: 'car', optIn: true, note: 'For high mileage.' },
  { key: 'brake-fluid', title: 'Brake fluid', months: 24, confidence: 'high', for: 'car' },
  { key: 'cabin', title: 'Cabin (pollen) filter', miles: 12000, km: 19300, months: 24, confidence: 'medium', for: 'car' },
  { key: 'air', title: 'Air filter', miles: 30000, km: 48000, months: 48, confidence: 'low', for: 'car', notEV: true },
  { key: 'fuel-filter', title: 'Diesel fuel filter', miles: 30000, km: 48000, months: 24, confidence: 'low', for: 'car', dieselOnly: true },
  { key: 'plugs', title: 'Spark plugs', miles: 60000, km: 96600, months: 60, confidence: 'low', for: 'car', petrolOnly: true },
  { key: 'cambelt', title: 'Timing belt', miles: 60000, km: 96600, months: 60, confidence: 'medium', for: 'car', notEV: true, optIn: true, note: 'Only for engines with a belt.' },
  { key: 'aux-belt', title: 'Auxiliary belt', miles: 50000, km: 80500, months: 48, confidence: 'low', for: 'car', notEV: true, optIn: true },
  { key: 'coolant', title: 'Coolant', miles: 30000, km: 48000, months: 36, confidence: 'low', for: 'car', notEV: true },
  { key: 'dsg', title: 'Automatic gearbox fluid', miles: 40000, km: 64400, months: 24, confidence: 'low', for: 'car', notEV: true, optIn: true, note: 'Automatic or DSG only.' },
  { key: 'brakes', title: 'Check brake pads and discs', miles: 12000, km: 19300, months: 12, confidence: 'medium', for: 'car' },
  { key: 'tyres', title: 'Check tyre tread and pressures', months: 1, confidence: 'high', for: 'car', note: 'Legal minimum tread: 1.6 mm.' },
  { key: 'wipers', title: 'Wipers', months: 12, confidence: 'medium', for: 'car' },
  { key: 'battery', title: 'Check 12V battery', months: 12, confidence: 'medium', for: 'car' },
  { key: 'aircon', title: 'Air con regas', months: 24, confidence: 'medium', for: 'car', optIn: true },
  // Motorbikes
  { key: 'b-oil', title: 'Oil and filter', miles: 5000, km: 8000, months: 12, confidence: 'medium', for: 'bike' },
  { key: 'b-chain', title: 'Clean and lube chain', miles: 500, km: 800, confidence: 'high', for: 'bike' },
  { key: 'b-slack', title: 'Check chain slack', miles: 1000, km: 1600, months: 1, confidence: 'medium', for: 'bike' },
  { key: 'b-sprockets', title: 'Check chain and sprocket wear', miles: 15000, km: 24000, confidence: 'low', for: 'bike' },
  { key: 'b-valves', title: 'Valve clearances', miles: 16000, km: 25700, confidence: 'low', for: 'bike', note: 'Varies a lot by model (6,000 to 26,000 miles).' },
  { key: 'b-plugs', title: 'Spark plugs', miles: 12000, km: 19300, months: 24, confidence: 'low', for: 'bike' },
  { key: 'b-air', title: 'Air filter', miles: 10000, km: 16000, months: 24, confidence: 'low', for: 'bike' },
  { key: 'b-fork', title: 'Fork oil', miles: 10000, km: 16000, months: 24, confidence: 'low', for: 'bike' },
  { key: 'b-brake-fluid', title: 'Brake fluid', months: 24, confidence: 'high', for: 'bike' },
  { key: 'b-coolant', title: 'Coolant', months: 24, confidence: 'medium', for: 'bike' },
  { key: 'b-pads', title: 'Check brake pads', miles: 3000, km: 4800, confidence: 'medium', for: 'bike' },
  { key: 'b-tyres', title: 'Check tyre tread and pressures', months: 1, confidence: 'high', for: 'bike', note: 'Legal minimum tread: 1 mm.' },
]

const isEV = (v: Vehicle) => /electric|\bev\b/i.test(v.fuel ?? '')

export function presetsFor(v: Vehicle) {
  const fuel = (v.fuel ?? '').toLowerCase()
  return presets.filter((p) => (p.for === 'bike') === (v.kind === 'motorbike')
    && !(p.notEV && isEV(v))
    && !(p.petrolOnly && fuel && !fuel.includes('petrol') && !fuel.includes('hybrid'))
    && !(p.dieselOnly && !fuel.includes('diesel')))
}

/** The repeat distance in the vehicle's own unit. */
export const presetDistance = (p: Preset, v: Vehicle) => (v.unit === 'km' ? p.km : p.miles)
