import { convertReading } from './units'
import type { DistanceUnit, EngineSwap, Vehicle } from '../db'

/**
 * Engine swaps. The display is the only mileage anybody types; an engine's own miles are always worked out from it:
 * what it had done when it went in, plus what the display has gone up since.
 */
type Has = Pick<Vehicle, 'engines' | 'mileage'>

/** Oldest first. */
export const swapsOf = (v: Pick<Vehicle, 'engines'> | undefined): EngineSwap[] => [...(v?.engines ?? [])].sort((a, b) => a.day.localeCompare(b.day) || a.display - b.display)
export const lastSwap = (v: Pick<Vehicle, 'engines'> | undefined): EngineSwap | undefined => swapsOf(v).at(-1)

/** Miles on the engine that is in it now. Nothing without a swap: then it is simply the display. */
export function engineMiles(v: Has | undefined, display = v?.mileage): number | undefined {
  const s = lastSwap(v)
  return s && display != null ? Math.max(s.engineHad, s.engineHad + display - s.display) : undefined
}

export interface EngineLine { id: string; number?: string; miles?: number; /** the day it came out; none = it is in now */ out?: string; /** the one it left the factory with */ first?: boolean }
/** The engine that is in now, then every earlier one, newest first. */
export function engineLines(v: Has & Pick<Vehicle, 'engineNumber'>): EngineLine[] {
  const swaps = swapsOf(v)
  const earlier = swaps.map((s, i): EngineLine => {
    const before = swaps[i - 1]
    return { id: s.id, number: s.oldNumber, out: s.day, first: i === 0, miles: before ? before.engineHad + s.display - before.display : s.display }
  })
  return [{ id: 'now', number: v.engineNumber, miles: engineMiles(v) ?? v.mileage, first: !swaps.length }, ...earlier.reverse()]
}

/** The display reading at which the engine reaches its next full interval: fitted with 1,000 on it and every 6,000, that is at 6,000. */
export const firstDueAfterSwap = (s: EngineSwap, every: number) => s.display + (Math.floor(s.engineHad / every) + 1) * every - s.engineHad

export const convertEngines = (list: EngineSwap[] | undefined, from: DistanceUnit, to: DistanceUnit) =>
  list?.map((s) => ({ ...s, display: convertReading(s.display, from, to), engineHad: convertReading(s.engineHad, from, to) }))
