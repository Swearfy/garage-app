import { strToU8, strFromU8, zipSync, unzipSync, type Zippable } from 'fflate'
import { db, today } from '../db'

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
    const rows = (await t.toArray()) as Row[]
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

/** Restore merges by id: records in the backup replace ones with the same id; others are kept. */
export async function restoreBackup(file: File): Promise<string> {
  const unzipped = unzipSync(new Uint8Array(await file.arrayBuffer()))
  const raw = unzipped['backup.json']
  if (!raw) throw new Error('This zip has no backup.json, so it is not a Garage backup.')
  const data = JSON.parse(strFromU8(raw)) as { tables: Record<string, Row[]> }
  const counts: string[] = []
  await db.transaction('rw', db.tables, async () => {
    for (const [name, rows] of Object.entries(data.tables)) {
      const table = db.tables.find((t) => t.name === name)
      if (!table) continue   // a table this version of the app doesn't know yet
      const ready = name === 'photos' || name === 'manuals'
        ? rows.filter((r) => unzipped[r.file as string]).map(({ file, ...r }) => ({ ...r, blob: new Blob([unzipped[file as string]], { type: name === 'manuals' ? 'application/pdf' : 'image/jpeg' }) }))
        : rows
      await table.bulkPut(ready)
      counts.push(`${ready.length} ${name}`)
    }
  })
  return `Restored ${counts.join(', ')}.`
}
