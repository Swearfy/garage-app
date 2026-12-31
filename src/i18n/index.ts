/**
 * Mark: small built-in translations (18 Dec, user wants Romanian for friends and testers).
 * en.ts is the source. ro.ts must have every key (the type checker flags a missing one).
 * Language and currency are separate settings: a Romanian tester with a UK car can keep £.
 * Amounts are never converted; the currency setting only changes the symbol and format.
 */
import { en as enBase, type Key as BaseKey } from './en'
import { ro as roBase } from './ro'
import { vehicle, vehicleEn } from './parts/vehicle'
import { project, projectEn } from './parts/project'
import { stuff, stuffEn } from './parts/stuff'
import { partsList, partsListEn } from './parts/parts'
import { wording } from './wording'

// Picture garage: new text lives in parts/ (one file per area, so people don't overwrite each other).
// Each part is keyed by the English text and holds the Romanian; English plurals go in its …En map.
const parts = { ...vehicle, ...project, ...stuff, ...partsList }
type Key = BaseKey | keyof typeof parts
const same = Object.fromEntries(Object.keys(parts).map((k) => [k, k])) as Record<keyof typeof parts, Entry>
const en: Record<Key, Entry> = { ...same, ...vehicleEn, ...projectEn, ...stuffEn, ...partsListEn, ...enBase }
const ro: Record<Key, Entry> = { ...parts, ...roBase }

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
// Set once, on the first start: another language later never changes what the amounts mean.
if (typeof localStorage !== 'undefined' && !read().currency) try { localStorage.setItem(KEY, JSON.stringify({ ...read(), currency })) } catch { /* private window */ }
/** The BCP 47 locale for Intl (dates, numbers, money). */
/** Mark 20 Dec: the Settings money sign for labels (£ / lei / €). */
export const currencySign = (): string => CURRENCIES.find((c) => c.value === currency)?.label ?? '£'
export const locale = (): string => (lang === 'ro' ? 'ro-RO' : 'en-GB')

/** Saving reloads the app: many labels are worked out once, so a fresh start is the simple, safe way. */
export function saveLangSettings(next: Saved): void {
  localStorage.setItem(KEY, JSON.stringify({ ...read(), ...next }))
  location.reload()
}

// The screen words agreed on 26 Dec win over the older texts. Keys that are gone from the code do no harm.
const words = Object.fromEntries(Object.entries(wording).map(([k, [e, r]]) => [k, lang === 'ro' ? r : e])) as Partial<Record<Key, Entry>>
const dict: Record<Key, Entry> = { ...(lang === 'ro' ? ro : en), ...words }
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
/** £64, or £7.50 when there are pennies. The one place that decides this. */
export const moneyOf = (n: number, cur: Currency) => n.toLocaleString(locale(), { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: Math.round(n * 100) % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })
export const money = (n: number) => moneyOf(n, currency)
/** Dates from a Date, an ISO day ("2026-12-18") or a timestamp. */
const asDate = (d: Date | string | number) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d))
// en-GB says "Sept"; the drawings say "Sep".
export const fmtDate = (d: Date | string | number, opts: Intl.DateTimeFormatOptions) => asDate(d).toLocaleDateString(locale(), opts).replace(/\bSept\b/, 'Sep')
export const longDay = (d: Date | string | number) => fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' })
export const dayMonth = (d: Date | string | number) => fmtDate(d, { day: 'numeric', month: 'short' })
/** "14 Dec", with the year unless it is this year or a coming date less than 200 days away. */
export const shortDayFmt = (d: Date | string | number) => {
  const x = asDate(d), t = new Date(), ahead = (x.getTime() - t.getTime()) / 86_400_000
  return fmtDate(d, { day: 'numeric', month: 'short', ...(x.getFullYear() === t.getFullYear() || (ahead > 0 && ahead < 200) ? {} : { year: 'numeric' }) })
}

if (typeof document !== 'undefined') document.documentElement.lang = lang === 'ro' ? 'ro' : 'en-GB'

/** For stored values shown as text (job status, default category names, cost kinds): translated when known, else as typed. */
export const trv = (s: string | undefined): string => (s && s in dict ? tr(s as Key) : (s ?? ''))
