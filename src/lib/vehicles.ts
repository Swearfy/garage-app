import { tr } from '../i18n'
import type { Vehicle } from '../db'
import type { IconName } from '../components/Icon'
import { locale } from '../i18n'

export const kindIcon: Record<Vehicle['kind'], IconName> = { car: 'car', van: 'van', motorbike: 'bike', other: 'wheel' }
export const describe = (v: Vehicle) => [v.year, v.make, v.model].filter(Boolean).join(' ')

export const distance = (n: number, unit: Vehicle['unit']) => `${n.toLocaleString(locale())} ${unit === 'mi' ? 'miles' : 'km'}`

/** Final look S1: road status is always a dot plus a word. Laid up = laidUp without SORN; SORN = declared SORN. */
export function roadStatus(v: Vehicle): { word: string; color: string } {
  if (!v.laidUp) return { word: tr('On the road'), color: 'var(--status-road)' }
  if (v.laidUp.sorn) return { word: tr('Declared SORN'), color: 'var(--status-off)' }
  return { word: tr('Laid up'), color: 'var(--status-laid)' }
}


const twoWordMakes = /^(alfa romeo|aston martin|land rover|range rover|royal enfield|moto guzzi|mv agusta|great wall)\s+/i
/** "Volkswagen Polo" → make and model. Shown joined again everywhere, so a wrong split is never visible. */
export function splitMake(s: string): { make?: string; model?: string } {
  const t = s.trim().replace(/\s+/g, ' ')
  const two = t.match(twoWordMakes)?.[0]
  const at = two ? two.length : t.indexOf(' ') + 1
  return at ? { make: t.slice(0, at).trim(), model: t.slice(at).trim() } : { make: t || undefined, model: undefined }
}

/** Stored stops the MOT reminder, SORN stops MOT and tax (reminders.ts, stillApplies). */
export type Road = 'road' | 'stored' | 'sorn'
export const roadOf = (v: Pick<Vehicle, 'laidUp'>): Road => (!v.laidUp ? 'road' : v.laidUp.sorn ? 'sorn' : 'stored')
export const roadOptions: { value: Road; label: string; icon: IconName; tint?: string; hint?: string }[] = [
  { value: 'road', label: tr('On the road'), icon: 'car', tint: 'text-success' },
  { value: 'stored', label: tr('Stored'), icon: 'box', hint: tr('The MOT reminder stops') },
  { value: 'sorn', label: tr('SORN'), icon: 'pause', hint: tr('MOT and tax reminders stop') },
]
/** The same, with this kind of vehicle on the first one. */
export const roadOptionsFor = (kind: Vehicle['kind']) => roadOptions.map((o) => (o.value === 'road' ? { ...o, icon: kindIcon[kind] } : o))
export const laidUpAs = (s: Road, since: string): Vehicle['laidUp'] => (s === 'road' ? undefined : { since, sorn: s === 'sorn' || undefined })
