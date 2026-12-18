import { db, newId, type Vehicle } from '../db'
import { presets, presetsFor, type Preset } from './remindersPresets'

/**
 * Your own reminder templates: your intervals for a suggested item (same key), or your own items.
 * Kept in the settings table under one key, so no schema change. Distances are stored in miles.
 */
export interface ReminderTemplate { key: string; title: string; miles?: number; months?: number; for: 'car' | 'bike' | 'any'; note?: string }
const KEY = 'reminderTemplates'
const KM = 1.609

export async function getTemplates(): Promise<ReminderTemplate[]> {
  return ((await db.settings.get(KEY))?.value as ReminderTemplate[] | undefined) ?? []
}
export async function saveTemplates(list: ReminderTemplate[]) {
  await db.settings.put({ key: KEY, value: list })
}
/** Add or replace templates by key. */
export async function upsertTemplates(items: ReminderTemplate[]) {
  const map = new Map((await getTemplates()).map((t) => [t.key, t]))
  for (const t of items) map.set(t.key, t)
  await saveTemplates([...map.values()])
}
export async function removeTemplate(key: string) {
  await saveTemplates((await getTemplates()).filter((t) => t.key !== key))
}
export const newTemplateKey = () => `my-${newId()}`

export const toVehicleUnit = (miles: number | undefined, v: Vehicle) => (miles == null ? undefined : v.unit === 'km' ? Math.round(miles * KM) : miles)
export const toMiles = (n: number | undefined, v: Vehicle) => (n == null ? undefined : v.unit === 'km' ? Math.round(n / KM) : n)

/** One line on the picker: a suggestion (maybe with your numbers) or one of your own. */
export interface PickerItem { key: string; title: string; miles?: number; months?: number; note?: string; preset?: Preset; mine: boolean; optIn: boolean }

export function pickerItems(v: Vehicle, templates: ReminderTemplate[]): PickerItem[] {
  const isBike = v.kind === 'motorbike'
  const byKey = new Map(templates.map((t) => [t.key, t]))
  const fromPresets = presetsFor(v).map((p): PickerItem => {
    const t = byKey.get(p.key)
    return { key: p.key, title: t?.title ?? p.title, miles: t ? t.miles : p.miles, months: t ? t.months : p.months, note: p.note, preset: p, mine: !!t, optIn: !!p.optIn }
  })
  const presetKeys = new Set(presets.map((p) => p.key))
  const own = templates.filter((t) => !presetKeys.has(t.key) && (t.for === 'any' || (t.for === 'bike') === isBike))
    .map((t): PickerItem => ({ key: t.key, title: t.title, miles: t.miles, months: t.months, note: t.note, mine: true, optIn: false }))
  return [...own, ...fromPresets]
}
