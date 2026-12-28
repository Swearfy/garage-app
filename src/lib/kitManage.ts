import { useLiveQuery } from 'dexie-react-hooks'
import { db, now, type Category, type Tool } from '../db'
import { showToast } from '../components/inplace'
import { tr } from '../i18n'

/**
 * Mao 20 Dec: Kit places and categories you manage yourself.
 * A place is just the text in Tool.where (no new table, no Dexie bump). The list = places in use, plus the ones you
 * added or kept in the saved list (settings key 'kit.places', starts as Toolbox / Shed / In the car). Rename and delete
 * change the items too, and every change offers Undo.
 */
const KEY = 'kit.places'
export const presetPlaces = () => [tr('Toolbox'), tr('Shed'), tr('In the car')]
export interface Place { name: string; count: number }

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()

async function savedList(): Promise<string[]> {
  const s = await db.settings.get(KEY)
  return Array.isArray(s?.value) ? (s!.value as string[]) : presetPlaces()
}
const putList = (list: string[]) => db.settings.put({ key: KEY, value: [...new Set(list.map((x) => x.trim()).filter(Boolean))] })

/** How many items each location has. Spellings that differ only in capitals are one, under the commonest of them. */
export function placeCounts(places: (string | undefined)[]) {
  const seen = new Map<string, Map<string, number>>()
  for (const p of places) {
    const w = p?.trim()
    if (!w) continue
    const forms = seen.get(w.toLocaleLowerCase()) ?? new Map<string, number>()
    seen.set(w.toLocaleLowerCase(), forms.set(w, (forms.get(w) ?? 0) + 1))
  }
  return new Map([...seen.values()].map((forms) => [[...forms].sort((a, b) => b[1] - a[1])[0][0], [...forms.values()].reduce((a, b) => a + b, 0)]))
}

/** Places, most-used first, then the unused saved ones A to Z. */
export function usePlaces(): Place[] | undefined {
  return useLiveQuery(async () => {
    const counts = placeCounts((await db.tools.toArray()).map((t) => t.where))
    for (const p of await savedList()) if (!counts.has(p) && ![...counts.keys()].some((k) => same(k, p))) counts.set(p, 0)
    return [...counts.entries()].map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  }, [])
}

async function setWhere(ids: string[], where: string | undefined) {
  await db.tools.bulkUpdate(ids.map((id) => ({ key: id, changes: { where, updatedAt: now() } })))
}
const idsAt = async (name: string) => (await db.tools.filter((t) => !!t.where && same(t.where, name)).toArray()).map((t) => t.id)

export async function addPlace(name: string) {
  const n = name.trim()
  if (n) await putList([...(await savedList()), n])
}
export async function renamePlace(from: string, to: string) {
  const n = to.trim()
  if (!n || n === from) return
  const ids = await idsAt(from), list = await savedList()
  await putList(list.map((p) => (same(p, from) ? n : p)))
  await setWhere(ids, n)
  showToast(tr('Renamed to {x}', { x: n }), async () => { await putList(list); await setWhere(ids, from) })
}
export async function deletePlace(name: string) {
  const ids = await idsAt(name), list = await savedList()
  await putList(list.filter((p) => !same(p, name)))
  await setWhere(ids, undefined)
  showToast(tr('Place removed'), async () => { await putList(list); await setWhere(ids, name) })
}

// ---- Categories
export const categoryItemCount = (cats: Category[], tools: Tool[]) => new Map(cats.map((c) => [c.id, tools.filter((t) => t.categoryId === c.id).length]))
export interface CategoryGroup extends Category { /** every category with this name, however it is capitalised */ ids: string[] }
/** "Fluids" and "fluids" are one category: it goes by the spelling most items use. */
export function oneCategories(cats: Category[], tools: Tool[]): CategoryGroup[] {
  const uses = categoryItemCount(cats, tools)
  const groups = new Map<string, Category[]>()
  for (const c of [...cats].sort((a, b) => a.order - b.order)) {
    const k = c.name.trim().toLocaleLowerCase()
    groups.set(k, [...(groups.get(k) ?? []), c])
  }
  return [...groups.values()].map((g) => ({ ...[...g].sort((a, b) => uses.get(b.id)! - uses.get(a.id)!)[0], order: g[0].order, ids: g.map((c) => c.id) }))
}
const sameName = async (id: string) => {
  const c = await db.categories.get(id)
  return c ? db.categories.filter((x) => same(x.name, c.name)).toArray() : []
}
export async function renameCategory(id: string, name: string) {
  const n = name.trim(), before = await sameName(id)
  if (!n || before.every((c) => c.name === n)) return
  await db.categories.bulkPut(before.map((c) => ({ ...c, name: n })))
  showToast(tr('Renamed to {x}', { x: n }), async () => { await db.categories.bulkPut(before) })
}
export async function addCategory(name: string) {
  const n = name.trim()
  if (!n || (await db.categories.filter((c) => same(c.name, n)).count())) return
  await db.categories.add({ id: crypto.randomUUID(), name: n, order: await db.categories.count() })
}
/** Its items stay, without a category. */
export async function deleteCategory(id: string) {
  const before = await sameName(id)
  if (!before.length) return
  const gone = before.map((c) => c.id)
  const had = (await db.tools.filter((t) => gone.includes(t.categoryId)).toArray()).map((t) => ({ id: t.id, categoryId: t.categoryId }))
  await db.tools.bulkUpdate(had.map((t) => ({ key: t.id, changes: { categoryId: '', updatedAt: now() } })))
  await db.categories.bulkDelete(gone)
  showToast(tr('Category removed'), async () => { await db.categories.bulkPut(before); await db.tools.bulkUpdate(had.map((t) => ({ key: t.id, changes: { categoryId: t.categoryId, updatedAt: now() } }))) })
}
