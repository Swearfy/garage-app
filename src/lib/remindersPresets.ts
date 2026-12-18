import type { Vehicle } from '../db'
import type { Confidence } from './reminders'
import { tr } from '../i18n'

/** Suggested defaults from research/service-intervals.md. Suggestions only: the maker's schedule wins. */
export interface Preset {
  key: string; title: string; miles?: number; km?: number; months?: number
  confidence: Confidence; for: 'car' | 'bike'; note?: string
  /** Skipped for electric vehicles. */ notEV?: boolean; petrolOnly?: boolean; dieselOnly?: boolean
  /** Off by default: only some vehicles need it. */ optIn?: boolean
}

export const presetSource = tr('Suggested from RAC, Haynes, Carwow and maker schedules (research/service-intervals.md). Check your handbook.')

export const presets: Preset[] = [
  // Cars and vans
  { key: 'service', title: tr('Full service'), miles: 12000, km: 19300, months: 12, confidence: 'medium', for: 'car' },
  { key: 'oil', title: tr('Oil and filter'), miles: 10000, km: 16000, months: 12, confidence: 'medium', for: 'car', notEV: true },
  { key: 'oil-ll', title: tr('Oil and filter (long-life)'), miles: 18000, km: 29000, months: 24, confidence: 'medium', for: 'car', notEV: true, optIn: true, note: tr('Only if your car is set to long-life oil.') },
  { key: 'interim', title: tr('Interim service'), miles: 6000, km: 9700, months: 6, confidence: 'medium', for: 'car', optIn: true, note: tr('For high mileage.') },
  { key: 'brake-fluid', title: tr('Brake fluid'), months: 24, confidence: 'high', for: 'car' },
  { key: 'cabin', title: tr('Cabin (pollen) filter'), miles: 12000, km: 19300, months: 24, confidence: 'medium', for: 'car' },
  { key: 'air', title: tr('Air filter'), miles: 30000, km: 48000, months: 48, confidence: 'low', for: 'car', notEV: true },
  { key: 'fuel-filter', title: tr('Diesel fuel filter'), miles: 30000, km: 48000, months: 24, confidence: 'low', for: 'car', dieselOnly: true },
  { key: 'plugs', title: tr('Spark plugs'), miles: 60000, km: 96600, months: 60, confidence: 'low', for: 'car', petrolOnly: true },
  { key: 'cambelt', title: tr('Timing belt'), miles: 60000, km: 96600, months: 60, confidence: 'medium', for: 'car', notEV: true, optIn: true, note: tr('Only for engines with a belt.') },
  { key: 'aux-belt', title: tr('Auxiliary belt'), miles: 50000, km: 80500, months: 48, confidence: 'low', for: 'car', notEV: true, optIn: true },
  { key: 'coolant', title: tr('Coolant'), miles: 30000, km: 48000, months: 36, confidence: 'low', for: 'car', notEV: true },
  { key: 'dsg', title: tr('Automatic gearbox fluid'), miles: 40000, km: 64400, months: 24, confidence: 'low', for: 'car', notEV: true, optIn: true, note: tr('Automatic or DSG only.') },
  { key: 'brakes', title: tr('Check brake pads and discs'), miles: 12000, km: 19300, months: 12, confidence: 'medium', for: 'car' },
  { key: 'tyres', title: tr('Check tyre tread and pressures'), months: 1, confidence: 'high', for: 'car', note: tr('Legal minimum tread: 1.6 mm.') },
  { key: 'wipers', title: tr('Wipers'), months: 12, confidence: 'medium', for: 'car' },
  { key: 'battery', title: tr('Check 12V battery'), months: 12, confidence: 'medium', for: 'car' },
  { key: 'aircon', title: tr('Air con regas'), months: 24, confidence: 'medium', for: 'car', optIn: true },
  // Motorbikes
  { key: 'b-oil', title: tr('Oil and filter'), miles: 5000, km: 8000, months: 12, confidence: 'medium', for: 'bike' },
  { key: 'b-chain', title: tr('Clean and lube chain'), miles: 500, km: 800, confidence: 'high', for: 'bike' },
  { key: 'b-slack', title: tr('Check chain slack'), miles: 1000, km: 1600, months: 1, confidence: 'medium', for: 'bike' },
  { key: 'b-sprockets', title: tr('Check chain and sprocket wear'), miles: 15000, km: 24000, confidence: 'low', for: 'bike' },
  { key: 'b-valves', title: tr('Valve clearances'), miles: 16000, km: 25700, confidence: 'low', for: 'bike', note: tr('Varies a lot by model (6,000 to 26,000 miles).') },
  { key: 'b-plugs', title: tr('Spark plugs'), miles: 12000, km: 19300, months: 24, confidence: 'low', for: 'bike' },
  { key: 'b-air', title: tr('Air filter'), miles: 10000, km: 16000, months: 24, confidence: 'low', for: 'bike' },
  { key: 'b-fork', title: tr('Fork oil'), miles: 10000, km: 16000, months: 24, confidence: 'low', for: 'bike' },
  { key: 'b-brake-fluid', title: tr('Brake fluid'), months: 24, confidence: 'high', for: 'bike' },
  { key: 'b-coolant', title: tr('Coolant'), months: 24, confidence: 'medium', for: 'bike' },
  { key: 'b-pads', title: tr('Check brake pads'), miles: 3000, km: 4800, confidence: 'medium', for: 'bike' },
  { key: 'b-tyres', title: tr('Check tyre tread and pressures'), months: 1, confidence: 'high', for: 'bike', note: tr('Legal minimum tread: 1 mm.') },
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
