import { strToU8, strFromU8, zipSync, unzipSync, type Zippable } from 'fflate'
import type { Table } from 'dexie'
import { db, today, type BinEntry, type BinRow, type Job, type Setting, type Vehicle } from '../db'
import { budgetSettings, withoutLater } from './convert13'
import { withParts } from './fits'
import { tr } from '../i18n'
import { mergeCardRows } from './cardFigures'
import { isRecord, syncVehicleMileage } from './history'
import { DEVICE_ONLY } from './vault'
import { isoDay as localDay } from './reminders'

/**
 * Backup = one zip holding:
 * - backup.json: every table, exact, for restoring (photos point to files)
 * - csv/<table>.csv: the same data for Excel or Google Sheets, `id` first, UTF-8 with BOM
 * - csv/job_tools.csv: which tools each job needs, with readable names
 * - photos/<id>.jpg
 * Covers every Dexie table automatically, so new tables (reminders, projects) are included.
 */

type Row = Record<string, unknown>
const BOM = '\uFEFF'

function cell(v: unknown): string {
  if (v == null) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: Row[]): string {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  cols.sort((a, b) => (a === 'id' ? -1 : b === 'id' ? 1 : 0))
  return BOM + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n') + '\r\n'
}

export async function buildBackup(): Promise<Blob> {
  const files: Zippable = {}
  const all: Record<string, Row[]> = {}
  for (const t of db.tables) {
    let rows = (await t.toArray()) as Row[]
    if (t.name === 'settings') rows = rows.filter((r) => !DEVICE_ONLY.includes(r.key as string))
    if (t.name === 'photos') {
      for (const r of rows) {
        const blob = r.blob as Blob
        files[`photos/${r.id}.jpg`] = new Uint8Array(await blob.arrayBuffer())
      }
      all[t.name] = rows.map(({ blob: _b, ...rest }) => ({ ...rest, file: `photos/${rest.id}.jpg` }))
    } else if (t.name === 'manuals') {
      // Mao: the user's manual PDFs go in manuals/.
      for (const r of rows) files[`manuals/${r.id}.pdf`] = new Uint8Array(await (r.blob as Blob).arrayBuffer())
      all[t.name] = rows.map(({ blob: _b, ...rest }) => ({ ...rest, file: `manuals/${rest.id}.pdf` }))
    } else if (t.name === 'bin') {
      // Recently deleted: its pictures go in bin/.
      all.bin = await Promise.all((rows as unknown as BinEntry[]).map(async (b) => ({ ...b, rows: await Promise.all(b.rows.map(async (x, i) => {
        const { blob, ...rest } = x.value as { blob?: Blob }
        if (!blob) return x
        files[`bin/${b.id}-${i}`] = new Uint8Array(await blob.arrayBuffer())
        return { table: x.table, value: rest, file: `bin/${b.id}-${i}` }
      })) }))) as unknown as Row[]
      continue
    } else {
      all[t.name] = rows
    }
    files[`csv/${t.name}.csv`] = strToU8(toCsv(all[t.name]))
  }

  // Readable join so a spreadsheet shows which tools each job needs.
  const tools = new Map((all.tools ?? []).map((t) => [t.id, t.name]))
  const jobTools = (all.jobs ?? []).flatMap((j) => ((j.toolIds as string[]) ?? []).map((tid) => ({ jobId: j.id, job: j.title, toolId: tid, tool: tools.get(tid) ?? '' })))
  files['csv/job_tools.csv'] = strToU8(toCsv(jobTools))

  files['backup.json'] = strToU8(JSON.stringify({ app: 'garage', version: db.verno, exportedAt: new Date().toISOString(), tables: all }, null, 1))
  files['README.txt'] = strToU8('Garage app backup.\r\nbackup.json restores everything (Settings > Restore from backup).\r\ncsv/ opens in Excel or Google Sheets. The id column never changes.\r\nphotos/ holds your photos.\r\n')
  return new Blob([zipSync(files, { level: 6 })], { type: 'application/zip' })
}

export const backupFileName = () => `garage-backup-${today()}.zip`

export interface OpenedBackup { day?: string; vehicles: number; projects: number; items: number; reminders: number; /** Puts it back in one go. Returns the undo. */ apply: () => Promise<() => Promise<void>> }

