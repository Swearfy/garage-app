import { db, newId, now } from '../db'

/** One line on a vehicle's torque and fluids sheet. Never guessed: unconfirmed lines show ❓. */
export const specGroups = ['Oil', 'Fluids', 'Torque', 'Tyres and wheels', 'Chain', 'Brakes', 'Parts', 'Weights'] as const
export type SpecGroup = (typeof specGroups)[number]
/**
 * Where a figure came from: `source` is plain text ("VW owner's manual, page 434") so it never breaks.
 * Optional extras: a page in the user's own manual PDF (manualId + page) and a web link (url).
 */
export interface SpecRow {
  id: string; vehicleId: string; group: SpecGroup; item: string; value: string
  source?: string; url?: string; manualId?: string; page?: number
  confirmed: boolean; order: number; createdAt: string; updatedAt: string
}

/** The user's own copy of a manual (PDF), kept in the app, the backup and the vault. */
export interface Manual { id: string; vehicleId: string; name: string; blob: Blob; size: number; createdAt: string }

/** Plain-text name for a web source, so the sheet still reads well if the link dies. */
export function describeUrl(url: string): string {
  const page = url.match(/[?&]page=(\d+)/)?.[1]
  const p = page ? `, page ${page}` : ''
  const known: [RegExp, string][] = [
    [/manualslib\.com\/manual\/3717022/, 'VW workshop manual (Polo 2018, covers DLAC)'],
    [/manualslib\.com\/manual\/3982907/, 'VW Polo 2024 owner\'s manual'],
    [/manualslib\.com\/manual\/654728/, 'Mercedes Vito handbook'],
    [/manualslib\.com\/manual\/3576637/, 'Honda Hornet 2023 shop manual'],
    [/hondamotopub\.com/, 'Honda Hornet 2023 owner\'s manual'],
    [/hornet750forum\.com/, 'Hornet forum torque sheet (from Honda manuals)'],
    [/spec_223_2/, 'Mercedes engine oil sheet 223.2'],
    [/club\.autodoc\.co\.uk/, 'Autodoc Vito oil change guide'],
    [/tirewheelguide\.com/, 'tirewheelguide.com, Vito sizes'],
    [/australiancar\.reviews/, 'Vito W639 spec sheet (australiancar.reviews)'],
    [/automoli\.com/, 'automoli.com, Polo tyre and wheel sizes'],
  ]
  const hit = known.find(([re]) => re.test(url))
  if (hit) return hit[1] + p
  try { return new URL(url).hostname.replace(/^www\./, '') + p } catch { return url }
}

/** Old rows kept a URL in `source`. Move it to `url` and write the plain text in its place. */
export function plainSource<T extends { source?: string; url?: string }>(r: T): T {
  if (!r.source || !/^https?:\/\//.test(r.source)) return r
  return { ...r, url: r.url ?? r.source, source: describeUrl(r.source) }
}

export type Seed = [SpecGroup, string, string, string | undefined, boolean]
// Mark: the owner's own figures live in src/personal/ (gitignored). The public build has none.
const own = import.meta.env.VITE_PUBLIC_BUILD ? {} : import.meta.glob<{ sheetSeeds: Record<string, Seed[]> }>('../personal/specSheetSeeds.ts', { eager: true })
const sheetSeeds: Record<string, Seed[]> = Object.values(own)[0]?.sheetSeeds ?? {}

const regKey = (r?: string) => (r ?? '').replace(/\s/g, '').toUpperCase()
export const hasSeedFor = (reg?: string) => regKey(reg) in sheetSeeds

/** Fill a vehicle's sheet from the notes. Only when the sheet is empty, so hand edits are never overwritten. */
export async function seedSheet(vehicleId: string) {
  const v = await db.vehicles.get(vehicleId)
  const seeds = v && sheetSeeds[regKey(v.reg)]
  if (!seeds || (await db.specRows.where('vehicleId').equals(vehicleId).count())) return 0
  await db.specRows.bulkAdd(seeds.map(([group, item, value, source, confirmed], order) => plainSource({
    id: newId(), vehicleId, group, item, value, source, confirmed, order, createdAt: now(), updatedAt: now(),
  })))
  return seeds.length
}
