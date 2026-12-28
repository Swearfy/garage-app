import { db, now } from '../db'
import { CURRENCIES, currency as settingsCurrency, moneyOf, type Currency } from '../i18n'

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

export const moneyIn = moneyOf
/** Mark (K's feedback, user 18 Dec 20:47): per-vehicle money is off unless Settings › "Vehicles use different currencies" is on. Saved on this device. */
const MULTI = 'garage.multiCurrency'
export const multiCurrency = () => localStorage.getItem(MULTI) === '1'
export const setMultiCurrency = (on: boolean) => { if (on) localStorage.setItem(MULTI, '1'); else localStorage.removeItem(MULTI) }
/** A vehicle's own currency; falls back to the Settings one (always, while the switch is off). */
export const vehicleCurrency = (v?: { currency?: Currency }): Currency => (multiCurrency() && v?.currency) || settingsCurrency

/** The sign of the money a cost for this vehicle is typed in: its own, or the one from Settings. */
export const signFor = (v?: { currency?: Currency }) => CURRENCIES.find((x) => x.value === vehicleCurrency(v))?.label ?? vehicleCurrency(v)