/** Reads a backup without changing anything, so the person can see what is in it first. */
export async function openBackup(file: File): Promise<OpenedBackup> {
  let unzipped: Record<string, Uint8Array>, data: { exportedAt?: string; tables: Record<string, Row[]> }
  try {
    unzipped = unzipSync(new Uint8Array(await file.arrayBuffer()))
    data = JSON.parse(strFromU8(unzipped['backup.json']))
    if (!data.tables) throw new Error('no tables')
  } catch { throw new Error(tr("That file isn't a backup from this app.")) }
  const count = (t: string) => data.tables[t]?.length ?? 0
  return { day: data.exportedAt && localDay(new Date(data.exportedAt)), vehicles: count('vehicles'), projects: ((data.tables.jobs ?? []) as unknown as Job[]).filter((j) => !isRecord(j)).length, items: count('tools'), reminders: count('reminders'), apply: () => restore(data.tables, unzipped) }
}

/** Merges by id: records in the backup replace ones with the same id, others are kept. */
async function restore(tables: Record<string, Row[]>, unzipped: Record<string, Uint8Array>) {
  const before: { table: Table<Row, string>; ids: string[]; rows: Row[] }[] = []
  // Taken out and added, not written over: the hooks in db.ts would treat it as an edit and drop a project's place in the list.
  const swap = async (table: Table<Row, string>, ids: string[], rows: Row[]) => { await table.bulkDelete(ids); await table.bulkAdd(rows) }
  await db.transaction('rw', db.tables, async () => {
    const merged = await sameCategories(tables.categories ?? [])
    for (const [name, rows] of Object.entries(tables)) {
      const table = db.tables.find((t) => t.name === name) as Table<Row, string> | undefined
      if (!table) continue   // a table this version of the app doesn't know yet
      const ready = name === 'photos' || name === 'manuals'
        ? rows.filter((r) => unzipped[r.file as string]).map(({ file, ...r }) => ({ ...r, blob: new Blob([unzipped[file as string] as Uint8Array<ArrayBuffer>], { type: name === 'manuals' ? 'application/pdf' : 'image/jpeg' }) }))
        // A folder chosen on a device doesn't travel; older backups still hold a useless copy of it.
        : name === 'bin' ? (rows as unknown as BinEntry[]).map((b) => ({ ...b, rows: (b.rows as (BinRow & { file?: string })[]).map(({ file, ...x }) => (file && unzipped[file] ? { ...x, value: { ...(x.value as object), blob: new Blob([unzipped[file] as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }) } } : x)) })) as unknown as Row[]
        : name === 'settings' ? budgetSettings((rows as unknown as Setting[]).filter((r) => !DEVICE_ONLY.includes(r.key))) as unknown as Row[]
        : name === 'tools' ? rows.map((r) => withParts(withoutLater(r))) : rows
      const key = table.schema.primKey.keyPath as string
      const ids = ready.map((r) => (r as Row)[key] as string)
      const old = (await table.bulkGet(ids)).filter((r) => r != null) as Row[]
      if (name === 'categories') old.push(...merged.categories)
      if (name === 'tools') { const has = new Set(ids); for (const t of merged.tools) if (!has.has(t.id as string)) { old.push(t); ids.push(t.id as string); ready.push({ ...t, categoryId: merged.to.get(t.categoryId as string) } as never) } }
      before.push({ table, ids, rows: old })
      await swap(table, name === 'categories' ? [...ids, ...merged.categories.map((c) => c.id as string)] : ids, ready)
    }
  })
  // The backup's mileage may be older than readings that stay: the newest one counts.
  for (const v of (tables.vehicles ?? []) as unknown as Vehicle[]) {
    const last = (await db.mileage.where('vehicleId').equals(v.id).sortBy('at')).at(-1)
    if (last && last.at.slice(0, 10) > (v.mileageAt ?? '').slice(0, 10)) await syncVehicleMileage(v.id)
  }
  await mergeCardRows()   // an older backup may still have a figure twice
  return () => db.transaction('rw', db.tables, async () => { for (const b of before) await swap(b.table, b.ids, b.rows) })
}

/**
 * Every new app starts with its own copy of the usual categories, under other ids. One with the same name as in the backup
 * becomes the backup's; an empty one is dropped when there is nothing in the app yet (it may be in another language).
 */
async function sameCategories(incoming: Row[]) {
  const word = (c: Row) => String(c.name).trim().toLowerCase()
  const ids = new Set(incoming.map((c) => c.id)), byName = new Map(incoming.map((c) => [word(c), c.id as string]))
  const mine = (await db.categories.toArray() as unknown as Row[]).filter((c) => !ids.has(c.id))
  const fresh = incoming.length > 0 && !(await db.tools.count())
  const categories = mine.filter((c) => byName.has(word(c)) || fresh)
  const to = new Map(categories.map((c) => [c.id as string, byName.get(word(c))]))
  const tools = (await db.tools.toArray() as unknown as Row[]).filter((t) => to.has(t.categoryId as string))
  return { categories, tools, to }
}
