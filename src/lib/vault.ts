import { strToU8, zipSync, type Zippable } from 'fflate'
import { flattenedCached } from './flattenMarks'
import { db, jobStatuses, today, type Flag, type Job, type JobStatus, type Photo, type Project, type Tool, type Vehicle, dayOf } from '../db'
import { quickLookKeys } from '../db'
import { toCsv } from './export'
import type { Reminder } from './reminders'
import { sheetVaultFiles } from './specSheetVault'
import { lang, locale, moneyOf, tr, trv, type Currency } from '../i18n'
import { vehicleCurrency } from './currency'
import { engineLines } from './engines'
import { withEngineNumber } from './engineSwaps'
import { photoIdsOf } from './photoIds'
import { amountPlain, kindOf, tracked, typeOf } from './stuff'
import { fitOn, fitsShown, numbersOf } from './fits'
import { needText, partsOf } from './parts'

/**
 * Mark (P1.14a–b): the Obsidian-style vault (07-markdown-vault.md).
 * One note per vehicle, project, job and tool, linked with [[wikilinks]], fields as YAML properties,
 * a stable `id` in every note. Photos go to attachments/. Mileage and reminders go to _app/*.csv.
 * Phase 1 is one way (app → vault). Reading edits back ("Rescan vault") comes next.
 */

/** Kept on this device only: never in the notes or in a backup. */
export const DEVICE_ONLY = ['vaultHandle', 'vaultWrittenAt', 'vaultOwn']
export type VaultFiles = Map<string, string | Blob>

/** The notes are in the app's language. Front matter keys and values stay English, so they can be read back. */
const L = (en: string, ro: string) => (lang === 'ro' ? ro : en)
/** Headings that are read back, in every language and wording they were ever written in. */
const HEADS = { steps: ['Steps', 'Pași'], items: ['Items', 'Articole', 'Parts and fluids'], parts: ['Parts', 'Piese'], numbers: ['Part numbers', 'Coduri de piesă'], fits: ['Fits', 'Se potrivește la'], notes: ['My notes', 'Notițele mele'] }
const notesHead = () => L(HEADS.notes[0], HEADS.notes[1])
const NOTES_AT = new RegExp(`\\n## (?:${HEADS.notes.join('|')})\\n`)
/** Which step and item each checkbox line of a project note is, in the order they are written. */
type Ids = Map<string, { steps: string[]; parts: string[] }>
/** What the app itself last wrote for each note, so an edit made in the folder can be told from a change made in the app. */
type Base = Record<string, { path: string; text: string; steps?: string[]; parts?: string[]; /** You gave the file this name. */ named?: boolean }>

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
function namer(taken: Iterable<string>) {
  const used = new Set([...taken].map((x) => x.toLowerCase()))
  return (wanted: string) => {
    const base = clean(wanted)
    let n = base, i = 2
    while (used.has(n.toLowerCase())) n = `${base} (${i++})`
    used.add(n.toLowerCase())
    return n
  }
}

