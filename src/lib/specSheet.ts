import { db, newId, now } from '../db'

/** One line on a vehicle's torque and fluids sheet. Never guessed: unconfirmed lines show ❓. */
export const specGroups = ['Oil', 'Torque', 'Tyres and wheels', 'Fluids', 'Chain', 'Brakes', 'Parts', 'Weights'] as const
/** Mark 20 Dec: a group is any name. The defaults above come first (translated); the user can add, rename and reorder groups. */
export type SpecGroup = string

export const orderKey = (vehicleId: string) => `specGroupOrder:${vehicleId}`
/** The user's own group order for one vehicle (names). Groups not in it follow: defaults in their order, then the rest by first figure. */
export async function getGroupOrder(vehicleId: string): Promise<string[]> {
  return ((await db.settings.get(orderKey(vehicleId)))?.value as string[] | undefined) ?? []
}
export const setGroupOrder = (vehicleId: string, order: string[]) => db.settings.put({ key: orderKey(vehicleId), value: order })

/** Group names in display order, only those that have figures. `rows` must be sorted by order. */
export function groupsInOrder(rows: { group: string }[], order: string[] = []): string[] {
  const used = [...new Set(rows.map((r) => r.group))]
  const rest = used.filter((g) => !order.includes(g))
  const byDefault = (g: string) => { const i = (specGroups as readonly string[]).indexOf(g); return i < 0 ? 99 : i }
  rest.sort((a, b) => byDefault(a) - byDefault(b))
  return [...order.filter((g) => used.includes(g)), ...rest]
}
/**
 * Where a figure came from: `source` is plain text ("VW owner's manual, page 434") so it never breaks.
 * Optional extras: a page in the user's own manual PDF (manualId + page) and a web link (url).
 */
export interface SpecRow {
  id: string; vehicleId: string; group: SpecGroup; item: string; value: string
  source?: string; url?: string; manualId?: string; page?: number
  confirmed: boolean; order: number; createdAt: string; updatedAt: string
  /** This figure now lives on the vehicle's card (lib/cardFigures.ts); the line is kept but never shown. */
  onCard?: string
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
  await (await import('./cardFigures')).mergeCardRows()
  return seeds.length
}

/** The one box "Where it is from": a web link, a page of one of your manuals ("Hornet manual, page 84"), or just words. */
export function sourceOf(text: string, manuals: Pick<Manual, 'id' | 'name'>[]): Pick<SpecRow, 'source' | 'url' | 'manualId' | 'page'> {
  const t = text.trim()
  if (!t) return {}
  if (/^(https?:\/\/|www\.)\S+$/i.test(t)) { const url = /^www\./i.test(t) ? `https://${t}` : t; return { source: describeUrl(url), url } }
  const page = t.match(/\b(?:page|pagina|pag\.?|p\.?)\s*(\d+)/i)?.[1], low = t.toLowerCase()
  const named = manuals.find((m) => low.includes(m.name.toLowerCase())) ?? (manuals.length === 1 && page && (/^(my |the )?manual/i.test(t) || /^p/i.test(t)) ? manuals[0] : undefined)
  return { source: t, manualId: named?.id, page: named && page ? Number(page) : undefined }
}
