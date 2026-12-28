import { addDays } from './reminders'

/** Google Calendar's own "new event" page with the day filled in. Nothing is saved there until the person taps Save. */
export function calendarLink(title: string, day: string, yearly: boolean) {
  const d = (x: string) => x.replaceAll('-', '')
  const q = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${d(day)}/${d(addDays(day, 1))}` })
  if (yearly) q.set('recur', 'RRULE:FREQ=YEARLY')
  return `https://calendar.google.com/calendar/render?${q}`
}
