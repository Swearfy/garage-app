import { db, newId, now, quickLookKeys, type Fact, type QuickLookKey, type Vehicle } from '../db'
import { orderKey, plainSource, setGroupOrder, type SpecRow } from './specSheet'
import { tr } from '../i18n'

/**
 * One figure, one place (PAGE-RULES 7): the figures on a vehicle's card live in `v.specs` only.
 * Specifications, search and the notes folder read them from there through `sheetRows`.
 */
const TYRES = 'Tyres and wheels'
export const cardGroup: Record<QuickLookKey, string> = { oilGrade: 'Oil', oilSpec: 'Oil', oilCapacity: 'Oil', tyreFront: TYRES, tyreRear: TYRES, wheelTorque: 'Torque', tyreSize: TYRES, chainSlack: 'Chain' }
export const cardName: Record<QuickLookKey, string> = {
  oilGrade: tr('Oil type'), oilSpec: tr('Oil must say'), oilCapacity: tr('Oil amount'), tyreFront: tr('Front tyres'), tyreRear: tr('Rear tyres'), wheelTorque: tr('Wheel bolts'), tyreSize: tr('Tyre size'), chainSlack: tr('Chain slack'),
}
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim()
/** Only names that can't mean anything else, in the figure's own group, with a value of the right sort ("Front tyres: 120/70 R17" is a size). */
const same: [QuickLookKey, string[], string[], RegExp][] = [
  ['oilGrade', ['Oil', 'Fluids'], ['oil type', 'oil grade', 'tip ulei', 'tipul uleiului'], /\d/],
  ['oilSpec', ['Oil', 'Fluids'], ['oil specification', 'oil spec', 'oil must say', 'specificatie ulei', 'uleiul trebuie sa aiba'], /./],
  ['oilCapacity', ['Oil', 'Fluids'], ['oil capacity', 'oil amount', 'oil with filter', 'engine oil with filter', 'capacitate ulei', 'cantitate ulei', 'ulei cu filtru', 'ulei motor cu filtru'], /\d\s*(l|ml|qt|litres?|litri)\b/i],
  ['tyreFront', [TYRES], ['front tyres', 'front tyre pressure', 'anvelope fata', 'presiune anvelope fata'], /\d\s*(psi|bar|kpa)\b/i],
  ['tyreRear', [TYRES], ['rear tyres', 'rear tyre pressure', 'anvelope spate', 'presiune anvelope spate'], /\d\s*(psi|bar|kpa)\b/i],
  ['wheelTorque', ['Torque', TYRES], ['wheel bolts', 'wheel nuts', 'prezoane roti', 'suruburi roti'], /\d\s*(nm|lb|ft)/i],
  ['tyreSize', [TYRES], ['tyre size', 'tyre sizes', 'dimensiune anvelope', 'dimensiunea anvelopelor'], /\d{2,3}\s*\/\s*\d{2}/],
  ['chainSlack', ['Chain'], ['chain slack', 'joc lant'], /\d\s*(mm|cm)\b/i],
]
export const cardKeyOf = (r: Pick<SpecRow, 'group' | 'item' | 'value'>) => same.find(([, groups, names, looks]) => groups.includes(r.group) && names.includes(plain(r.item)) && looks.test(r.value))?.[0]

/** The same by name alone, for a new line whose group nobody picked. */
export const cardKeyByName = (item: string, value: string) => same.find(([, , names, looks]) => names.includes(plain(item)) && looks.test(value))?.[0]

/** A figure from the card, shaped like a line of the sheet so every list can show it. */
export type SheetRow = SpecRow & { card?: QuickLookKey }
export function sheetRows(v: Vehicle, rows: SpecRow[]): SheetRow[] {
  const card = quickLookKeys.flatMap(([k]): SheetRow[] => {
    const f = v.specs?.[k]
    const at = v.specPlaces?.[k]
    return f?.value ? [{ ...f, id: `${v.id}-${k}`, card: k, vehicleId: v.id, group: at?.group ?? cardGroup[k], item: cardName[k], order: at?.order ?? -1, createdAt: '', updatedAt: '' }] : []
  })
  // One that waits to be looked up is answered once the card has that figure.
  const answered = (r: SpecRow) => !r.value && same.some(([k, groups, names]) => v.specs?.[k]?.value && groups.includes(r.group) && names.includes(plain(r.item)))
  return [...card, ...rows.filter((r) => r.vehicleId === v.id && !r.onCard && !answered(r))].sort((a, b) => a.order - b.order)
}

