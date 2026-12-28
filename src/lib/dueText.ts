import type { Due } from './reminders'
import { roughly } from './reminders'
import { num, shortDayFmt, tr } from '../i18n'

/**
 * Picture garage: when something is due, in a few calm words. "30 Jan, in 5 weeks" · "in 1,973 miles" · "1 May".
 * long = with the date (vehicle page); otherwise just how soon (Vehicles page). soon = show it in amber.
 */
export function dueText(due: Due, unit: 'mi' | 'km' | undefined, long = false, snoozedUntil?: string): { text: string; soon: boolean; /** due by miles and by date: the other one, for a second line */ or?: string } {
  const u = unit === 'km' ? 'km' : tr('miles')
  const day = shortDayFmt
  const soon = due.state === 'soon' || due.state === 'overdue'
  if (due.state === 'off' || due.state === 'unknown') return { text: due.text, soon: false }
  if (due.state === 'snoozed' && snoozedUntil) return { text: tr('Put off until {date}', { date: day(snoozedUntil) }), soon: false }
  if (due.daysLeft != null && due.distanceLeft != null) {
    const d = due.daysLeft, m = due.distanceLeft
    // The overdue one on top, then the one that is soon, then the miles.
    const dateFirst = d < 0 ? m > 0 : m > 0 && !!due.dateSoon && !due.distanceSoon
    const one = dueText(dateFirst ? { ...due, distanceLeft: undefined, at: undefined } : { ...due, daysLeft: undefined, date: undefined }, unit, long)
    const other = dateFirst ? tr('in {x}', { x: `${num(m)} ${u}` }) : day(due.date!)
    return { ...one, soon, or: d < 0 && m <= 0 ? undefined : tr('or {x}', { x: other }) }
  }
  if (due.distanceLeft != null && due.distanceLeft <= 0) return { text: due.distanceLeft === 0 ? tr('Due now') : tr('Due now, {x} over', { x: `${num(-due.distanceLeft)} ${u}` }), soon }
  if (due.daysLeft != null && due.daysLeft < 0) return { text: tr('Was due {date}', { date: day(due.date!) }), soon }
  if (due.distanceLeft != null) return { text: tr('in {x}', { x: `${num(due.distanceLeft)} ${u}` }), soon }
  if (due.daysLeft != null) {
    if (due.daysLeft === 0) return { text: tr('Today'), soon }
    const near = tr('in {x}', { x: roughly(due.daysLeft) })
    if (due.daysLeft > 60) return { text: day(due.date!), soon }
    return { text: long ? `${day(due.date!)}, ${near}` : near, soon }
  }
  if (due.at != null) return { text: tr('at {x}', { x: `${num(due.at)} ${u}` }), soon }
  return { text: due.text, soon }
}
