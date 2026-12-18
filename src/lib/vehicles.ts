import type { Vehicle } from '../db'
import type { IconName } from '../components/Icon'

export const kindIcon: Record<Vehicle['kind'], IconName> = { car: 'car', van: 'van', motorbike: 'bike', other: 'car' }
export const describe = (v: Vehicle) => [v.year, v.make, v.model].filter(Boolean).join(' ')

export const distance = (n: number, unit: Vehicle['unit']) => `${n.toLocaleString('en-GB')} ${unit === 'mi' ? 'miles' : 'km'}`
