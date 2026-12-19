import { tr } from '../i18n'
import type { Vehicle } from '../db'
import type { IconName } from '../components/Icon'
import { locale } from '../i18n'

export const kindIcon: Record<Vehicle['kind'], IconName> = { car: 'car', van: 'van', motorbike: 'bike', other: 'car' }
export const describe = (v: Vehicle) => [v.year, v.make, v.model].filter(Boolean).join(' ')

export const distance = (n: number, unit: Vehicle['unit']) => `${n.toLocaleString(locale())} ${unit === 'mi' ? 'miles' : 'km'}`

/** Final look S1: road status is always a dot plus a word. Laid up = laidUp without SORN; SORN = declared SORN. */
export function roadStatus(v: Vehicle): { word: string; color: string } {
  if (!v.laidUp) return { word: tr('On the road'), color: 'var(--status-road)' }
  if (v.laidUp.sorn) return { word: tr('Declared SORN'), color: 'var(--status-off)' }
  return { word: tr('Laid up'), color: 'var(--status-laid)' }
}

