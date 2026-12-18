import { db, now } from '../db'
import { currency as settingsCurrency, locale, type Currency } from '../i18n'

/**
 * Mao: currency per vehicle + hand-typed exchange rates (user, 18 Dec).
 * Every cost keeps the currency it was paid in; conversion only happens for totals, never in stored amounts.
 * Rates are "how many of this for 1 €". No live fetch (no server, no keys). Kept in the settings table, so backups carry them.
 */
export type Rates = Partial<Record<Currency, number>>
export interface RateSetting { rates: Rates; editedAt?: string }

/** Rough starting values so totals work on day one. Shown as "not set by you" until edited. */
export const DEFAULT_RATES: Rates = { EUR: 1, GBP: 0.85, RON: 5 }

export async function loadRates(): Promise<RateSetting> {
  const saved = (await db.settings.get('rates'))?.value as RateSetting | undefined
  return { rates: { ...DEFAULT_RATES, ...(saved?.rates ?? {}), EUR: 1 }, editedAt: saved?.editedAt }
}
export const saveRates = (rates: Rates) => db.settings.put({ key: 'rates', value: { rates: { ...rates, EUR: 1 }, editedAt: now() } satisfies RateSetting })

/** Amount in `from`, as the Settings currency. null when a rate is missing (caller counts it as not converted). */
export function convert(n: number, from: Currency, rates: Rates, to: Currency = settingsCurrency): number | null {
  if (from === to) return n
  const f = rates[from], t = rates[to]
  if (!f || !t) return null
  return (n / f) * t
}

export const moneyIn = (n: number, cur: Currency) => n.toLocaleString(locale(), { style: 'currency', currency: cur })
/** A vehicle's own currency; falls back to the Settings one. */
export const vehicleCurrency = (v?: { currency?: Currency }): Currency => v?.currency ?? settingsCurrency