/** Saves every line's group and position as listed: the sheet's own lines on themselves, the card's figures beside them on the vehicle. */
export async function placeRows(vehicleId: string, rows: SheetRow[]) {
  await db.transaction('rw', db.vehicles, db.specRows, async () => {
    const v = await db.vehicles.get(vehicleId)
    const specPlaces = { ...v?.specPlaces }
    for (const [order, r] of rows.entries()) {
      if (r.card) specPlaces[r.card] = { group: r.group, order }
      else await db.specRows.update(r.id, { group: r.group, order, updatedAt: now() })
    }
    await db.vehicles.update(vehicleId, { specPlaces, updatedAt: now() })
  })
}

/** "5W-30, marked MB 229.51" agrees with "5W-30"; "13.8 L" doesn't agree with "3.8 L". */
function agrees(long: string, short: string) {
  const a = plain(long).replace(/(\d) (?=[a-z])/g, '$1'), b = plain(short).replace(/(\d) (?=[a-z])/g, '$1')
  const i = a.indexOf(b)
  return i >= 0 && !/[\w.]/.test(a[i - 1] ?? ' ') && !/\w/.test(a[i + b.length] ?? ' ')
}

/** Puts a line that says the same as a card figure together with it. Nothing is dropped: other words go into Source. */
export function mergeFigure(card: Fact | undefined, row: SpecRow): Fact {
  const link = { url: row.url, manualId: row.manualId, page: row.page }
  if (!card?.value) return { value: row.value, source: row.source, confirmed: row.confirmed, ...link }
  const old = plainSource(card)
  const alike = agrees(row.value, old.value) || agrees(old.value, row.value)
  const useRow = !alike && row.confirmed && !old.confirmed
  const [kept, other] = useRow ? [row, old] : [old, row]
  const sources = [kept.source]
  if (plain(other.value) !== plain(kept.value)) sources.push(`${tr('Also noted')}: ${[other.value, other.source !== kept.source && other.source].filter(Boolean).join(', ')}`)
  else if (!kept.source) sources[0] = other.source
  const from = kept.url || kept.manualId ? kept : other
  return { value: kept.value, source: sources.filter(Boolean).join('. ') || undefined, confirmed: alike && (row.confirmed || old.confirmed), url: from.url, manualId: from.manualId, page: from.page }
}

/** Safe to run any time: a line already moved to the card is marked and left alone. The line itself stays, out of sight. */
export async function mergeCardRows() {
  await db.transaction('rw', db.vehicles, db.specRows, async () => {
    for (const r of (await db.specRows.toArray()).sort((a, b) => a.order - b.order)) {
      const k = r.onCard ? undefined : cardKeyOf(r), v = k && await db.vehicles.get(r.vehicleId)
      if (!k || !v) continue
      await db.vehicles.update(v.id, { specs: { ...v.specs, [k]: mergeFigure(v.specs?.[k], r) } })
      await db.specRows.update(r.id, { onCard: k })
    }
  })
}

export type Fields = Pick<SpecRow, 'group' | 'item' | 'value' | 'source' | 'url' | 'manualId' | 'page' | 'confirmed'>
/** Saves a line of the sheet, on the card when it is one of the card's figures. Returns the undo. */
export async function saveFigure(vehicleId: string, f: Fields, row: SheetRow | undefined, order: number): Promise<() => Promise<unknown>> {
  const k = row?.card ?? cardKeyOf(f)
  const v = await db.vehicles.get(vehicleId)
  if (row?.card && v && !f.value) {
    // Emptied: it leaves the card and waits on the sheet to be looked up.
    const specs = { ...v.specs }, id = newId()
    delete specs[row.card]
    await db.vehicles.update(v.id, { specs, updatedAt: now() })
    await db.specRows.add({ ...f, confirmed: false, id, vehicleId, order, createdAt: now(), updatedAt: now() })
    return async () => { await db.vehicles.update(v.id, { specs: v.specs }); await db.specRows.delete(id) }
  }
  if (k && v) {
    const { group, item: _i, ...fact } = f
    // A second one typed in as a new line: the figure it replaces stays readable in Source.
    const old = row?.card ? undefined : v.specs?.[k]
    if (old?.value && plain(old.value) !== plain(fact.value)) fact.source = [fact.source, `${tr('Also noted')}: ${[old.value, old.source].filter(Boolean).join(', ')}`].filter(Boolean).join('. ')
    // An edited line keeps its place in the chosen group; a new one only takes a place if the card had no such figure.
    const specPlaces = row || !v.specs?.[k] ? { ...v.specPlaces, [k]: { group, order: row?.order ?? order } } : v.specPlaces
    await db.vehicles.update(v.id, { specs: { ...v.specs, [k]: fact }, specPlaces, updatedAt: now() })
    const line = row && !row.card ? row : undefined
    if (line) await db.specRows.delete(line.id)
    return async () => { await db.vehicles.update(v.id, { specs: v.specs, specPlaces: v.specPlaces }); if (line) await db.specRows.put(line) }
  }
  const id = row?.id ?? newId()
  if (row) await db.specRows.update(id, { ...f, updatedAt: now() })
  else await db.specRows.add({ ...f, id, vehicleId, order, createdAt: now(), updatedAt: now() })
  return () => (row ? db.specRows.put(row) : db.specRows.delete(id))
}
export async function deleteFigure(row: SheetRow): Promise<() => Promise<unknown>> {
  if (!row.card) { await db.specRows.delete(row.id); return () => db.specRows.put(row) }
  const v = await db.vehicles.get(row.vehicleId)
  const specs = { ...v?.specs }
  delete specs[row.card]
  await db.vehicles.update(row.vehicleId, { specs, updatedAt: now() })
  return () => db.vehicles.update(row.vehicleId, { specs: v?.specs })
}

