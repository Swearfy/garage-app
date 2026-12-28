import type { Flag, Job, Vehicle } from '../db'
import { num, shortDayFmt, tr } from '../i18n'
import { dueTone, dueWords, type DueTone } from './dueColour'
import { statusOf } from './order'
import { isEngineOil, type Due, type Reminder } from './reminders'
import { pausedLine } from './waiting'

type DueItem = { r: Reminder; due: Due }
/** MOT, Tax and Oil: the three that every vehicle shows, in this order, on its card and on its own page. */
export type MainKey = 'mot' | 'tax' | 'oil'
export interface MainDue { key: MainKey; label: string; tone: DueTone; /** beside the word on a card: "12 days", "late", "off" */ short: string; /** on its own line: "in 12 days", "300 miles late", "Add" */ words: string; item?: DueItem; /** nobody added it yet */ unset?: boolean; /** it is there, without a date to count from */ noDate?: boolean }

const labels: Record<MainKey, string> = { mot: tr('MOT'), tax: tr('Tax'), oil: tr('Oil') }
const isMain = (r: Reminder, k: MainKey) => (k === 'oil' ? r.kind !== 'mot' && r.kind !== 'tax' && r.kind !== 'insurance' && isEngineOil(r.title) : r.kind === k)

/** `due` is soonest first, so the first one of a kind is the one that counts; one that is turned off only counts when there is no other. */
export function mainDue(v: Vehicle, due: DueItem[]): MainDue[] {
  return (['mot', 'tax', 'oil'] as const).map((key) => {
    const all = due.filter((x) => isMain(x.r, key)), item = all.find((x) => !x.r.off) ?? all[0]
    const label = labels[key]
    if (!item && v.laidUp && (key === 'mot' || (key === 'tax' && v.laidUp.sorn))) return { key, label, tone: 'off', short: tr('off'), words: v.laidUp.sorn ? tr('off, SORN') : tr('off, stored') }
    if (!item) return { key, label, tone: 'off', short: tr('not set'), words: tr('Add'), unset: true }
    const tone = dueTone(item.r, item.due, v), words = dueWords(item.due, v, true), noDate = item.due.state === 'unknown'
    return {
      key, label, tone, item, noDate,
      short: tone === 'ok' ? '' : tone === 'late' ? tr('late') : item.due.state === 'off' ? tr('off') : words,
      words: noDate ? tr('Add a date (due)') : key === 'oil' && item.due.distanceLeft != null ? words : dueWords(item.due, v),
    }
  })
}

export interface CardInfo {
  /** "On the road", "In storage since 14 Dec" */ state: string
  /** issues to fix soon */ soon: number
  main: MainDue[]
  /** another reminder that is late, and how many more there are */ late?: { text: string; more: number }
  project?: { text: string; paused: boolean }
  /** something amber or red: comes first when there are many vehicles */ needs: boolean
}

/** What a vehicle's card on the first page says (PAGE-RULES 2). */
export function cardInfo(v: Vehicle, due: DueItem[], flags: Flag[], jobs: Job[]): CardInfo {
  const main = mainDue(v, due), shown = new Set(main.map((m) => m.item?.r.id))
  const late = due.filter((x) => x.r.kind !== 'mileage' && !shown.has(x.r.id) && x.due.state !== 'snoozed' && dueTone(x.r, x.due, v) === 'late')
  const soon = flags.filter((f) => f.when === 'soon').length
  const since = v.laidUp && { date: shortDayFmt(v.laidUp.since) }
  const latest = (s: 'now' | 'paused') => jobs.filter((j) => statusOf(j) === s).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const doing = latest('now'), paused = doing ? undefined : latest('paused')
  const steps = doing?.steps.length ? tr('{done} of {n}', { done: doing.steps.filter((s) => s.done).length, n: doing.steps.length }) : ''
  return {
    state: !since ? tr('On the road') : v.laidUp!.sorn ? tr('SORN since {date}', since) : tr('In storage since {date}', since),
    soon, main,
    late: late.length ? { text: tr('{x} late (title)', { x: late[0].r.title }), more: late.length - 1 } : undefined,
    project: doing ? { text: [doing.title, steps].filter(Boolean).join(', '), paused: false } : paused ? { text: [paused.title, pausedLine(paused)].filter(Boolean).join(', '), paused: true } : undefined,
    needs: soon > 0 || late.length > 0 || main.some((m) => m.tone === 'soon' || m.tone === 'late'),
  }
}

const toneRank: Record<DueTone, number> = { late: 0, soon: 1, ok: 2, off: 4 }
/** Late, close, fine, not set, off; inside each the order it came in, which is soonest first. */
export const bySoonest = (v: Vehicle, due: DueItem[]) => {
  const rank = (x: DueItem) => (x.due.state === 'unknown' ? 3 : toneRank[dueTone(x.r, x.due, v)])
  return [...due].sort((a, b) => rank(a) - rank(b))
}

/** "Every 6,000 miles or 1 year", "Every year", "Once": how a reminder comes back. */
export function repeats(r: Reminder, v?: Pick<Vehicle, 'unit'>): string {
  if (r.once) return tr('Just once')
  const time = r.everyMonths ? (r.everyMonths % 12 === 0 ? tr('{n} year', { n: r.everyMonths / 12 }) : tr('{n} month', { n: r.everyMonths })) : r.everyDays ? tr('{n} day', { n: r.everyDays }) : ''
  const miles = r.every ? `${num(r.every)} ${v?.unit === 'km' ? 'km' : tr('miles')}` : ''
  if (!miles && (!time || r.everyMonths === 12)) return tr('Every year')
  return tr('Every {x}', { x: [miles, time].filter(Boolean).join(tr(' or ')) })
}
