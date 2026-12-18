import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'

/** Fran: owner tags. A vehicle's owner is free text; empty = mine. The list of owners is whatever the vehicles use. */
export const MINE = ''
const MUTED_KEY = 'garage.ownerMuted' // this phone only: owners whose reminders do NOT alert here (default: all alert)
const FILTER_KEY = 'garage.ownerFilter'

export const cleanOwner = (s: string) => s.trim().replace(/\s+/g, ' ')

/** Reuse an existing owner's spelling ("alex" -> "Alex") so one person never becomes two chips. */
export async function canonicalOwner(raw: string): Promise<string | undefined> {
  const name = cleanOwner(raw)
  if (!name) return undefined
  const all = await db.vehicles.toArray()
  return all.find((v) => v.owner && v.owner.toLowerCase() === name.toLowerCase())?.owner ?? name
}

export function ownersOf(vehicles: { owner?: string; archived?: boolean }[]) {
  return [...new Set(vehicles.filter((v) => !v.archived && v.owner).map((v) => v.owner as string))].sort((a, b) => a.localeCompare(b))
}

export function useOwners() {
  return useLiveQuery(async () => ownersOf(await db.vehicles.toArray()), []) ?? []
}

export const mutedOwners = (): string[] => { try { return JSON.parse(localStorage.getItem(MUTED_KEY) ?? '[]') } catch { return [] } }
export function setOwnerAlerts(owner: string, on: boolean) {
  const rest = mutedOwners().filter((o) => o !== owner)
  localStorage.setItem(MUTED_KEY, JSON.stringify(on ? rest : [...rest, owner]))
  window.dispatchEvent(new Event('garage-owner-alerts'))
}
/** Does a reminder on this vehicle alert on this phone? Mine always does. */
export const alertsFor = (v?: { owner?: string }) => !v?.owner || !mutedOwners().includes(v.owner)

export function useMutedOwners() {
  const [m, setM] = useState(mutedOwners)
  useEffect(() => { const f = () => setM(mutedOwners()); window.addEventListener('garage-owner-alerts', f); return () => window.removeEventListener('garage-owner-alerts', f) }, [])
  return m
}

/** Garage filter: null = All, '' = Mine, else an owner's name. Remembered. */
export const loadOwnerFilter = (): string | null => { const s = localStorage.getItem(FILTER_KEY); return s === null || s === '\u0000' ? null : s }
export const saveOwnerFilter = (f: string | null) => localStorage.setItem(FILTER_KEY, f === null ? '\u0000' : f)
