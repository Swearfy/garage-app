import type { Vehicle } from '../db'
import type { IconName } from '../components/Icon'
import { num, shortDayFmt, tr } from '../i18n'
import { isEngineOil, type Due, type Reminder } from './reminders'

/**
 * The one place that decides the colour and the words of something that is due (PAGE-RULES 1.12 and 2):
 * green fine, amber close, red late, grey off or not set. The words or the icon always say it as well.
 */
export type DueTone = 'ok' | 'soon' | 'late' | 'off'
export const dueColour: Record<DueTone, { text: string; border: string; icon: IconName }> = {
  ok: { text: 'text-success', border: 'border-success', icon: 'check' },
  soon: { text: 'text-warning', border: 'border-warning', icon: 'schedule' },
  late: { text: 'text-error', border: 'border-error', icon: 'warn' },
  off: { text: 'text-muted', border: 'border-muted', icon: 'pause' },
}

/** Close = MOT, tax and insurance 30 days, engine oil 500 miles (800 km) or 30 days, anything else its own "remind me before". */
export function dueTone(r: Reminder, d: Due, v?: Vehicle): DueTone {
  if (d.state === 'off' || d.state === 'unknown') return 'off'
  const days = d.daysLeft ?? Infinity, left = d.distanceLeft ?? Infinity
  if (days < 0 || left <= 0) return 'late'
  if (r.kind === 'mot' || r.kind === 'tax' || r.kind === 'insurance') return days <= 30 ? 'soon' : 'ok'
  if (isEngineOil(r.title)) return days <= 30 || left <= (v?.unit === 'km' ? 800 : 500) ? 'soon' : 'ok'
  return d.dateSoon || d.distanceSoon ? 'soon' : 'ok'
}

const unit = (v?: Pick<Vehicle, 'unit'>) => (v?.unit === 'km' ? 'km' : tr('miles'))
const days = (n: number) => tr('{n} day', { n })

/** Which half counts when it is due by miles and by date: the late one, then the close one, then the miles. */
function half(d: Due): 'date' | 'distance' | undefined {
  if (d.distanceLeft == null) return d.daysLeft == null ? undefined : 'date'
  if (d.daysLeft == null || d.distanceLeft <= 0) return 'distance'
  return d.daysLeft < 0 || (d.dateSoon && !d.distanceSoon) ? 'date' : 'distance'
}

/** "300 miles late", "in 12 days", "1 May", "off, stored". `bare` leaves out "in", for a narrow box or a chip: "2,735 miles", "12 days". */
export function dueWords(d: Due, v?: Vehicle, bare = false): string {
  if (d.state === 'off') return v?.laidUp && !d.turnedOff ? (v.laidUp.sorn ? tr('off, SORN') : tr('off, stored')) : tr('off')
  if (d.state === 'unknown') return tr('not set')
  const which = half(d), soon = (x: string) => (bare ? x : tr('in {x}', { x }))
  if (which === 'distance') {
    const x = `${num(Math.abs(d.distanceLeft!))} ${unit(v)}`
    return d.distanceLeft === 0 ? tr('due now') : d.distanceLeft! < 0 ? tr('{x} late', { x }) : soon(x)
  }
  if (which === 'date') return d.daysLeft! < 0 ? tr('{x} late', { x: days(-d.daysLeft!) }) : d.daysLeft === 0 ? tr('today') : d.daysLeft! <= 60 ? soon(days(d.daysLeft!)) : shortDayFmt(d.date!)
  return d.at != null ? tr('at {x}', { x: `${num(d.at)} ${unit(v)}` }) : d.date ? shortDayFmt(d.date) : tr('not set')
}