export interface DraftRow { key: string; row?: SheetRow; fields: Fields }
/** Saves the whole sheet as it was edited: values, names, sections, order and what was taken out. Returns one undo for all of it. */
export async function saveSheet(vehicleId: string, sections: { name: string; rows: DraftRow[] }[], removedManuals: string[] = []): Promise<() => Promise<unknown>> {
  const [v, rows, manuals, order] = await Promise.all([db.vehicles.get(vehicleId), db.specRows.where('vehicleId').equals(vehicleId).toArray(), db.manuals.bulkGet(removedManuals), db.settings.get(orderKey(vehicleId))])
  if (!v) return async () => {}
  const drafts = sections.flatMap((s) => s.rows.map((d) => ({ ...d, fields: { ...d.fields, group: s.name } }))), kept = new Set(drafts.map((d) => d.row?.id))
  await db.transaction('rw', db.vehicles, db.specRows, db.manuals, db.settings, async () => {
    for (const r of sheetRows(v, rows)) if (!kept.has(r.id)) await deleteFigure(r)
    for (const [i, d] of drafts.entries()) {
      const { group: _g, ...now_ } = d.fields, { row } = d
      if (!row || (Object.keys(now_) as (keyof typeof now_)[]).some((k) => (now_[k] ?? '') !== (row[k] ?? ''))) await saveFigure(vehicleId, d.fields, row, i)
    }
    if (removedManuals.length) {
      await db.specRows.where('vehicleId').equals(vehicleId).filter((r) => removedManuals.includes(r.manualId ?? '')).modify((r) => { delete r.manualId; delete r.page })
      await db.manuals.bulkDelete(removedManuals)
    }
    // A figure may have moved to the card or off it on the way, so the rest is found by its name.
    const after = sheetRows((await db.vehicles.get(vehicleId))!, await db.specRows.where('vehicleId').equals(vehicleId).toArray()), left = [...after]
    const take = (d: (typeof drafts)[number]) => {
      const i = [(r: SheetRow) => r.id === d.row?.id, (r: SheetRow) => plain(r.item) === plain(d.fields.item) && r.value === d.fields.value, (r: SheetRow) => !!r.card && r.card === (d.row?.card ?? cardKeyOf(d.fields))].map((f) => left.findIndex(f)).find((x) => x >= 0)
      return i == null ? [] : left.splice(i, 1).map((r) => ({ ...r, group: d.fields.group }))
    }
    const placed = drafts.flatMap(take)
    await placeRows(vehicleId, [...placed, ...left])
    await setGroupOrder(vehicleId, [...new Set(sections.map((s) => s.name))])
  })
  return () => db.transaction('rw', db.vehicles, db.specRows, db.manuals, db.settings, async () => {
    await db.vehicles.update(vehicleId, { specs: v.specs, specPlaces: v.specPlaces })
    await db.specRows.where('vehicleId').equals(vehicleId).delete(); await db.specRows.bulkPut(rows)
    await db.manuals.bulkPut(manuals.filter((m) => m != null))
    if (order) await db.settings.put(order); else await db.settings.delete(orderKey(vehicleId))
  })
}