export async function buildVault(ids: Ids = new Map(), named: Map<string, string> = new Map()): Promise<VaultFiles> {
  const flags = await db.flags.toArray()
  const [vehicles, projects, jobs, tools, categories, photos, mileage, reminders] = await Promise.all([
    db.vehicles.toArray(), db.projects.toArray(), db.jobs.toArray(), db.tools.toArray(),
    db.categories.toArray(), db.photos.toArray(), db.mileage.toArray(), db.reminders.toArray(),
  ])
  const byCreated = <T extends { createdAt: string; id: string }>(a: T[]) => [...a].sort((p, q) => p.createdAt.localeCompare(q.createdAt) || p.id.localeCompare(q.id))
  // A note renamed in the folder keeps that name, and links to it use it.
  const given = new Map([...named].map(([key, path]) => [key, path.split('/').at(-1)!.replace(/\.md$/, '')]))
  const name = namer(given.values())
  const names = <T extends { createdAt: string; id: string }>(type: string, a: T[], title: (x: T) => string) => new Map(byCreated(a).map((x) => [x.id, given.get(`${type}:${x.id}`) ?? name(title(x))]))
  const vName = names('vehicle', vehicles, (v) => v.nickname)
  const pName = names('project', projects, (p) => p.title)
  const jName = names('job', jobs, (j) => `${dayOf((j.doneAt ?? j.createdAt))} ${j.title}`)
  const tName = names('tool', tools, (t) => t.name)
  const at = (type: string, dir: string, id: string, n: Map<string, string>) => named.get(`${type}:${id}`) ?? `${dir}/${n.get(id)}.md`
  const cat = (id: string) => categories.find((c) => c.id === id)?.name
  const files: VaultFiles = new Map()

  // Photos → attachments/, marks next to them so nothing is lost.
  const photoFile = new Map<string, string>()
  for (const p of [...photos].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const owner = p.jobId ? jName.get(p.jobId) : vehicles.find((v) => v.photoId === p.id)?.nickname
    const base = name(`${owner ?? 'Photo'} ${dayOf(p.createdAt)}`)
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

  for (const v of vehicles) files.set(at('vehicle', 'Vehicles', v.id, vName), vehicleNote(v, vName.get(v.id)!, projects, jobs, pName, jName, photoFile, reminders.filter((r) => r.vehicleId === v.id), flags.filter((f) => f.vehicleId === v.id), partsTable(v, tools, jobs, vehicles, tName)))
  for (const p of projects) files.set(at('project', 'Projects', p.id, pName), projectNote(p, pName.get(p.id)!, jobs, vName, jName, tName))
  for (const j of jobs) files.set(at('job', 'Jobs', j.id, jName), jobNote(j, vName, pName, tName, photos.filter((p) => p.jobId === j.id), photoFile, vehicles.find((v) => v.id === j.vehicleId), new Set(tools.filter(tracked).map((t) => t.id))))
  for (const j of jobs) ids.set(at('job', 'Jobs', j.id, jName), { steps: orderedSteps(j).map((x) => x.id), parts: j.parts.map((x) => x.id) })
  for (const t of tools) files.set(at('tool', 'Tools', t.id, tName), toolNote(t, tName.get(t.id)!, cat(t.categoryId), vehicleCurrency(vehicles.find((v) => v.id === t.vehicleId)), vehicles, vName))

  // Mao: manuals to attachments/, and each vehicle's torque and fluids sheet as its own note.
  for (const [k, v] of await sheetVaultFiles(vName)) files.set(k, v)

  files.set('_app/mileage.csv', toCsv(mileage.map((m) => ({ ...m, vehicle: vName.get(m.vehicleId) }))))
  files.set('_app/costs.csv', toCsv((await db.spends.toArray()).map((x) => ({ ...x, vehicle: x.vehicleId ? vName.get(x.vehicleId) : undefined, project: x.projectId ? pName.get(x.projectId) : undefined }))))
  files.set('_app/reminders.csv', toCsv(reminders.map((r) => ({ ...r, history: r.history ? JSON.stringify(r.history) : undefined, only: r.only ? JSON.stringify(r.only) : undefined, vehicle: r.vehicleId ? vName.get(r.vehicleId) : undefined }))))
  // Settings worth keeping (budget, Fran's reminder templates). The folder handle and internal flags stay out.
  const keep = (await db.settings.toArray()).filter((x) => ![...DEVICE_ONLY, 'filledFromNotes'].includes(x.key))
  files.set('_app/settings.json', JSON.stringify(Object.fromEntries(keep.map((x) => [x.key, x.value])), null, 1))
  files.set('README.md', L(
    '# Garage notes\n\nWritten by the Garage app. Open this folder in Obsidian.\n\n- Every note has an `id`: the app matches by it, so renaming a note is fine.\n- What you can change here: ticks under Steps and Items, your own writing under **My notes**, and some properties. Then tap "Read my edits from the folder" in Settings.\n- ❓ marks a figure that is not confirmed. If a sticker on the vehicle disagrees, the sticker wins.\n',
    '# Notițe Garage\n\nScrise de aplicația Garage. Deschide dosarul în Obsidian.\n\n- Fiecare notiță are un `id`: aplicația o recunoaște după el, deci o poți redenumi.\n- Ce poți schimba aici: bifele de la Pași și Articole, textul tău de la **Notițele mele** și unele proprietăți. Apoi apasă în Setări butonul de citire a modificărilor din dosar.\n- ❓ marchează o valoare neconfirmată. Dacă eticheta de pe vehicul spune altceva, eticheta are dreptate.\n'))
  return files
}

function vehicleNote(v: Vehicle, n: string, projects: Project[], jobs: Job[], pName: Map<string, string>, jName: Map<string, string>, photoFile: Map<string, string>, reminders: Reminder[], flags: Flag[], parts: string) {
  const specs = quickLookKeys.map(([k, label]) => {
    const f = v.specs?.[k]
    return f?.value ? `- **${label}:** ${f.value}${f.confirmed ? '' : ' ❓'}${f.source ? ` (${/^https?:/.test(f.source) ? `[${L('source', 'sursă')}](${f.source})` : f.source.replace(/\n/g, ' ')})` : ''}${f.url ? ` ([web](${f.url}))` : ''}` : null
  }).filter(Boolean)
  const every = (r: Reminder) => {
    const u = v.unit === 'km' ? 'km' : L('miles', 'mile')
    const m = r.everyMonths ? L(`${r.everyMonths} months`, `${r.everyMonths} luni`) : ''
    return [r.every ? `${r.every.toLocaleString(locale())} ${u}` : '', m].filter(Boolean).join(L(' or ', ' sau '))
  }
  const reminder = (r: Reminder) => `- ${r.title}${r.off ? L(' (turned off)', ' (oprit)') : r.dueDate ? `: ${L('due', 'scadent')} ${r.dueDate}` : every(r) ? `: ${L('every', 'la fiecare')} ${every(r)}` : L(': no date yet', ': fără dată')}`
  const myProjects = projects.filter((p) => p.vehicleId === v.id)
  const looseJobs = jobs.filter((j) => j.vehicleId === v.id && !j.projectId)
  return [
    frontMatter({ id: v.id, type: 'vehicle', kind: v.kind, reg: v.reg, make: v.make, model: v.model, year: v.year, fuel: v.fuel,
      engineCode: v.engineCode, engineNumber: v.engineNumber, frameNumber: v.frameNumber, firstRegistered: v.firstRegistered, owner: v.owner, unit: v.unit, mileage: v.mileage, mileageAt: v.mileageAt,
      archived: v.archived || undefined, tags: ['vehicle'] }),
    `# ${n}`,
    v.photoId && photoFile.get(v.photoId) ? `![[${photoFile.get(v.photoId)}]]` : '',
    flags.length ? `## ${L('Issues', 'Probleme')}\n${flags.map((f) => `- [${f.sortedAt ? 'x' : ' '}] ${f.text}${photoIdsOf(f).filter((x) => photoFile.has(x)).map((x) => ` ![[${photoFile.get(x)}]]`).join('')}`).join('\n')}` : '',
    v.engines?.length ? `## ${L('Engines', 'Motoare')}\n${engineLines(v).map((e) => `- ${[e.out ? L(`out ${e.out}`, `scos ${e.out}`) : L('now', 'acum'), e.number, e.miles != null && `${e.miles.toLocaleString(locale())} ${v.unit === 'km' ? 'km' : L('miles', 'mile')}`].filter(Boolean).join(', ')}`).join('\n')}` : '',
    specs.length ? `## ${L('Specifications', 'Specificații')}\n${specs.join('\n')}` : '',
    parts && `## ${L(HEADS.parts[0], HEADS.parts[1])}\n${parts}`,
    myProjects.length ? `## ${L('Project groups', 'Grupuri de proiecte')}\n${myProjects.map((p) => `- [[${pName.get(p.id)}]] (${trv(p.status)})`).join('\n')}` : '',
    reminders.length ? `## ${L('Reminders', 'Mementouri')}\n${reminders.map(reminder).join('\n')}` : '',
    looseJobs.length ? `## ${L('Projects', 'Proiecte')}\n${looseJobs.map((j) => `- [[${jName.get(j.id)}]] (${trv(j.status)})`).join('\n')}` : '',
    `## ${notesHead()}\n${v.notes ?? ''}`,
  ].filter(Boolean).join('\n\n') + '\n'
}

function projectNote(p: Project, n: string, jobs: Job[], vName: Map<string, string>, jName: Map<string, string>, tName: Map<string, string>) {
  const mine = jobs.filter((j) => j.projectId === p.id)
  return [
    frontMatter({ id: p.id, type: 'project', vehicle: link(p.vehicleId ? vName.get(p.vehicleId) : undefined), status: p.status,
      tools: p.toolIds.map((id) => tName.get(id)).filter(Boolean).map((x) => `[[${x}]]`), tags: ['project'] }),
    `# ${n}`,
    mine.length ? `## ${L('Projects', 'Proiecte')}\n${mine.map((j) => `- [[${jName.get(j.id)}]] (${trv(j.status)})`).join('\n')}` : '',
    `## ${notesHead()}\n${p.notes ?? ''}`,
  ].filter(Boolean).join('\n\n') + '\n'
}

/** Steps in the order they are written: those without a section first, then section by section. */
function orderedSteps(j: Job) {
  const stages = j.stages ?? []
  const known = new Set(stages.map((s) => s.id))
  return [...j.steps.filter((s) => !s.stageId || !known.has(s.stageId)), ...stages.flatMap((st) => j.steps.filter((s) => s.stageId === st.id))]
}
type Entry = NonNullable<Job['log']>[number]
const linkLine = (e: Entry) => `[${(e.text || e.url!).replace(/[[\]]/g, ' ')}](${e.url})`

/**
 * Mark 19 Dec (sketch log): stages as ### headings, steps as checkboxes, and each step's notes, photos and links
 * indented under it, in order, so the note reads as a log in any Markdown app.
 */
function stepsLog(j: Job, photoFile: Map<string, string>) {
  const log = j.log ?? []
  const under = (stepId: string) => log.filter((e) => e.stepId === stepId)
    .map((e) => (e.url ? `  ${linkLine(e)}` : e.photoId && photoFile.get(e.photoId) ? `  ![[${photoFile.get(e.photoId)}]]` : e.text ? `  ${e.text.replace(/\n/g, ' ')}` : '')).filter(Boolean)
  const line = (s: Job['steps'][number]) => [`- [${s.done ? 'x' : ' '}] ${s.text}`, ...(s.notes ? s.notes.split('\n').map((x) => `  ${x}`) : []), ...under(s.id)].join('\n')
  const stages = j.stages ?? []
  const known = new Set(stages.map((s) => s.id))
  const loose = j.steps.filter((s) => !s.stageId || !known.has(s.stageId))
  return [
    ...(loose.length ? [loose.map(line).join('\n')] : []),
    ...stages.map((st) => `### ${st.name}\n${j.steps.filter((s) => s.stageId === st.id).map(line).join('\n')}`),
  ].join('\n\n')
}

function jobNote(j: Job, vName: Map<string, string>, pName: Map<string, string>, tName: Map<string, string>, photos: Photo[], photoFile: Map<string, string>, v?: Vehicle, stock = new Set<string>()) {
  const cur = vehicleCurrency(v)
  const part = (p: Job['parts'][number]) => {
    const n = p.qty ?? 1
    // For stock you count, the price is for the whole lot.
    const counted = !!p.itemId && stock.has(p.itemId)
    // A bought line's price is what was paid for all of it; before that, price is for one.
    const price = p.price == null ? '' : ` · ${n > 1 && !p.bought && !counted ? `${n} × ` : ''}${moneyOf(p.price, cur)}`
    return `- [${p.bought ? 'x' : ' '}] ${p.name}${n !== 1 ? ` · ${L('quantity', 'cantitate')} ${n}` : ''}${price}${p.url ? ` · [link](${p.url})` : ''}`
  }
  const steps = new Set(j.steps.map((s) => s.id))
  const attached = (j.log ?? []).filter((e) => !e.stepId || !steps.has(e.stepId)).map((e) => (e.url ? `- ${linkLine(e)}` : !e.photoId && e.text ? `- ${e.text.replace(/\n/g, ' ')}` : '')).filter(Boolean)
  const waits = j.status === 'Paused' || j.status === 'Waiting for tools or parts'
  return [
    frontMatter({ id: j.id, type: 'job', vehicle: link(j.vehicleId ? vName.get(j.vehicleId) : undefined),
      project: link(j.projectId ? pName.get(j.projectId) : undefined), status: j.status, date: dayOf((j.doneAt ?? j.createdAt)),
      doneBy: j.doneBy, shopCost: j.shopCost, pausedReason: j.pausedReason, askAgain: j.askAt, tools: j.toolIds.map((id) => tName.get(id)).filter(Boolean).map((x) => `[[${x}]]`), tags: ['job'] }),
    `# ${j.title}`,
    waits && (j.pausedReason || j.askAt) ? `**${L('Paused', 'În pauză')}:** ${[j.pausedReason, j.askAt && `${L('ask again', 'întreabă din nou')} ${j.askAt}`].filter(Boolean).join(', ')}` : '',
    j.steps.length ? `## ${L(HEADS.steps[0], HEADS.steps[1])}\n${stepsLog(j, photoFile)}` : '',
    j.parts.length ? `## ${L(HEADS.items[0], HEADS.items[1])}\n${j.parts.map(part).join('\n')}` : '',
    attached.length ? `## ${L('Attachments', 'Atașamente')}\n${attached.join('\n')}` : '',
    photos.length ? `## ${L('Photos', 'Poze')}\n${photos.map((p) => `![[${photoFile.get(p.id)}]]${p.caption ? `\n${p.caption}` : ''}`).join('\n\n')}` : '',
    `## ${notesHead()}\n${j.notes ?? ''}`,
  ].filter(Boolean).join('\n\n') + '\n'
}

/** The parts list as a table. Only written, never read back. */
function partsTable(v: Vehicle, tools: Tool[], jobs: Job[], vehicles: Vehicle[], tName: Map<string, string>) {
  const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const rows = partsOf(v, { tools, jobs, vehicles }).flatMap((g) => g.rows.map((r) => `| ${[g.key && g.title, `[[${tName.get(r.item.id)}]]`, needText(r.item, r.fit, v), numbersOf(r.item).map((x) => x.number).join(', '), r.text].map((x) => cell(x || '')).join(' | ')} |`))
  return rows.length ? [`| ${[tr('For what'), tr('Name'), tr('Quantity'), tr('Part numbers'), L('Status', 'Stare')].join(' | ')} |`, '| --- | --- | --- | --- | --- |', ...rows].join('\n') : ''
}

function toolNote(t: Tool, n: string, category: string | undefined, cur: Currency, vehicles: Vehicle[], vName: Map<string, string>) {
  const numbers = numbersOf(t).map((x) => `- ${[x.number, x.make].filter(Boolean).join(', ')}`)
  const fits = fitsShown(t).flatMap((f) => { const v = vehicles.find((x) => x.id === f.vehicleId); return v ? [`- ${[`[[${vName.get(v.id)}]]`, fitOn(t, v.id) && needText(t, f, v), f.use].filter(Boolean).join(', ')}`] : [] })
  const type = typeOf(t)
  const quantity = kindOf(t) !== 'tool' && t.amount != null ? amountPlain(t.amount, t.unit) : kindOf(t) !== 'tool' ? t.ownedDetail : undefined
  const price = t.paid ?? t.price
  const facts = [
    [L('Status', 'Stare'), t.state === 'owned' ? L('Owned', 'Deținut') : t.state === 'listed' ? tr('Not owned') : L('Wishlist', 'Wishlist')],
    [L('Type', 'Tip'), type === 'tool' ? L('Tool', 'Sculă') : type === 'part' ? L('Part', 'Piesă') : L('Material', 'Material')],
    [L('Location', 'Loc'), t.where], [L('Quantity', 'Cantitate'), quantity], [L('Brand or model', 'Marcă sau model'), kindOf(t) === 'tool' ? t.ownedDetail : undefined],
    [L('Low stock', 'Stoc redus'), t.low ? L('yes', 'da') : undefined],
    [L('Buy again', 'Cumpără din nou'), t.again == null ? undefined : t.again ? L('yes', 'da') : L('no', 'nu')],
    [L('Lent to', 'Împrumutat la'), t.lentTo ? `${t.lentTo.name}, ${t.lentTo.since}` : undefined],
    [L('Expiry date', 'Data expirării'), t.useBy], [t.paid != null ? L('Price paid', 'Preț plătit') : L('Price', 'Preț'), price != null ? moneyOf(price, cur) : undefined],
  ].filter(([, v]) => v).map(([k, v]) => `- **${k}:** ${v}`)
  return [
    frontMatter({ id: t.id, type: 'tool', state: t.state, category, wishStatus: t.wishStatus, ownedDetail: t.ownedDetail,
      itemType: type, location: t.where, quantity, lentTo: t.lentTo?.name, lentSince: t.lentTo?.since, expires: t.useBy,
      price: t.price, paid: t.paid, boughtAt: t.boughtAt, deal: t.deal?.url ?? t.deal?.name, dealPrice: t.deal?.price,
      upgrade: t.upgrade?.name, upgradeUrl: t.upgrade?.url, aliases: n !== t.name ? [t.name] : undefined, tags: ['tool'] }),
    `# ${t.name}`,
    facts.join('\n'),
    numbers.length ? `## ${L(HEADS.numbers[0], HEADS.numbers[1])}\n${numbers.join('\n')}` : '',
    fits.length ? `## ${L(HEADS.fits[0], HEADS.fits[1])}\n${fits.join('\n')}` : '',
    `## ${notesHead()}\n${t.notes ?? ''}`,
  ].filter(Boolean).join('\n\n') + '\n'
}

/** The record kept beside the notes of what the app wrote. */
function baseOf(files: VaultFiles, ids: Ids): Base {
  const base: Base = {}
  for (const [path, text] of files) if (typeof text === 'string' && path.endsWith('.md')) base[keyOf(path, text)] = { path, text, ...ids.get(path) }
  return base
}
/** By kind and id: a project and an item can share an id. */
const noteKey = (text: string) => { const { id, type } = parseNote(text).props; return str(id) ? `${String(type)}:${String(id)}` : undefined }
const keyOf = (path: string, text: string) => noteKey(text) ?? path

/** Export the whole vault as a zip (works everywhere, including the preview and Android Chrome). */
export async function vaultZip(): Promise<Blob> {
  const ids: Ids = new Map()
  const files = await buildVault(ids)
  files.set('_app/base.json', JSON.stringify(baseOf(files, ids)))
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

export interface PickedFolder { name: string; /** Notes in it that this app doesn't have: from another phone or PC, or from before everything was deleted. */ strangers: number; /** Start saving there. Returns the folder's name. */ use: () => Promise<string> }

/** Only looks: nothing is written until `use`. */
export async function pickVaultFolder(): Promise<PickedFolder> {
  const picked = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker({ id: 'garage-vault', mode: 'readwrite' })
  const mine = await idsHere()
  let strangers = 0
  for (const kind of ['Vehicles', 'Projects', 'Jobs', 'Tools']) {
    let dir: FileSystemDirectoryHandle
    try { dir = await picked.getDirectoryHandle(kind) } catch { continue }
    for await (const f of mdFiles(dir)) if (!mine.has(noteKey(f.text) ?? '')) strangers++
  }
  return { name: picked.name, strangers, use: async () => {
    await db.settings.bulkPut([{ key: 'vaultHandle', value: picked }, { key: 'vaultOwn', value: {} }])
    last.clear()
    await writeVault()
    return picked.name
  } }
}
/** Every note this app has, as in keyOf. */
async function idsHere() {
  const [v, p, j, t] = await Promise.all([db.vehicles, db.projects, db.jobs, db.tools].map((x) => x.toCollection().primaryKeys()))
  return new Set([...v.map((x) => `vehicle:${x}`), ...p.map((x) => `project:${x}`), ...j.map((x) => `job:${x}`), ...t.map((x) => `tool:${x}`)])
}
export async function forgetVaultFolder() { await db.settings.bulkDelete(['vaultHandle', 'vaultOwn']); last.clear() }
export async function vaultFolder(): Promise<{ name: string; ok: boolean } | undefined> {
  const h = await folder()
  if (!h) return undefined
  return { name: h.name, ok: (await h.queryPermission?.({ mode: 'readwrite' })) === 'granted' }
}
/** An older backup could restore an empty shell where the folder was; that is no folder. */
async function folder() {
  const h = (await db.settings.get('vaultHandle'))?.value as DirHandle | undefined
  return h?.name ? h : undefined
}
/** Needs a tap (browser rule), so Settings shows a "Reconnect" button when this is false. */
export async function reconnectVaultFolder() {
  const h = await folder()
  const ok = (await h?.requestPermission?.({ mode: 'readwrite' })) === 'granted'
  if (ok) await writeVault()
  return ok
}

const last = new Map<string, Blob>() // pictures and PDFs written this visit, so only changes are written

async function fileIn(root: FileSystemDirectoryHandle, path: string, create: boolean) {
  const parts = path.split('/'); const fname = parts.pop()!
  let dir = root
  for (const p of parts) dir = await dir.getDirectoryHandle(p, { create })
  return { dir, fname }
}

const readText = async (root: FileSystemDirectoryHandle, path: string): Promise<string | undefined> => {
  try { const { dir, fname } = await fileIn(root, path, false); return (await (await (await dir.getFileHandle(fname)).getFile()).text()).replace(/\r\n/g, '\n') } catch { return undefined }
}
async function writeFile(root: FileSystemDirectoryHandle, path: string, body: string | Blob) {
  const { dir, fname } = await fileIn(root, path, true)
  const w = await (await dir.getFileHandle(fname, { create: true })).createWritable()
  await w.write(body); await w.close()
}

const readBlob = async (root: FileSystemDirectoryHandle, path: string): Promise<File | undefined> => {
  try { const { dir, fname } = await fileIn(root, path, false); return await (await dir.getFileHandle(fname)).getFile() } catch { return undefined }
}
/** A file the app didn't write is never written over: it is copied next to it first, as "Polo (kept).md". */
async function keepAside(root: FileSystemDirectoryHandle, path: string, key?: string) {
  const file = await readBlob(root, path)
  if (!file) return
  const dot = path.indexOf('.', path.lastIndexOf('/')), at = (n: number) => `${path.slice(0, dot)} (${L('kept', 'păstrat')}${n > 1 ? ` ${n}` : ''})${path.slice(dot)}`
  let n = 1
  // Two phones with a vehicle of the same name take turns: the copy of that same note is renewed, unless it has words that would be lost.
  const words = key ? myNotes(parseNote((await file.text()).replace(/\r\n/g, '\n')).body) : ''
  const older = async (text?: string) => { if (!key || text == null || noteKey(text) !== key) return false; const mine = myNotes(parseNote(text).body); return !mine || words.includes(mine) }
  while (await readBlob(root, at(n)) && !(await older(await readText(root, at(n))))) n++
  await writeFile(root, at(n), new Blob([await file.arrayBuffer()]))
}

/** Notes you renamed or moved in the folder, and where they are now. Known by their id, as long as there is only one of each. */
async function renamedNotes(h: FileSystemDirectoryHandle, base: Base, mine: Set<string>) {
  const named = new Map<string, string>(), lost = new Set<string>()
  for (const [key, b] of Object.entries(base)) {
    if (!mine.has(key)) continue
    if (await readBlob(h, b.path) == null) lost.add(key)
    else if (b.named) named.set(key, b.path)
  }
  if (!lost.size) return named
  const found = new Map<string, string[]>()
  for await (const f of mdFiles(h)) {
    const key = noteKey(f.text.replace(/\r\n/g, '\n'))
    if (key && lost.has(key) && !/ \((kept|păstrat)( \d+)?\)\.md$/.test(f.path)) found.set(key, [...(found.get(key) ?? []), f.path])
  }
  for (const [key, paths] of found) if (paths.length === 1) named.set(key, paths[0])
  return named
}

/**
 * Write changed notes and remove notes that no longer exist in the app. What may be removed is kept in the app itself
 * (`vaultOwn`), never read from the folder: that one may have been filled by another phone or PC.
 */
let queue: Promise<unknown> = Promise.resolve()
export function writeVault(): Promise<boolean> {
  const run = queue.then(writeNow)
  queue = run.catch((e) => { console.error('Saving to the folder failed', e) })
  return run
}
async function writeNow() {
  const h = await folder()
  if (!h || (await h.queryPermission?.({ mode: 'readwrite' })) !== 'granted') return false
  const ids: Ids = new Map()
  const base: Base = await readJson(h, '_app/base.json') ?? {}
  const mine = await idsHere(), named = await renamedNotes(h, base, mine)
  const files = await buildVault(ids, named)
  const next = baseOf(files, ids)
  for (const key of named.keys()) if (next[key]) next[key].named = true
  // Every file this app wrote here, and which note it was. Unknown after an update of the app: then nothing is removed this once.
  const own = (await db.settings.get('vaultOwn'))?.value as Record<string, string> | undefined
  const carried = new Set<string>(), skipped = new Set<string>()
  const wrote = new Map(Object.values(base).map((b) => [b.path, b.text]))
  // Read first: a note can move to a name that another one had until now.
  const was = new Map<string, string>()
  for (const path of new Set([...[...files.keys()].filter((x) => x.endsWith('.md')), ...Object.values(next).flatMap((b) => base[keyOf(b.path, b.text)]?.path ?? [])])) {
    const text = await readText(h, path)
    if (text != null) was.set(path, text)
  }
  for (const [path, body] of files) {
    if (body instanceof Blob) {
      if (last.get(path)?.size === body.size) continue
      const there = own && !(path in own) ? await readBlob(h, path) : undefined
      if (there && there.size !== body.size) await keepAside(h, path)
      await writeFile(h, path, body); last.set(path, body)
      continue
    }
    if (!path.endsWith('.md')) {
      const there = own && !(path in own) ? await readText(h, path) : undefined
      if (there != null && there !== body.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')) await keepAside(h, path)
      await writeFile(h, path, body)
      continue
    }
    const key = keyOf(path, body), old = base[key], there = was.get(path), theirs = there == null ? undefined : noteKey(there)
    const same = there != null && (theirs ? theirs === key : key === path && (own ? path in own : !!old))
    if (there != null && !same) {
      if (path === 'README.md' && !/^# (Garage notes|Notițe Garage)\n/.test(there)) { skipped.add(path); continue }
      // Somebody else's note under this name, or one of ours that is gone from the app but has your own changes in it.
      const gone = !!theirs && own?.[path] === theirs && !mine.has(theirs)
      if (path !== 'README.md' && !(theirs && mine.has(theirs)) && !(gone && there.trimEnd() === wrote.get(path)?.trimEnd())) await keepAside(h, path, theirs)
    }
    // Nothing new from the app: whatever is in the folder, edited or not, stays.
    if (same && old?.text === body && old.path === path) continue
    const mineThere = same ? there : old && old.path !== path && noteKey(was.get(old.path) ?? '') === key ? was.get(old.path) : undefined
    if (old && old.path !== path && mineThere != null && !same) carried.add(old.path)
    // Only notes with your own writing in them are merged; the rest are the app's to rewrite.
    await writeFile(h, path, mineThere != null && NOTES_AT.test(body) ? keepEdits(old?.text, mineThere, body) : body)
  }
  const written = Object.fromEntries([...files].filter(([path]) => !skipped.has(path)).map(([path, body]) => [path, typeof body === 'string' && path.endsWith('.md') ? keyOf(path, body) : '']))
  for (const path of Object.keys(own ?? {})) {
    if (files.has(path)) continue
    // An app with nothing in it never empties a folder.
    if (!mine.size) { written[path] = own![path]; continue }
    if (path.endsWith('.md') && !carried.has(path)) {
      // One with your own changes in it stays.
      const there = await readText(h, path)
      if (there != null && there.trimEnd() !== wrote.get(path)?.trimEnd()) continue
    }
    try { const { dir, fname } = await fileIn(h, path, false); await dir.removeEntry(fname) } catch { /* already gone */ }
  }
  // What another app wrote stays known, so its edits can still be read back there.
  const others = Object.fromEntries(Object.entries(base).filter(([k]) => /^(vehicle|project|job|tool):/.test(k) && !mine.has(k) && !Object.values(own ?? {}).includes(k)))
  await writeFile(h, '_app/base.json', JSON.stringify({ ...others, ...next }))
  // Older versions of the app removed what this list named and they didn't have.
  try { const { dir, fname } = await fileIn(h, '_app/written.json', false); await dir.removeEntry(fname) } catch { /* none */ }
  await db.settings.bulkPut([{ key: 'vaultOwn', value: written }, { key: 'vaultWrittenAt', value: new Date().toISOString() }])
  return true
}

async function readJson<T>(root: FileSystemDirectoryHandle, path: string): Promise<T | undefined> {
  try { const { dir, fname } = await fileIn(root, path, false); return JSON.parse(await (await (await dir.getFileHandle(fname)).getFile()).text()) as T } catch { return undefined }
}

/** Two versions of a text since `base`: the one that changed wins, and if both did, both are kept. */
export function bothTexts(base: string | undefined, app: string, mine: string): string {
  if (app === mine || mine === base) return app
  if (app === base) return mine
  if (!app || mine.includes(app)) return mine
  if (!mine || app.includes(mine)) return app
  return base && mine.includes(base) ? mine.replace(base, () => app) : `${app}\n\n${mine}`
}
const myNotes = (body: string) => (body.split(NOTES_AT)[1] ?? '').replace(/\s+$/, '')

/** The checkbox lines of a section. `key` tells repeated lines apart: the second "Sand" is not the first. */
function checks(body: string, titles: string[]) {
  const seen = new Map<string, number>()
  return (section(body, titles) ?? '').split('\n').flatMap((l, line) => {
    const m = /^- \[( |x|X)\] (.*)$/.exec(l)
    if (!m) return []
    const n = seen.get(m[2]) ?? 0
    seen.set(m[2], n + 1)
    return [{ key: `${n}\n${m[2]}`, done: m[1] !== ' ', text: m[2], line }]
  })
}

/** The app's new note, with what was changed in the folder and not yet read back carried into it. */
function keepEdits(base: string | undefined, mine: string, fresh: string): string {
  const [head] = fresh.split(NOTES_AT)
  const notes = bothTexts(base == null ? undefined : myNotes(base), myNotes(fresh), myNotes(mine))
  let out = head
  if (base != null) {
    for (const titles of [HEADS.steps, HEADS.items]) {
      const was = new Map(checks(base, titles).map((c) => [c.key, c.done]))
      const theirs = new Map(checks(mine, titles).map((c) => [c.key, c.done]))
      for (const c of checks(out, titles)) {
        const done = theirs.get(c.key)
        if (done == null || done === was.get(c.key) || c.done !== was.get(c.key)) continue
        const all = out.split('\n'), start = out.slice(0, out.indexOf(section(out, titles)!)).split('\n').length - 1
        all[start + c.line] = `- [${done ? 'x' : ' '}] ${c.text}`
        out = all.join('\n')
      }
    }
    const b = parseNote(base).props, m = parseNote(mine).props, f = parseNote(fresh).props
    for (const k of Object.keys(m)) {
      if (JSON.stringify(m[k]) === JSON.stringify(b[k]) || JSON.stringify(f[k]) !== JSON.stringify(b[k])) continue
      const line = `${k}: ${y(m[k])}`.trimEnd()
      out = new RegExp(`^${k}:.*$`, 'm').test(out) ? out.replace(new RegExp(`^${k}:.*$`, 'm'), () => line) : out.replace('\n---', () => `\n${line}\n---`)
    }
  }
  return `${out}\n## ${notesHead()}\n${notes}${notes ? '\n' : ''}`
}

let timer: number | undefined
/** Start mirroring: any change to the data rewrites the vault two seconds later. */
export function startVaultMirror() {
  const tables = ['vehicles', 'projects', 'jobs', 'tools', 'categories', 'photos', 'mileage', 'reminders', 'specRows', 'manuals', 'spends', 'flags']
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
function section(body: string, titles: string[]) {
  for (const title of titles) {
    const i = body.indexOf(`\n## ${title}\n`)
    if (i < 0) continue
    const rest = body.slice(i + title.length + 5)
    const j = rest.search(/\n## /)
    return j < 0 ? rest : rest.slice(0, j)
  }
}
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const num = (v: unknown) => (typeof v === 'number' ? v : undefined)

async function* mdFiles(dir: FileSystemDirectoryHandle, path = ''): AsyncGenerator<{ path: string; text: string }> {
  for await (const [name, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (h.kind === 'directory') { if (name !== 'attachments' && name !== '_app' && !name.startsWith('.')) yield* mdFiles(h as FileSystemDirectoryHandle, `${path}${name}/`) }
    else if (name.endsWith('.md')) yield { path: path + name, text: await (await (h as FileSystemFileHandle).getFile()).text() }
  }
}

/**
 * Bring edits made in Obsidian back: status, ticked steps and items, item fields, your notes.
 * Only what differs from what the app itself wrote counts as an edit, so reading an untouched folder changes nothing.
 * Notes are matched by id; new notes are left alone. Returns a plain summary.
 */
export async function rescanVault(): Promise<{ text: string; undo?: () => Promise<void> }> {
  const h = await folder()
  if (!h || (await h.queryPermission?.({ mode: 'readwrite' })) !== 'granted') return { text: L('Choose the folder or allow saving again first.', 'Alege dosarul sau permite din nou salvarea.') }
  await queue
  const base: Base = await readJson(h, '_app/base.json') ?? {}
  let changed = 0, read = 0
  const left: string[] = [], undo: (() => Promise<void>)[] = [], edited: { path: string; text: string }[] = []
  // Two files can say they are the same note: a copy, or the other version a sync service keeps. Only the app's own file
  // counts, or its one stand-in when it was renamed. Reading a copy would bring old text back.
  const files: { path: string; text: string }[] = [], byKey = new Map<string, string[]>(), copies: string[] = []
  for await (const f of mdFiles(h)) { files.push(f); const k = noteKey(f.text.replace(/\r\n/g, '\n')); if (k) byKey.set(k, [...(byKey.get(k) ?? []), f.path]) }
  for (const f of files) {
    const text = f.text.replace(/\r\n/g, '\n')
    const { props, body } = parseNote(text)
    const id = str(props.id); const type = str(props.type)
    if (!id || !type) continue
    read++
    const was = base[`${type}:${id}`]
    if (!was || was.text.trimEnd() === text.trimEnd()) continue
    const same = byKey.get(`${type}:${id}`)!
    if (same.length > 1 && f.path !== was.path) { copies.push(f.path.split('/').at(-1)!.replace(/\.md$/, '')); continue }
    const back = await applyEdits(id, type, props, body, was, left)
    edited.push(f)
    if (back) { changed++; undo.push(back) }
  }
  const own = (await db.settings.get('vaultOwn'))?.value as Record<string, string> | undefined
  // What can't be read back gets the app's value again, so the note and the app agree.
  if (left.length) for (const f of edited) await tidyProps(h, f.path, base)
  if (changed) await writeVault()
  const notes = (n: number) => L(n === 1 ? '1 note' : `${n} notes`, n === 1 ? 'o notiță' : `${n} ${n % 100 > 19 || (n && n % 100 === 0) ? 'de ' : ''}notițe`)
  const text = changed
    ? L(`Read ${notes(read)}. ${changed} ${changed === 1 ? 'item was' : 'items were'} updated from your edits.`, `Am citit ${notes(read)}. Actualizate după modificările tale: ${changed}.`)
    : L(`Read ${notes(read)}. Nothing had changed.`, `Am citit ${notes(read)}. Nimic nu s-a schimbat.`)
  const words = [...new Set(left)], names = words.join(', '), n = words.length
  const more = n === 1 ? L(`1 change wasn't read: ${names}. Change that in the app.`, `O modificare nu a fost citită: ${names}. Schimb-o în aplicație.`)
    : L(`${n} changes weren't read: ${names}. Change those in the app.`, `${n} modificări nu au fost citite: ${names}. Schimbă-le în aplicație.`)
  const c = copies.length, copied = !c ? '' : c === 1 ? L(` 1 copy of a note wasn't read: ${copies[0]}.`, ` O copie a unei notițe nu a fost citită: ${copies[0]}.`)
    : L(` ${c} copies of notes weren't read: ${copies.join(', ')}.`, ` ${c} copii ale notițelor nu au fost citite: ${copies.join(', ')}.`)
  return {
    text: n ? `${changed ? text : L(`Read ${notes(read)}.`, `Am citit ${notes(read)}.`)} ${more}${copied}` : text + copied,
    // The app as it was, and your edits still in the folder.
    undo: undo.length ? async () => {
      for (const u of undo) await u()
      await queue
      const now: Base = await readJson(h, '_app/base.json') ?? {}
      for (const f of edited) {
        const key = keyOf(f.path, f.text), moved = now[key]?.path
        if (moved && moved !== base[key].path) try { const { dir, fname } = await fileIn(h, moved, false); await dir.removeEntry(fname) } catch { /* already gone */ }
        await writeFile(h, f.path, f.text)
      }
      await writeFile(h, '_app/base.json', JSON.stringify(base))
      await db.settings.put({ key: 'vaultOwn', value: own })
    } : undefined,
  }
}
/** Puts the app's own values back for the properties that can only be changed in the app. */
async function tidyProps(h: FileSystemDirectoryHandle, path: string, base: Base) {
  const text = await readText(h, path)
  if (text == null) return
  const type = str(parseNote(text).props.type) ?? '', was = base[keyOf(path, text)]
  if (!was) return
  const head = /^---\n([\s\S]*?)\n---/, lines = new Map(head.exec(was.text)![1].split('\n').map((l) => [l.split(':')[0], l]))
  const kept = new Set(READ_BACK[type] ?? [])
  const theirs = head.exec(text)![1]
  // Obsidian may write a list over several lines: those belong to the key above them.
  const blocks = theirs.split(/\n(?=[\w-]+:)/).map((b) => { const k = b.split(':')[0]; return kept.has(k) || k === 'tags' || !lines.has(k) ? b : lines.get(k)! })
  let out = text.replace(head, () => `---\n${blocks.join('\n')}\n---`)
  for (const titles of WRITTEN_ONLY) { const mine = section(out, titles), ours = section(was.text, titles); if (mine != null && ours != null && mine !== ours) out = out.replace(mine, () => ours) }
  if (out !== text) await writeFile(h, path, out)
}
/** Sections that are only written: a change in them isn't read, and says so. */
const WRITTEN_ONLY = [HEADS.parts, HEADS.numbers, HEADS.fits]
/** What Read my edits takes from the top of a note, besides ticks and My notes. */
const READ_BACK: Record<string, string[]> = {
  job: ['status'], tool: ['state', 'wishStatus', 'ownedDetail', 'price', 'paid'], project: ['status'],
  vehicle: ['reg', 'make', 'model', 'year', 'owner', 'fuel', 'engineCode', 'frameNumber', 'engineNumber'],
}

/** What a property at the top of a note is called on the screen. */
const propWord = (k: string) => {
  const w: Record<string, () => string> = {
    kind: () => tr('Type'), itemType: () => tr('Type'), mileage: () => tr('Mileage'), mileageAt: () => tr('Mileage'), unit: () => tr('Distance in'), firstRegistered: () => L('first registered', 'prima înmatriculare'),
    vehicle: () => tr('Vehicle'), project: () => tr('Project'), date: () => tr('Date'), category: () => tr('Category'), location: () => tr('Location'), quantity: () => tr('Quantity'), lentTo: () => tr('Lent to'), lentSince: () => tr('Lent since'),
    expires: () => tr('Expires'), boughtAt: () => tr('Bought'), shopCost: () => tr('Cost'), pausedReason: () => L('why it is paused', 'de ce e în pauză'), askAgain: () => L('when to ask again', 'când te întreabă din nou'), doneBy: () => L('done by', 'făcut de'),
    dealPrice: () => L('deal', 'ofertă'), deal: () => L('deal', 'ofertă'), upgradeUrl: () => L('upgrade', 'înlocuitor'), upgrade: () => L('upgrade', 'înlocuitor'), tools: () => L('tools', 'scule'), archived: () => L('archived', 'arhivat'), aliases: () => L('other names', 'alte nume'),
  }
  return (w[k]?.() ?? k).toLowerCase()
}

/** The words the app shows for a project's status, as they may be typed in a note. */
const statusWords: Record<string, JobStatus> = { next: 'Planned', later: 'Idea', completed: 'Done', cancelled: 'Dropped', 'în lucru': 'In progress', urmează: 'Planned', 'mai târziu': 'Idea', 'în pauză': 'Paused', finalizat: 'Done', anulat: 'Dropped' }

/** One edited note. A field counts only if it differs from what was written; if the app changed it too, the app's value stays, except for texts, where both are kept. */
async function applyEdits(id: string, type: string, props: Props, body: string, was: Base[string], left: string[]): Promise<(() => Promise<void>) | undefined> {
  const before = parseNote(was.text)
  const table = type === 'job' ? db.jobs : type === 'tool' ? db.tools : type === 'project' ? db.projects : type === 'vehicle' ? db.vehicles : undefined
  if (!table) return
  const now = (await table.get(id)) as unknown as Record<string, unknown> | undefined
  if (!now) return
  const patch: Record<string, unknown> = {}, known = new Set<string>()
  const field = (key: string, read: (v: unknown) => unknown) => {
    const theirs = read(props[key]), old = read(before.props[key])
    if (theirs === undefined && str(props[key]) !== undefined) return
    known.add(key)
    if (theirs === old || theirs === now[key]) return
    if (now[key] === old) patch[key] = theirs
  }
  const oneOf = (allowed: readonly string[]) => (v: unknown) => (allowed.includes(str(v) ?? '') ? str(v) : undefined)

  const notes = myNotes(body), oldNotes = myNotes(before.body), appNotes = String(now.notes ?? '').replace(/\s+$/, '')
  if (notes !== oldNotes) {
    const merged = bothTexts(oldNotes, appNotes, notes)
    if (merged !== appNotes) patch.notes = merged || undefined
  }

  if (type === 'job') {
    const j = now as unknown as Job
    field('status', (x) => { const w = str(x)?.toLowerCase(); return jobStatuses.find((k) => k.toLowerCase() === w) ?? statusWords[w ?? ''] })
    if (patch.status === undefined) delete patch.status
    if (patch.status === 'Done' && !j.doneAt) patch.doneAt = today()
    // Each ticked line is found among the ones written, then by its own id.
    const ticks = (titles: string[], ids: string[] = []) => {
      const old = new Map(checks(before.body, titles).map((c, i) => [c.key, { done: c.done, id: ids[i] }]))
      return new Map(checks(body, titles).flatMap((c) => { const o = old.get(c.key); return o && o.done !== c.done ? [[o.id, c.done] as const] : [] }))
    }
    const steps = ticks(HEADS.steps, was.steps), parts = ticks(HEADS.items, was.parts)
    if (j.steps.some((s) => steps.has(s.id) && steps.get(s.id) !== s.done)) patch.steps = j.steps.map((s) => ({ ...s, done: steps.get(s.id) ?? s.done }))
    if (j.parts.some((p) => parts.has(p.id) && parts.get(p.id) !== p.bought)) patch.parts = j.parts.map((p) => {
      const bought = parts.get(p.id)
      if (bought == null || bought === p.bought) return p
      // Bought: the price becomes what was paid for all of it. Unticked: back to the price of one.
      const n = p.qty ?? 1
      return { ...p, bought, boughtAt: bought ? today() : undefined, price: p.price == null ? undefined : Number((bought ? p.price * n : p.price / n).toFixed(2)) }
    })
  } else if (type === 'tool') {
    // "Not owned" only means something on a parts list.
    field('state', oneOf((now as unknown as Tool).fits?.length ? ['owned', 'wishlist', 'listed'] : ['owned', 'wishlist']))
    if (patch.state === undefined) delete patch.state
    field('wishStatus', str); field('ownedDetail', str); field('price', num); field('paid', num)
  } else if (type === 'project') {
    field('status', oneOf(['Active', 'Paused', 'Done']))
    if (patch.status === undefined) delete patch.status
  } else {
    field('reg', str); field('make', str); field('model', str); field('year', num); field('owner', str); field('fuel', str); field('engineCode', str); field('frameNumber', str); field('engineNumber', str)
    if ('engineNumber' in patch) Object.assign(patch, withEngineNumber(now as unknown as Vehicle, patch.engineNumber as string | undefined))
  }
  for (const k of Object.keys({ ...before.props, ...props })) if (!known.has(k) && k !== 'tags' && JSON.stringify(props[k]) !== JSON.stringify(before.props[k])) left.push(propWord(k))
  for (const titles of WRITTEN_ONLY) if ((section(body, titles) ?? '').trim() !== (section(before.body, titles) ?? '').trim()) left.push(L(titles[0], titles[1]).toLowerCase())
  if (!Object.keys(patch).length) return
  await table.update(id, { ...patch, updatedAt: new Date().toISOString() } as never)
  return async () => { await table.update(id, Object.fromEntries([...Object.keys(patch), 'updatedAt'].map((k) => [k, now[k]])) as never) }
}
