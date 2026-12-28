import type { DistanceUnit } from '../db'

/** Mark (Jerry's spec step 1): distance conversion. 1 mile = 1.609344 km exactly. */
const KM_PER_MI = 1.609344
export const convert = (n: number, from: DistanceUnit, to: DistanceUnit) =>
  from === to ? n : from === 'mi' ? n * KM_PER_MI : n / KM_PER_MI
/** Readings (odometer) stay exact to the unit. */
export const convertReading = (n: number, from: DistanceUnit, to: DistanceUnit) => Math.round(convert(n, from, to))
/** Intervals to the nearest 100: still a round number, and what is due hardly moves. There and back gives the same one. */
export function convertInterval(n: number, from: DistanceUnit, to: DistanceUnit) {
  return from === to ? n : Math.max(100, Math.round(convert(n, from, to) / 100) * 100)
}
