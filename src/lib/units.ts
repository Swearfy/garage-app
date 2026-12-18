import type { DistanceUnit } from '../db'

/** Mark (Jerry's spec step 1): distance conversion. 1 mile = 1.609344 km exactly. */
const KM_PER_MI = 1.609344
export const convert = (n: number, from: DistanceUnit, to: DistanceUnit) =>
  from === to ? n : from === 'mi' ? n * KM_PER_MI : n / KM_PER_MI
/** Readings (odometer) stay exact to the unit. */
export const convertReading = (n: number, from: DistanceUnit, to: DistanceUnit) => Math.round(convert(n, from, to))
/** Intervals become round numbers people use: under 1,000 to the nearest 100, else 250 mi / 500 km. */
export function convertInterval(n: number, from: DistanceUnit, to: DistanceUnit) {
  const x = convert(n, from, to)
  const step = x < 1000 ? 100 : to === 'km' ? 500 : 250
  return Math.max(step, Math.round(x / step) * step)
}
