import type { Fit, PartNumber, Tool } from '../db'

/**
 * A part is a normal item that says which vehicles it fits and what its numbers are (PAGE-RULES 15).
 * Plain functions, so the database (version 14), an older backup and a row from Recently deleted all go through the same ones.
 */

/** Saves both: the first vehicle is also `vehicleId`, the first number `partNumber`, so whatever only knows those keeps working. */
export const fitsPatch = (fits: Fit[]): Pick<Tool, 'fits' | 'vehicleId'> => ({ fits: fits.length ? fits : undefined, vehicleId: fits[0]?.vehicleId })
export const numbersPatch = (numbers: PartNumber[]): Pick<Tool, 'numbers' | 'partNumber'> => {
  const kept = numbers.map((n) => ({ number: n.number.trim(), make: n.make?.trim() || undefined })).filter((n) => n.number)
  return { numbers: kept.length ? kept : undefined, partNumber: kept[0]?.number }
}

export const numbersOf = (t?: Pick<Tool, 'numbers' | 'partNumber'>): PartNumber[] => t?.numbers ?? (t?.partNumber ? [{ number: t.partNumber }] : [])
/** Every number and make in one text, for searching. */
export const numberWords = (t?: Pick<Tool, 'numbers' | 'partNumber'>) => numbersOf(t).map((n) => [n.number, n.make].filter(Boolean).join(' ')).join(' ')
/** It is on this vehicle's parts list. */
export const fitOn = (t: Pick<Tool, 'fits'>, vehicleId: string): Fit | undefined => t.fits?.find((f) => f.vehicleId === vehicleId)
/** The vehicles it fits as the item page shows them: a material from before the parts list only has `vehicleId`, and is on no list. */
export const fitsShown = (t: Pick<Tool, 'fits' | 'vehicleId'>): Fit[] => t.fits ?? (t.vehicleId ? [{ vehicleId: t.vehicleId }] : [])

/** db.version(14): the number and the vehicle of a part become lists. A material keeps its vehicle and joins no list by itself. Running it twice changes nothing. */
export function withParts<T extends Partial<Tool>>(t: T): T {
  const part = t.kind !== 'tool' && (t.part || (t.kind as string | undefined) === 'part')
  const number = t.partNumber?.trim()
  return {
    ...t,
    ...(!t.numbers && number ? { numbers: [{ number }] } : {}),
    ...(!t.fits && part && t.vehicleId ? { fits: [{ vehicleId: t.vehicleId }] } : {}),
  }
}
