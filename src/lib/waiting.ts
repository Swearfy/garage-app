import type { Job } from '../db'
import { shortDayFmt, tr } from '../i18n'
import { todayDay } from './reminders'

const reason = (j: Job) => (j.status === 'Sent to a shop' ? (j.doneBy ? tr('At {x}', { x: j.doneBy }) : tr('At a garage')) : j.status === 'Paused' ? (j.pausedReason ?? '') : tr('Needs tools or parts'))

/** Why a project waits: "Too cold, asks again 1 Mar". Shared with the project page. */
export function waitingWhy(j: Job): string {
  const why = reason(j)
  // Once the day has passed: "Too cold, resume?".
  const ask = !j.askAt ? '' : j.askAt <= todayDay() ? tr('resume?') : tr('reminder {date}', { date: shortDayFmt(j.askAt) })
  if (!why && ask) return ask.charAt(0).toLocaleUpperCase() + ask.slice(1)
  return [why, ask].filter(Boolean).join(', ')
}

/** A small letter inside a sentence, but MOT and WD-40 stay as they are. */
export const midSentence = (s: string) => (/^\p{Lu}[\p{Ll}\s]/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s)
/** The same for a list: "too cold, back 1 Mar". Empty when nothing was filled in. */
export function pausedLine(j: Job): string {
  const ask = !j.askAt ? '' : j.askAt <= todayDay() ? tr('resume?') : tr('back {date}', { date: shortDayFmt(j.askAt) })
  return [midSentence(reason(j).trim()), ask].filter(Boolean).join(', ')
}
