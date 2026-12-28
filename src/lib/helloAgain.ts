import { useSyncExternalStore } from 'react'
import { db, now, newId, type Vehicle, dayOf } from '../db'
import { dbName } from './demoMode'
import { daysBetween, loadDue, todayDay, usualPerDay, type Due, type Reminder } from './reminders'
import { buyLines } from './stuff'
import { syncNotifications } from './remindersNotify'

/** Hello again: after about a month away, up to three small questions on the first page. Any of them can be skipped. */
const AWAY_DAYS = 28
const LAST = `${dbName}.lastOpen`, HELLO = `${dbName}.hello`
export type Question = 'miles' | 'date' | 'bought'

const listeners = new Set<() => void>()
const store = (v: string | null) => { if (v == null) localStorage.removeItem(HELLO); else localStorage.setItem(HELLO, v); listeners.forEach((f) => f()) }

/** Call when the app opens or comes back to the front. */
export function noteVisit() {
  const last = localStorage.getItem(LAST), today = todayDay()
  if (last && daysBetween(last, today) >= AWAY_DAYS) store(JSON.stringify({ from: last, answered: [] }))
  localStorage.setItem(LAST, today)
}
export const endHello = () => store(null)
export function answer(q: Question) {
  const h = parse(localStorage.getItem(HELLO))
  if (h) store(JSON.stringify({ ...h, answered: [...h.answered, q] }))
}
const parse = (s: string | null): { from: string; answered: Question[] } | null => { try { return s ? JSON.parse(s) : null } catch { return null } }
export function useHello() {
  return parse(useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f) } }, () => localStorage.getItem(HELLO)))
}

/** What to ask: the vehicle driven most since its last reading, and the date that passed longest ago. */
export async function helloQuestions(from: string) {
  const [vehicles, due] = await Promise.all([db.vehicles.filter((v) => !v.archived && !v.laidUp && v.mileage != null).toArray(), loadDue()])
  const old = await Promise.all(vehicles.filter((v) => dayOf((v.mileageAt ?? '')) <= from).map(async (v) => {
    const perDay = await usualPerDay(v)
    const driven = perDay && v.mileageAt ? perDay * daysBetween(dayOf(v.mileageAt), todayDay()) : 0
    return { v, driven, guess: driven ? Math.round((v.mileage! + driven) / 100) * 100 : undefined }
  }))
  const miles = old.sort((a, b) => b.driven - a.driven)[0] as { v: Vehicle; guess?: number } | undefined
  const date = due.filter((x) => x.r.kind !== 'mileage' && x.due.state === 'overdue' && x.due.daysLeft != null && x.due.daysLeft < 0).sort((a, b) => a.due.daysLeft! - b.due.daysLeft!)[0] as { r: Reminder; v?: Vehicle; due: Due } | undefined
  const wishlist = buyLines(await db.tools.toArray(), await db.jobs.toArray(), await db.vehicles.toArray()).length > 0
  return { miles, date, wishlist }
}

/** Saves the guessed miles after the person said it's about right. Returns the undo. */
export async function saveGuess(v: Vehicle, reading: number) {
  const id = newId(), at = now()
  await db.mileage.add({ id, vehicleId: v.id, at, reading, unit: v.unit })
  await db.vehicles.update(v.id, { mileage: reading, mileageAt: at, updatedAt: at })
  void syncNotifications()
  return async () => { await db.mileage.delete(id); await db.vehicles.update(v.id, { mileage: v.mileage, mileageAt: v.mileageAt }); void syncNotifications() }
}
