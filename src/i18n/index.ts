/**
 * Mark: small built-in translations (18 Dec, user wants Romanian for friends and testers).
 * en.ts is the source. ro.ts must have every key (the type checker flags a missing one).
 * Language and currency are separate settings: a Romanian tester with a UK car can keep £.
 * Amounts are never converted; the currency setting only changes the symbol and format.
 */
import { en, type Key } from './en'
import { ro } from './ro'

export type Lang = 'en' | 'ro'
export type Currency = 'GBP' | 'RON' | 'EUR'
export const LANGS: { value: Lang; label: string }[] = [{ value: 'en', label: 'English (UK)' }, { value: 'ro', label: 'Română' }]
export const CURRENCIES: { value: Currency; label: string }[] = [{ value: 'GBP', label: '£' }, { value: 'RON', label: 'lei' }, { value: 'EUR', label: '€' }]

const KEY = 'garage.lang'
interface Saved { lang?: Lang; currency?: Currency }
const read = (): Saved => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }

/** First visit: follow the phone's language; English for anything we don't have. */
const phoneLang = (): Lang => (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ro') ? 'ro' : 'en')
export const lang: Lang = read().lang ?? phoneLang()
export const currency: Currency = read().currency ?? (lang === 'ro' ? 'RON' : 'GBP')
/** The BCP 47 locale for Intl (dates, numbers, money). */
export const locale = (): string => (lang === 'ro' ? 'ro-RO' : 'en-GB')

/** Saving reloads the app: many labels are worked out once, so a fresh start is the simple, safe way. */
export function saveLangSettings(next: Saved): void {
  localStorage.setItem(KEY, JSON.stringify({ ...read(), ...next }))
  location.reload()
}

const dict: Record<Key, Entry> = lang === 'ro' ? ro : en
export type Plural = { one: string; few?: string; other: string }
export type Entry = string | Plural
const rules = new Intl.PluralRules(locale())

/** tr('Some English text', { n: 3, name: 'Polo' }): fills {name}; picks one/few/other by n. Falls back to English. */
export function tr(key: Key, vars: Record<string, string | number> = {}): string {
  const e = dict[key] ?? en[key]
  let s = typeof e === 'string' ? e : (e[rules.select(Number(vars.n ?? 0)) as keyof Plural] ?? e.other)
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, typeof v === 'number' ? num(v) : v)
  return s
}

export const num = (n: number, opts?: Intl.NumberFormatOptions) => n.toLocaleString(locale(), opts)
export const money = (n: number) => n.toLocaleString(locale(), { style: 'currency', currency })
/** Dates from a Date, an ISO day ("2026-12-18") or a timestamp. */
const asDate = (d: Date | string | number) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d))
export const fmtDate = (d: Date | string | number, opts: Intl.DateTimeFormatOptions) => asDate(d).toLocaleDateString(locale(), opts)
export const longDay = (d: Date | string | number) => fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' })
export const shortDayFmt = (d: Date | string | number) => fmtDate(d, { day: 'numeric', month: 'short' })

if (typeof document !== 'undefined') document.documentElement.lang = lang === 'ro' ? 'ro' : 'en-GB'

/** For stored values shown as text (job status, default category names, cost kinds): translated when known, else as typed. */
export const trv = (s: string | undefined): string => (s && s in dict ? tr(s as Key) : (s ?? ''))
