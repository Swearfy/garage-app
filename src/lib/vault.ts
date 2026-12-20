import { strToU8, zipSync, type Zippable } from 'fflate'
import { flattenedCached } from './flattenMarks'
import { db, type Job, type Photo, type Project, type Tool, type Vehicle } from '../db'
import { quickLookKeys } from '../db'
import { toCsv } from './export'
import type { Reminder } from './reminders'
import { sheetVaultFiles } from './specSheetVault'
import { locale } from '../i18n'

/**
 * Mark (P1.14a–b): the Obsidian-style vault (07-markdown-vault.md).
 * One note per vehicle, project, job and tool, linked with [[wikilinks]], fields as YAML properties,
 * a stable `id` in every note. Photos go to attachments/. Mileage and reminders go to _app/*.csv.
 * Phase 1 is one way (app → vault). Reading edits back ("Rescan vault") comes next.
 */

export type VaultFiles = Map<string, string | Blob>

const bad = /[*"\\/<>:|?#^[\]]/g
const clean = (s: string) => s.replace(bad, ' ').replace(/\s+/g, ' ').trim() || 'Untitled'

/** YAML scalar. Strings are double-quoted (valid YAML), so links and odd characters are safe. */
function y(v: unknown): string {
  if (v == null || v === '') return ''
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return `[${v.map((x) => JSON.stringify(String(x))).join(', ')}]`
  return JSON.stringify(String(v))
}
function frontMatter(props: Record<string, unknown>) {
  return ['---', ...Object.entries(props).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${y(v)}`.trimEnd()), '---'].join('\n')
}
const link = (name?: string) => (name ? `[[${name}]]` : undefined)
const ext = (b: Blob) => (b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg')

/** Gives each item a unique, safe note name. Same input → same names, so files don't jump around. */
function namer() {
  const used = new Set<string>()
  return (wanted: string) => {
    const base = clean(wanted)
    let n = base, i = 2
    while (used.has(n.toLowerCase())) n = `${base} (${i++})`
    used.add(n.toLowerCase())
    return n
  }
}

export async function buildVault(): Promise<VaultFiles> {
  const [vehicles, projects, jobs, tools, categories, photos, mileage, reminders] = await Promise.all([
    db.vehicles.toArray(), db.projects.toArray(), db.jobs.toArray(), db.tools.toArray(),
    db.categories.toArray(), db.photos.toArray(), db.mileage.toArray(), db.reminders.toArray(),
  ])
  const byCreated = <T extends { createdAt: string; id: string }>(a: T[]) => [...a].sort((p, q) => p.createdAt.localeCompare(q.createdAt) || p.id.localeCompare(q.id))
  const name = namer()
  const vName = new Map(byCreated(vehicles).map((v) => [v.id, name(v.nickname)]))
  const pName = new Map(byCreated(projects).map((p) => [p.id, name(p.title)]))
  const jName = new Map(byCreated(jobs).map((j) => [j.id, name(`${(j.doneAt ?? j.createdAt).slice(0, 10)} ${j.title}`)]))
  const tName = new Map(byCreated(tools).map((t) => [t.id, name(t.name)]))
  const cat = (id: string) => categories.find((c) => c.id === id)?.name
  const files: VaultFiles = new Map()

  // Photos → attachments/, marks next to them so nothing is lost.
  const photoFile = new Map<string, string>()
  for (const p of [...photos].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const owner = p.jobId ? jName.get(p.jobId) : vehicles.find((v) => v.photoId === p.id)?.nickname
    const base = name(`${owner ?? 'Photo'} ${p.createdAt.slice(0, 10)}`)
    const fname = `${base}.${ext(p.blob)}`
    photoFile.set(p.id, fname)
    files.set(`attachments/${fname}`, p.blob)
    if (p.marks?.length) {
      files.set(`attachments/${fname}.annotations.json`, JSON.stringify({ id: p.id, caption: p.caption, width: p.width, height: p.height, marks: p.marks }, null, 1))
      // Mark 20 Dec: a flattened copy with the drawing on it; notes embed this one so the marks show in any app.
      const flat = await flattenedCached(p)
      if (flat) { files.set(`attachments/${base}.annotated.png`, flat); photoFile.set(p.id, `${base}.annotated.png`) }
    }
  }

  for (const v of vehicles) files.set(`Vehicles/${vName.get(v.id)}.md`, vehicleNote(v, vName.get(v.id)!, projects, jobs, pName, jName, photoFile, reminders.filter((r) => r.vehicleId === v.id)))
  for (const p of projects) files.set(`Projects/${pName.get(p.id)}.md`, projectNote(p, pName.get(p.id)!, jobs, vName, jName, tName))
  for (const j of jobs) files.set(`Jobs/${jName.get(j.id)}.md`, jobNote(j, jName.get(j.id)!, vName, pName, tName, photos.filter((p) => p.jobId === j.id), photoFile))
  for (const t of tools) files.set(`Tools/${tName.get(t.id)}.md`, toolNote(t, tName.get(t.id)!, cat(t.categoryId)))

  // Mao: manuals to attachments/, and each vehicle's torque and fluids sheet as its own note.
  for (const [k, v] of await sheetVaultFiles(vName)) files.set(k, v)

  files.set('_app/mileage.csv', toCsv(mileage.map((m) => ({ ...m, vehicle: vName.get(m.vehicleId) }))))
  files.set('_app/costs.csv', toCsv((await db.spends.toArray()).map((x) => ({ ...x, vehicle: x.vehicleId ? vName.get(x.vehicleId) : undefined, project: x.projectId ? pName.get(x.projectId) : undefined }))))
  files.set('_app/reminders.csv', toCsv(reminders.map((r) => ({ ...r, history: r.history ? JSON.stringify(r.history) : undefined, only: r.only ? JSON.stringify(r.only) : undefined, vehicle: r.vehicleId ? vName.get(r.vehicleId) : undefined }))))
  // Settings worth keeping (budget, Fran's reminder templates). The folder handle and internal flags stay out.
  const keep = (await db.settings.toArray()).filter((x) => !['vaultHandle', 'vaultWrittenAt', 'filledFromNotes'].includes(x.key))
  files.set('_app/settings.json', JSON.stringify(Object.fromEntries(keep.map((x) => [x.key, x.value])), null, 1))
  files.set('README.md', `# Garage vault\n\nWritten by the Garage app. Open this folder in Obsidian.\n\n- Every note has an \`id\`: the app matches by it, so renaming a note is fine.\n- The app writes the properties and the Steps list. Your own writing under **My notes** is kept.\n- Figures marked ❓ aren't confirmed. If a sticker on the vehicle disagrees, the sticker wins.\n`)
  return files
}

function vehicleNote(v: Vehicle, n: string, projects: Project[], jobs: Job[], pName: Map<string, string>, jName: Map<string, string>, photoFile: Map<string, string>, reminders: Reminder[]) {
  const specs = quickLookKeys.map(([k, label]) => {
    const f = v.specs?.[k]
    return f?.value ? `- **${label}:** ${f.value}${f.confirmed ? '' : ' ❓'}${f.source ? ` ([source](${f.source}))` : ''}` : null
  }).filter(Boolean)
  const myProjects = projects.filter((p) => p.vehicleId === v.id)
  const looseJobs = jobs.filter((j) => j.vehicleId === v.id && !j.projectId)
  return [
    frontMatter({ id: v.id, type: 'vehicle', kind: v.kind, reg: v.reg, make: v.make, model: v.model, year: v.year, fuel: v.fuel,
      engineCode: v.engineCode, firstRegistered: v.firstRegistered, owner: v.owner, unit: v.unit, mileage: v.mileage, mileageAt: v.mileageAt,
      archived: v.archived || undefined, tags: ['vehicle'] }),
    `# ${n}`,
    v.photoId && photoFile.get(v.photoId) ? `![[${photoFile.get(v.photoId)}]]` : '',
    specs.length ? `## Quick look\n${specs.join('\n')}` : '',
    myProjects.length ? `## Projects\n${myProjects.map((p) => `- [[${pName.get(p.id)}]] (${p.status})`).join('\n')}` : '',
    reminders.length ? `## Reminders\n${reminders.map((r) => `- ${r.title}${r.off ? ' (turned off)' : r.dueDate ? `: due ${r.dueDate}` : r.every ? `: every ${r.every.toLocaleString(locale())} ${v.unit === 'km' ? 'km' : 'miles'}${r.everyMonths ? ` or ${r.everyMonths} months` : ''}` : r.everyMonths ? `: every ${r.everyMonths} months` : ': no date yet'}`).join('\n')}` : '',
    looseJobs.length ? `## Jobs not in a project\n${looseJobs.map((j) => `- [[${jName.get(j.id)}]] (${j.status})`).join('\n')}` : '',
    `## My notes\n${v.notes ?? ''}`,
  ].filter(Boolean).join('\n\n') + '\n'
}

function projectNote(p: Project, n: string, jobs: Job[], vName: Map<string, string>, jName: Map<string, string>, tName: Map<string, string>) {
  const mine = jobs.filter((j) => j.projectId === p.id)
  return [
    frontMatter({ id: p.id, type: 'project', vehicle: link(p.vehicleId ? vName.get(p.vehicleId) : undefined), status: p.status,
      tools: p.toolIds.map((id) => tName.get(id)).filter(Boolean).map((x) => `[[${x}]]`), tags: ['project'] }),
    `# ${n}`,
    mine.length ? `## Jobs\n${mine.map((j) => `- [[${jName.get(j.id)}]] (${j.status})`).join('\n')}` : '',
    `## My notes\n${p.notes ?? ''}`,
  ].filter(Boolean).join('\n\n') + '\n'
}

/**
 * Mark 19 Dec (sketch log): stages as ### headings, steps as checkboxes, and each step's photos, sketches and notes
 * indented under it, in order, so the note reads as a log in any Markdown app.
 */
function stepsLog(j: Job, photoFile: Map<string, string>) {
  const log = j.log ?? []
  const under = (stepId: string) => log.filter((e) => e.stepId === stepId).sort((a, b) => a.at.localeCompare(b.at))
    .map((e) => (e.photoId && photoFile.get(e.photoId) ? `  ![[${photoFile.get(e.photoId)}]]` : e.text ? `  ${e.text.replace(/\n/g, ' ')}` : '')).filter(Boolean)
  const line = (s: Job['steps'][number]) => [`- [${s.done ? 'x' : ' '}] ${s.text}`, ...under(s.id)].join('\n')
  const stages = j.stages ?? []
  const known = new Set(stages.map((s) => s.id))
  const loose = j.steps.filter((s) => !s.stageId || !known.has(s.stageId))
  return [
    ...(loose.length ? [loose.map(line).join('\n')] : []),
    ...stages.map((st) => `### ${st.name}\n${j.steps.filter((s) => s.stageId === st.id).map(line).join('\n')}`),
  ].join('\n\n')
}

function jobNote(j: Job, _n: string, vName: Map<string, string>, pName: Map<string, string>, tName: Map<string, string>, photos: Photo[], photoFile: Map<string, string>) {
  return [
    frontMatter({ id: j.id, type: 'job', vehicle: link(j.vehicleId ? vName.get(j.vehicleId) : undefined),
      project: link(j.projectId ? pName.get(j.projectId) : undefined), status: j.status, date: (j.doneAt ?? j.createdAt).slice(0, 10),
      doneBy: j.doneBy, shopCost: j.shopCost, tools: j.toolIds.map((id) => tName.get(id)).filter(Boolean).map((x) => `[[${x}]]`), tags: ['job'] }),
    `# ${j.title}`,
    j.steps.length ? `## Steps\n${stepsLog(j, photoFile)}` : '',
    j.parts.length ? `## Parts and fluids\n${j.parts.map((p) => `- [${p.bought ? 'x' : ' '}] ${p.name}${p.price != null ? ` · £${p.price.toFixed(2)}` : ''}${p.url ? ` · [link](${p.url})` : ''}`).join('\n')}` : '',
    photos.length ? `## Photos\n${photos.map((p) => `![[${photoFile.get(p.id)}]]${p.caption ? `\n${p.caption}` : ''}`).join('\n\n')}` : '',
    `## My notes\n${j.notes ?? ''}`,
  ].filter(Boolean).join('\n\n') + '\n'
}

function toolNote(t: Tool, n: string, category?: string) {
  return [
    frontMatter({ id: t.id, type: 'tool', state: t.state, category, wishStatus: t.wishStatus, ownedDetail: t.ownedDetail,
      price: t.price, paid: t.paid, boughtAt: t.boughtAt, deal: t.deal?.url ?? t.deal?.name, dealPrice: t.deal?.price,
      upgrade: t.upgrade?.name, upgradeUrl: t.upgrade?.url, aliases: n !== t.name ? [t.name] : undefined, tags: ['tool'] }),
    `# ${t.name}`,
    `## My notes\n${t.notes ?? ''}`,
  ].join('\n\n') + '\n'
}

/** Export the whole vault as a zip (works everywhere, including the preview and Android Chrome). */
export async function vaultZip(): Promise<Blob> {
  const files = await buildVault()
  const z: Zippable = {}
  for (const [path, body] of files) z[`GarageVault/${path}`] = typeof body === 'string' ? strToU8(body) : new Uint8Array(await body.arrayBuffer())
  return new Blob([zipSync(z, { level: 6 }) as BlobPart], { type: 'application/zip' })
}

// ---- Live mirror to a folder (desktop Chrome/Edge: File System Access API) ----
type DirHandle = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
}
export const canPickFolder = () => typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'

export async function pickVaultFolder() {
  const h = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker({ id: 'garage-vault', mode: 'readwrite' })
  await db.settings.put({ key: 'vaultHandle', value: h })
  last.clear()
  await writeVault()
  return h.name
}
export async function forgetVaultFolder() { await db.settings.delete('vaultHandle'); last.clear() }
export async function vaultFolder(): Promise<{ name: string; ok: boolean } | undefined> {
  const h = (await db.settings.get('vaultHandle'))?.value as DirHandle | undefined
  if (!h) return undefined
  return { name: h.name, ok: (await h.queryPermission?.({ mode: 'readwrite' })) === 'granted' }
}
/** Needs a tap (browser rule), so Settings shows a "Reconnect" button when this is false. */
export async function reconnectVaultFolder() {
  const h = (await db.settings.get('vaultHandle'))?.value as DirHandle | undefined
  const ok = (await h?.requestPermission?.({ mode: 'readwrite' })) === 'granted'
  if (ok) await writeVault()
  return ok
}

const last = new Map<string, string | Blob>() // what we last wrote, so only changes are written

async function fileIn(root: FileSystemDirectoryHandle, path: string, create: boolean) {
  const parts = path.split('/'); const fname = parts.pop()!
  let dir = root
  for (const p of parts) dir = await dir.getDirectoryHandle(p, { create })
  return { dir, fname }
}

/** Write changed notes and remove notes the app wrote before that no longer exist. */
export async function writeVault() {
  const h = (await db.settings.get('vaultHandle'))?.value as DirHandle | undefined
  if (!h || (await h.queryPermission?.({ mode: 'readwrite' })) !== 'granted') return false
  const files = await buildVault()
  for (const [path, body] of files) {
    if (last.get(path) === body || (typeof body === 'string' && last.get(path) === body)) continue
    if (body instanceof Blob && last.get(path) instanceof Blob && (last.get(path) as Blob).size === body.size) continue
    const { dir, fname } = await fileIn(h, path, true)
    // Keep the user's own "My notes" if they edited the note in Obsidian since we wrote it.
    let out: string | Blob = body
    if (typeof body === 'string' && path.endsWith('.md')) out = await keepMyNotes(dir, fname, body)
    const w = await (await dir.getFileHandle(fname, { create: true })).createWritable()
    await w.write(out); await w.close()
    last.set(path, body)
  }
  // Remove files the app wrote earlier (listed in _app/written.json) that are gone now.
  const before: string[] = await readJson(h, '_app/written.json') ?? []
  for (const path of before) {
    if (files.has(path)) continue
    try { const { dir, fname } = await fileIn(h, path, false); await dir.removeEntry(fname) } catch { /* already gone */ }
  }
  const { dir, fname } = await fileIn(h, '_app/written.json', true)
  const w = await (await dir.getFileHandle(fname, { create: true })).createWritable()
  await w.write(JSON.stringify([...files.keys()], null, 1)); await w.close()
  await db.settings.put({ key: 'vaultWrittenAt', value: new Date().toISOString() })
  return true
}

async function readJson<T>(root: FileSystemDirectoryHandle, path: string): Promise<T | undefined> {
  try { const { dir, fname } = await fileIn(root, path, false); return JSON.parse(await (await (await dir.getFileHandle(fname)).getFile()).text()) as T } catch { return undefined }
}

async function keepMyNotes(dir: FileSystemDirectoryHandle, fname: string, fresh: string) {
  try {
    const old = await (await (await dir.getFileHandle(fname)).getFile()).text()
    const mine = old.split('\n## My notes\n')[1]
    if (mine == null) return fresh
    const [head] = fresh.split('\n## My notes\n')
    return `${head}\n## My notes\n${mine}`
  } catch { return fresh }
}

let timer: number | undefined
/** Start mirroring: any change to the data rewrites the vault two seconds later. */
export function startVaultMirror() {
  const tables = ['vehicles', 'projects', 'jobs', 'tools', 'categories', 'photos', 'mileage', 'reminders', 'specRows', 'manuals', 'spends']
  for (const name of tables) {
    const t = db.table(name)
    const kick = () => { clearTimeout(timer); timer = window.setTimeout(() => { void writeVault() }, 2000) }
    t.hook('creating', function () { this.onsuccess = kick })
    t.hook('updating', function () { this.onsuccess = kick })
    t.hook('deleting', function () { this.onsuccess = kick })
  }
  void writeVault()
}

// ---- Reading edits back (P1.14c "Rescan"): properties, checkboxes and My notes, matched by id ----
type Props = Record<string, unknown>

/** Reads our front matter, and the plain YAML Obsidian writes when you edit a property there. */
export function parseNote(text: string): { props: Props; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
  if (!m) return { props: {}, body: text }
  const props: Props = {}
  let listKey: string | undefined
  for (const line of m[1].split(/\r?\n/)) {
    const item = /^\s+-\s+(.*)$/.exec(line)
    if (item && listKey) { (props[listKey] as unknown[]).push(scalar(item[1])); continue }
    const kv = /^([\w-]+):\s*(.*)$/.exec(line)
    if (!kv) continue
    listKey = undefined
    if (kv[2] === '') { props[kv[1]] = []; listKey = kv[1]; continue }
    props[kv[1]] = scalar(kv[2])
  }
  return { props, body: text.slice(m[0].length) }
}
function scalar(raw: string): unknown {
  const s = raw.trim()
  if (s.startsWith('"') || s.startsWith('[')) { try { return JSON.parse(s) } catch { /* fall through */ } }
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'")
  if (s === 'true' || s === 'false') return s === 'true'
  if (s !== '' && !Number.isNaN(Number(s))) return Number(s)
  return s
}
const section = (body: string, title: string) => {
  const i = body.indexOf(`\n## ${title}\n`)
  if (i < 0) return undefined
  const rest = body.slice(i + title.length + 5)
  const j = rest.search(/\n## /)
  return j < 0 ? rest : rest.slice(0, j)
}
const checks = (txt?: string) => (txt ?? '').split('\n').map((l) => /^- \[( |x|X)\] (.*)$/.exec(l)).filter((x): x is RegExpExecArray => !!x).map((x) => ({ done: x[1] !== ' ', text: x[2] }))
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const num = (v: unknown) => (typeof v === 'number' ? v : undefined)
const myNotes = (body: string) => { const n = body.split('\n## My notes\n')[1]; return n == null ? undefined : n.replace(/\s+$/, '') || undefined }

async function* mdFiles(dir: FileSystemDirectoryHandle, path = ''): AsyncGenerator<{ path: string; text: string }> {
  for await (const [name, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (h.kind === 'directory') { if (name !== 'attachments' && name !== '_app' && !name.startsWith('.')) yield* mdFiles(h as FileSystemDirectoryHandle, `${path}${name}/`) }
    else if (name.endsWith('.md')) yield { path: path + name, text: await (await (h as FileSystemFileHandle).getFile()).text() }
  }
}

/**
 * Bring edits made in Obsidian back: status, ticked steps and parts, tool fields, your notes.
 * Only notes with an id the app knows are read; new notes are left alone. Returns a plain summary.
 */
export async function rescanVault(): Promise<string> {
  const h = (await db.settings.get('vaultHandle'))?.value as DirHandle | undefined
  if (!h || (await h.queryPermission?.({ mode: 'readwrite' })) !== 'granted') return 'Choose the folder or allow saving again first.'
  let changed = 0, read = 0
  for await (const f of mdFiles(h)) {
    const { props, body } = parseNote(f.text)
    const id = str(props.id); const type = str(props.type)
    if (!id || !type) continue
    read++
    const notes = myNotes(body)
    if (type === 'job') {
      const j = await db.jobs.get(id); if (!j) continue
      const steps = checks(section(body, 'Steps'))
      const parts = checks(section(body, 'Parts and fluids'))
      const next = {
        status: (str(props.status) as typeof j.status) ?? j.status, notes,
        steps: j.steps.map((s) => ({ ...s, done: steps.find((x) => x.text === s.text)?.done ?? s.done })),
        parts: j.parts.map((p) => { const x = parts.find((q) => q.text.startsWith(p.name)); return x ? { ...p, bought: x.done } : p }),
      }
      if (JSON.stringify([next.status, next.notes ?? '', next.steps, next.parts]) !== JSON.stringify([j.status, j.notes ?? '', j.steps, j.parts])) { await db.jobs.update(id, { ...next, updatedAt: new Date().toISOString() }); changed++ }
    } else if (type === 'tool') {
      const t = await db.tools.get(id); if (!t) continue
      const next = { state: (str(props.state) as typeof t.state) ?? t.state, wishStatus: str(props.wishStatus) as typeof t.wishStatus, ownedDetail: str(props.ownedDetail), price: num(props.price), paid: num(props.paid), notes }
      if (JSON.stringify(next) !== JSON.stringify({ state: t.state, wishStatus: t.wishStatus, ownedDetail: t.ownedDetail, price: t.price, paid: t.paid, notes: t.notes })) { await db.tools.update(id, { ...next, updatedAt: new Date().toISOString() }); changed++ }
    } else if (type === 'project') {
      const p = await db.projects.get(id); if (!p) continue
      const status = (str(props.status) as typeof p.status) ?? p.status
      if (status !== p.status || (notes ?? '') !== (p.notes ?? '')) { await db.projects.update(id, { status, notes, updatedAt: new Date().toISOString() }); changed++ }
    } else if (type === 'vehicle') {
      const v = await db.vehicles.get(id); if (!v) continue
      const next = { reg: str(props.reg), make: str(props.make), model: str(props.model), year: num(props.year), notes }
      if (JSON.stringify(next) !== JSON.stringify({ reg: v.reg, make: v.make, model: v.model, year: v.year, notes: v.notes })) { await db.vehicles.update(id, { ...next, updatedAt: new Date().toISOString() }); changed++ }
    }
  }
  return changed ? `Read ${read} notes. ${changed} ${changed === 1 ? 'item was' : 'items were'} updated from your edits.` : `Read ${read} notes. Nothing had changed.`
}
