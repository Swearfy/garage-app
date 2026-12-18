import { inDemo } from './demoMode'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { addDays, loadDue, soonWindow, parseDay, todayDay } from './reminders'
import { locale, tr } from '../i18n'
import { alertsFor } from './owners'

/**
 * Phone notifications for date reminders.
 * On Android this uses the Capacitor LocalNotifications plugin once it is installed:
 *   npm i @capacitor/local-notifications && npx cap sync android
 * Until then (and on the web) it does nothing; reminders still show in the app.
 * Distance reminders can't be timed, so they only show in the app when you update the mileage.
 */
export interface PlannedNotice { id: number; title: string; body: string; at: Date }

interface LocalNotificationsPlugin {
  requestPermissions(): Promise<{ display: string }>
  getPending(): Promise<{ notifications: { id: number }[] }>
  cancel(o: { notifications: { id: number }[] }): Promise<void>
  schedule(o: { notifications: { id: number; title: string; body: string; schedule: { at: Date; allowWhileIdle: boolean } }[] }): Promise<unknown>
}
const LocalNotifications = registerPlugin<LocalNotificationsPlugin>('LocalNotifications')

export const notificationsAvailable = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('LocalNotifications')

/** Stable 31-bit number for a reminder id plus a slot (0 = heads-up, 1 = on the day). */
function noticeId(id: string, slot: number) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0
  return ((h & 0x3fffffff) << 1 | slot) >>> 0
}
const at9 = (day: string) => { const d = parseDay(day); d.setHours(9, 0, 0, 0); return d }

/** What would be scheduled now. Pure, so it can be shown or tested without a phone. */
export async function planNotices(): Promise<PlannedNotice[]> {
  const list = await loadDue()
  const out: PlannedNotice[] = []
  const t = Date.now()
  for (const { r, v, due } of list) {
    if (!alertsFor(v)) continue // Fran: this owner's alerts are off on this phone
    // Distance reminders use the estimate from usual mileage, worded as "about".
    const when = due.date ?? due.estDate
    if (!when) continue
    const about = !due.date
    const name = v ? `${v.nickname}: ${r.title}` : r.title
    const ends = r.kind === 'tax' || r.kind === 'insurance'
    const heads = r.snoozedUntil && r.snoozedUntil > todayDay() ? r.snoozedUntil : addDays(when, -soonWindow(r, v).days)
    out.push({ id: noticeId(r.id, 0), title: name, body: ((date: string) => about ? tr('Due in about {x}, around {date}', { x: `${due.distanceLeft?.toLocaleString(locale())} ${v?.unit === 'km' ? 'km' : tr('miles')}`, date }) : tr(ends ? 'Ends on {date}' : 'Due on {date}', { date }))(parseDay(when).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })), at: at9(heads) })
    if (!about) out.push({ id: noticeId(r.id, 1), title: name, body: ends ? tr('Ends today') : tr('Due today'), at: at9(when) })
  }
  return out.filter((n) => n.at.getTime() > t).sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 60)
}

/** Replace all scheduled notifications with the current plan. Call on launch and after any reminder change. */
export async function syncNotifications() {
  if (inDemo) return // demo reminders must never reach the phone
  if (!notificationsAvailable()) return
  try {
    const perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') return
    const pending = await LocalNotifications.getPending()
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) })
    const plan = await planNotices()
    if (plan.length) await LocalNotifications.schedule({ notifications: plan.map((n) => ({ id: n.id, title: n.title, body: n.body, schedule: { at: n.at, allowWhileIdle: true } })) })
  } catch (e) {
    console.warn(tr('Could not schedule reminders'), e)
  }
}
