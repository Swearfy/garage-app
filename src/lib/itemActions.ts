import { db, newId, now, type JobPart, type Tool } from '../db'
import { keepDeleted, needsOf, refunded } from './bin'
import { cartsAfter } from './parts'
import { photoIdsOf, photoPatch } from './photoIds'
import { finished, keepCost, keeper, kindOf, lastPurchase, linkOf, moveItem, offWishlist, perUnit, releaseLines, setUses, staysAfterReturn, tickLine, typeOf, usesOf, type ShopLine, type Undo } from './stuff'

/*
 * What a page can do with items as a whole. Each gives back its Undo.
 */

/** Projects, items and costs as they were, and the photos of these items. */
async function before(items: Tool[]): Promise<Undo> {
  const undo = await keeper(), photos = (await db.photos.bulkGet(items.flatMap(photoIdsOf))).filter((p) => p != null)
  return async () => { await undo(); await db.photos.bulkPut(photos) }
}

/**
 * "Bought by mistake? Back to wishlist", and unticking a bought item on a project: the money goes off Spending.
 * `stays` = how much is still in Owned, when only a top-up was undone.
 */
export async function unbuy(item: Tool): Promise<{ undo: Undo; stays: number }> {
  const undo = await keeper()
  const t = (await db.tools.get(item.id)) ?? item, p = await lastPurchase(t), stays = p ? staysAfterReturn(t, p) : 0
  await p?.take(true)
  if (p && t.cartsBought?.buyId === p.id) {
    // Vehicles' carts asked for it: exactly what they asked for comes back, at what was paid. Projects ask for theirs themselves.
    const { amount, ...was } = t.cartsBought.was, vehicles = await db.vehicles.toArray(), owned = was.state === 'owned'
    await releaseLines(t)
    const price = !p.amount || t.packSize ? {} : perUnit(t) ? { price: Number((p.amount / (p.qty || 1)).toFixed(2)), priceEach: true } : { price: p.amount }
    const back: Tool = { ...(await db.tools.get(t.id))!, ...price, ...(stays && !owned ? { again: true, againQty: was.againQty, carts: was.carts } : was), state: owned || stays ? 'owned' : was.state!, amount: owned || stays ? stays : amount, low: false, cartsBought: undefined, needsDetails: undefined, updatedAt: now() }
    // A vehicle it no longer fits doesn't ask any more.
    await db.tools.put(back.carts!.every((c) => back.fits?.some((f) => f.vehicleId === c.vehicleId)) ? back : { ...back, ...cartsAfter(back, back.fits, vehicles) })
    return { undo, stays }
  }
  if (stays) await db.tools.update(t.id, { amount: stays, low: false, updatedAt: now() })
  else {
    // The wishlist price of a counted thing is for one; older stock has it for the whole purchase.
    if (t.price != null && !t.priceEach && p?.qty && p.qty > 1 && perUnit(t)) await db.tools.update(t.id, { price: Number((t.price / p.qty).toFixed(2)), priceEach: true })
    await releaseLines(t); await moveItem((await db.tools.get(t.id))!, 'wishlist')
    // A part an open project needs again: the project keeps it on the wishlist, as before it was bought.
    if (t.fits?.length && usesOf(t, await db.jobs.toArray()).some((u) => !u.fixed)) await offWishlist((await db.tools.get(t.id))!)
  }
  return { undo, stays }
}

/** Deletes one item; Recently deleted keeps it. `gotBack`: the money comes off Spending. Otherwise what it cost stays there. */
export async function deleteItem(item: Tool, gotBack = false): Promise<Undo> {
  const undo = await before([item])
  const first = (await db.tools.get(item.id)) ?? item
  const back = gotBack ? await refunded(item.id, async () => { await (await lastPurchase(first))?.take(false) }) : []
  if (!gotBack) await keepCost(first)
  const needs = [...(await needsOf(item.id)), ...back]
  await setUses(first, [])
  // A bought line stays on its project. It remembers what it was, for when it goes back on the wishlist.
  for (const j of await db.jobs.filter((x) => x.parts.some((p) => p.itemId === item.id)).toArray())
    await db.jobs.update(j.id, { parts: j.parts.map((p) => (p.itemId === item.id ? { ...p, kind: typeOf(first), categoryId: first.categoryId || undefined, unit: first.unit } : p)) })
  const last = (await db.tools.get(item.id))!, photos = (await db.photos.bulkGet(photoIdsOf(last))).filter((p) => p != null)
  // A price that stays in Spending doesn't come back with the item, or it would count twice.
  const value = gotBack ? first : last.state === 'owned' && last.paid != null && !last.undated ? { ...last, paid: undefined, boughtAt: undefined } : last
  await keepDeleted('item', last.name, [{ table: 'tools', value }, ...photos.map((p) => ({ table: 'photos', value: p })), ...needs])
  await db.tools.delete(item.id)
  await db.photos.bulkDelete(photoIdsOf(last))
  return undo
}
export async function deleteItems(items: Tool[]): Promise<Undo> {
  const undo = await before(items)
  for (const t of items) await deleteItem(t)
  return undo
}

