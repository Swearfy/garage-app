import type { Tool } from '../db'
import type { ItemType } from './stuff'

/** What Inventory shows. Within a group any of them counts, between groups all of them must (PAGE-RULES 6). */
export interface KitFilter { type: '' | ItemType; cats: string[]; /** Owned */ places: string[]; /** Wishlist */ projects: string[]; only: Only[] }
export type Only = 'lent' | 'low' | 'details' | 'price'
export const noFilter: KitFilter = { type: '', cats: [], places: [], projects: [], only: [] }
/** For things without a category, a location or a project. */
export const NONE = '\u0000none'
export const filterCount = (f: KitFilter) => Number(!!f.type) + f.cats.length + f.places.length + f.projects.length + f.only.length
/** "toolbox" and "Toolbox" are one location. */
export const samePlace = (a?: string, b?: string) => (a ?? '').trim().toLocaleLowerCase() === (b ?? '').trim().toLocaleLowerCase()
export const inPlaces = (t: Tool, places: string[]) => !places.length || places.some((p) => (p === NONE ? !t.where?.trim() : samePlace(t.where, p)))
export const toggled = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])