/** Off the wishlist. Something you own stays in Owned; a project's own line comes off that project. */
export async function deleteLines(lines: ShopLine[]): Promise<Undo> {
  const undo = await before(lines.flatMap((l) => l.item ?? []))
  for (const l of lines) {
    const t = l.item && (await db.tools.get(l.item.id))
    if (t?.state === 'owned') {
      await offWishlist(t)
      if (l.short != null && l.job) await setUses(t, [])
    } else if (t && (await offWishlist(t))) await setUses(t, [])
    else if (t) await deleteItem(t)
    else if (l.job) {
      const j = await db.jobs.get(l.job.id)
      if (j) await db.jobs.update(j.id, { parts: j.parts.filter((p) => p.id !== l.partId), updatedAt: now() })
    }
  }
  return undo
}

/** Several at once, each at its planned price. They are marked "Add details": what was really paid and where it is can come later. */
export async function buyMany(lines: ShopLine[]): Promise<Undo> {
  const undo = await keeper()
  for (const l of lines) {
    const { itemId } = await tickLine(l)
    if (itemId) await db.tools.update(itemId, { needsDetails: true })
  }
  return undo
}

export async function setLocation(items: Tool[], where: string | undefined): Promise<Undo> {
  const undo = await keeper()
  await db.tools.bulkUpdate(items.map((t) => ({ key: t.id, changes: { where, updatedAt: now() } })))
  return undo
}

/** The price paid and the day, from the item's Edit: corrects the last purchase, or notes one when there was none. Without a day the price stays on the item and out of Spending. */
export async function savePaid(id: string, paid: number | undefined, day: string | undefined) {
  const t = (await db.tools.get(id))!, p = await lastPurchase(t)
  if (p) {
    if (paid !== (p.amount || undefined)) await p.set(paid ?? 0)
    // Read again: the correction above may have moved the price into Spending.
    if (day && day !== p.day) await (await lastPurchase((await db.tools.get(id))!))?.setDay(day)
  } else if (paid != null || day !== t.boughtAt) {
    if (kindOf(t) === 'tool' || paid == null || !day) await db.tools.update(id, { paid, boughtAt: day, undated: (paid != null && !day) || undefined })
    else {
      const ts = now()
      await db.spends.add({ id: newId(), day, amount: paid, kind: 'Parts', label: t.name, itemId: t.id, vehicleId: t.vehicleId, createdAt: ts, updatedAt: ts })
      await db.tools.update(id, { boughtAt: day })
    }
  }
}

/** The planned price of a Wishlist line, for one: on the item and on every open project that still has to buy it. */
export async function setPlanned(l: ShopLine, each: number | undefined): Promise<Undo> {
  const undo = await keeper(), ts = now()
  const mine = (p: JobPart) => !p.bought && (l.item ? p.itemId === l.item.id : p.id === l.partId)
  if (l.item) await db.tools.update(l.item.id, { price: each, ...(l.item.deal ? { deal: undefined, url: linkOf(l.item) } : {}), updatedAt: ts })
  // Counted stock you own has its price on the item, so a project's line follows it; a tool's line keeps its own.
  const follows = l.item?.state === 'owned' && kindOf(l.item) !== 'tool'
  for (const j of await db.jobs.filter((x) => !finished(x) && x.parts.some(mine)).toArray())
    await db.jobs.update(j.id, { parts: j.parts.map((p) => (mine(p) ? { ...p, price: follows ? undefined : each } : p)), updatedAt: ts })
  return undo
}

// ---------- Photos of an item: saved at once ----------
export async function addPhotos(id: string, shots: { blob: Blob; width: number; height: number }[]): Promise<Undo> {
  const ids: string[] = shots.map(() => newId()), createdAt = now()
  await db.photos.bulkAdd(shots.map((s, i) => ({ blob: s.blob, width: s.width, height: s.height, id: ids[i], createdAt })))
  const t = (await db.tools.get(id))!
  await db.tools.update(id, { ...photoPatch([...photoIdsOf(t), ...ids]), updatedAt: createdAt })
  return async () => {
    const cur = await db.tools.get(id)
    if (cur) await db.tools.update(id, photoPatch(photoIdsOf(cur).filter((x) => !ids.includes(x))))
    await db.photos.bulkDelete(ids)
  }
}
