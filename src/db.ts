import { dbName } from './lib/demoMode'
import Dexie, { type EntityTable } from 'dexie'
import { plainSource, type Manual, type SpecRow } from './lib/specSheet'
import type { Reminder } from './lib/reminders'
import { money, tr, trv, type Currency } from './i18n'

export type DistanceUnit = 'mi' | 'km'
export type ToolState = 'owned' | 'wishlist'
export const wishStatuses = ['Need now', 'Need for garage', 'Nice to have', 'Hire or borrow', 'Keep stocked'] as const
export type WishStatus = (typeof wishStatuses)[number]
export type VehicleKind = 'car' | 'van' | 'motorbike' | 'other'

/** A figure with where it came from. Unconfirmed figures show ❓. Never guess: leave value empty. */
export interface Fact { value: string; source?: string; confirmed: boolean }
export const quickLookKeys = [
  ['oilGrade', tr('Oil grade'), 'e.g. 0W-20'],
  ['oilSpec', tr('Oil must say'), 'e.g. VW 508 00'],
  ['oilCapacity', tr('Oil with filter'), tr('e.g. 4.0 L')],
  ['tyreFront', tr('Front tyres'), 'e.g. 36 psi'],
  ['tyreRear', tr('Rear tyres'), 'e.g. 42 psi'],
  ['wheelTorque', tr('Wheel bolts'), 'e.g. 120 Nm'],
] as const
export type QuickLookKey = (typeof quickLookKeys)[number][0]

/** A shop link: a deal pinned to buy, or an upgrade for an owned tool. */
export interface ShopLink { name: string; url?: string; price?: number }

/** Mao v10: tools come back; materials (parts, fluids, consumables) get used up. */
export type StuffKind = 'tool' | 'material'

export interface Category { id: string; name: string; order: number }

export interface Tool {
  id: string; name: string; categoryId: string; state: ToolState
  wishStatus?: WishStatus; ownedDetail?: string; paid?: number; boughtAt?: string
  notes?: string; seedId?: string; createdAt: string; updatedAt: string
  price?: number                    // usual price, for wish list totals
  deal?: ShopLink                       // wish list: a deal pinned to buy
  upgrade?: ShopLink                    // owned: what to upgrade to
  // v9 "Stuff": tools AND parts/fluids. state owned = Have, wishlist = To buy.
  kind?: StuffKind                      // missing = 'tool'
  where?: string                        // where it is: "toolbox", "in the van"…
  lentTo?: { name: string; since: string } // lent out (since = YYYY-MM-DD)
  url?: string                          // Mao: the one shop link
  shop?: string                         // Mao: shop name, for To buy grouped by shop
  // Mao v10, materials only (research/tools-vs-materials.md). Amounts are optional; rough is fine.
  amount?: number                       // on hand, in `unit`
  unit?: string                         // 'L', 'ml', 'pcs'…
  trackAmount?: boolean                 // false = "Don't track amount": just Have / Running low
  keepStocked?: boolean                 // tick: Running low puts it on To buy
  low?: boolean                         // Running low
  vehicleId?: string                    // fits this vehicle (optional)
  partNumber?: string
  later?: boolean                       // Mao: "Maybe later": wanted one day, kept off Shopping (false = asked for it)
  packSize?: number                     // optional: one bottle/box holds this much (in unit), for To buy
  part?: boolean                        // 19 Dec Kit item: a material shown as "Part" (Tool / Part / Material)
  fields?: { label: string; value: string }[] // 19 Dec Kit item: your own fields ("Range: 28–210 Nm")
  onFinish?: 'keep' | 'log'            // 19 Dec Kit item: when a job is finished, keep it in Kit or log it with the job (used up)
}

export interface Vehicle {
  id: string; kind: VehicleKind; nickname: string
  reg?: string; make?: string; model?: string; year?: number; fuel?: string; engineCode?: string
  firstRegistered?: string; unit: DistanceUnit; mileage?: number; mileageAt?: string
  notes?: string; archived: boolean; createdAt: string; updatedAt: string
  photoId?: string
  /** Fran: whose vehicle. Free text; empty = mine. Not indexed, so no schema change. */
  owner?: string
  /** Mao: the currency this vehicle's costs are in. Empty = the Settings money. */
  currency?: Currency
  specs?: Partial<Record<QuickLookKey, Fact>>
  /** Fran: off the road (laid up). sorn = declared SORN, so MOT and tax don't apply. Pauses reminders. */
  laidUp?: { since: string; sorn?: boolean }
}

/** Drawn marks over a photo, in the stored image's pixel space. The photo itself is never changed. */
export type Mark =
  | { kind: 'arrow'; color: string; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'circle'; color: string; cx: number; cy: number; r: number }
  | { kind: 'text'; color: string; x: number; y: number; text: string }
  | { kind: 'pen'; color: string; points: number[] }
  /** 20 Dec: a measuring line with end ticks; label is what the user typed (e.g. "42 mm"), never worked out by the app. */
  | { kind: 'measure'; color: string; x1: number; y1: number; x2: number; y2: number; label?: string }

export interface Photo {
  id: string; blob: Blob; createdAt: string
  jobId?: string; caption?: string; width?: number; height?: number; marks?: Mark[]
  /** 19 Dec: a drawing on a blank page (no photo underneath). */
  sketch?: boolean
}
/** 19 Dec (sketch log): a photo, sketch or note filed under a step of a job, in order, like a log. */
export interface LogEntry { id: string; at: string; stepId?: string; photoId?: string; text?: string }

// v9 board: Idea → Ideas; Planned / Waiting → Next; In progress → Doing; Paused → Paused; Done / Sent to a shop → Done.
export const jobStatuses = ['Idea', 'Planned', 'Waiting for tools or parts', 'In progress', 'Paused', 'Done', 'Sent to a shop', 'Dropped'] as const
export type JobStatus = (typeof jobStatuses)[number]
export interface Step { id: string; text: string; done: boolean; stageId?: string /* v9: which stage it belongs to */ }
/** v9: a named group of steps inside a job, e.g. Sand · Fill · Prime · Paint · Refit. */
export interface Stage { id: string; name: string }
export interface JobPart {
  id: string; name: string; url?: string; price?: number; bought: boolean; boughtAt?: string /* Mark: YYYY-MM-DD, for Spending */
  itemId?: string /* v9: the Stuff item (tools table) it is; price here stays this job's own */; qty?: number
  used?: number | false /* Mao v10: asked on Done. Amount taken from stock, or false = skipped */
}
export interface Job {
  id: string; title: string; vehicleId?: string; projectId?: string; status: JobStatus; notes?: string
  steps: Step[]; toolIds: string[]; parts: JobPart[]; createdAt: string; updatedAt: string
  doneBy?: string       // Mark F2: empty = done by me; otherwise e.g. "Halfords"
  shopCost?: number     // Mark F2: what the shop charged, counts in Spending
  doneAt?: string       // Mark F2: date finished (YYYY-MM-DD)
  order?: number        // Mao: position within its project (0 first). v9: position in the vehicle's Next lane
  // v9 (one job with stages, on the vehicle board)
  stages?: Stage[]      // optional; a small job has none
  after?: string[]      // soft "do after" job ids; never blocks
  pausedReason?: string // shown on the board when status is Paused
  log?: LogEntry[]      // 19 Dec: photos, sketches and notes under steps
  coverPhotoId?: string // 19 Dec: picked on Finish job; until then the newest photo is the cover
}

/** A project holds several jobs, e.g. the Vito camper build. Tools can be tagged to it too (from the old tool finder). */
/** Mark: key/value app settings kept with the data (so they go in backups). */
export interface Setting { key: string; value: unknown }

export const projectStatuses = ['Active', 'Paused', 'Done'] as const
export type ProjectStatus = (typeof projectStatuses)[number]
export interface Project {
  id: string; title: string; vehicleId?: string; status: ProjectStatus; notes?: string
  toolIds: string[]; seedId?: string; createdAt: string; updatedAt: string
}

export interface MileageEntry { id: string; vehicleId: string; at: string; reading: number; unit: DistanceUnit }

/** Mark: a cost logged by hand without a job (chain lube, a garage bill). Shown in Spending. */
export interface ExtraSpend {
  id: string; day: string /* YYYY-MM-DD */; amount: number
  kind: 'Tools' | 'Parts' | 'Garage work' | 'Bills'
  label: string; vehicleId?: string; projectId?: string
  createdAt: string; updatedAt: string
}

export const db = new Dexie(dbName) as Dexie & {
  categories: EntityTable<Category, 'id'>
  tools: EntityTable<Tool, 'id'>
  vehicles: EntityTable<Vehicle, 'id'>
  mileage: EntityTable<MileageEntry, 'id'>
  photos: EntityTable<Photo, 'id'>
  jobs: EntityTable<Job, 'id'>
  projects: EntityTable<Project, 'id'>
  specRows: EntityTable<SpecRow, 'id'>
  manuals: EntityTable<Manual, 'id'>
  reminders: EntityTable<Reminder, 'id'>
  settings: EntityTable<Setting, 'key'>
  spends: EntityTable<ExtraSpend, 'id'>
}

db.version(1).stores({
  categories: 'id, order',
  tools: 'id, categoryId, state, name',
  vehicles: 'id, archived, nickname',
  mileage: 'id, vehicleId, at',
})
db.version(2).stores({
  photos: 'id',
  jobs: 'id, vehicleId, status, updatedAt',
})
// Fran: reminders (service by miles/months, MOT, tax, insurance). Type lives in lib/reminders.ts.
db.version(3).stores({
  reminders: 'id, vehicleId, kind',
})
// Mao: projects, jobs indexed by project, tools by their old tool-finder id.
db.version(4).stores({
  projects: 'id, vehicleId, status, seedId',
  jobs: 'id, vehicleId, status, updatedAt, projectId',
  tools: 'id, categoryId, state, name, seedId',
})
// Mao: torque and fluids sheet lines per vehicle. Type lives in lib/specSheet.ts.
db.version(5).stores({
  specRows: 'id, vehicleId',
})

// Mark: small key/value settings, e.g. the monthly spending budget.
db.version(6).stores({
  settings: 'key',
})
// Mao: the user's own manual PDFs per vehicle; sheet sources become plain text (old URLs move to `url`).
db.version(7).stores({
  manuals: 'id, vehicleId',
}).upgrade((tx) => tx.table('specRows').toCollection().modify((r: SpecRow) => { Object.assign(r, plainSource(r)) }))

// Mark: one-off costs logged by hand.
db.version(8).stores({
  spends: 'id, day, vehicleId, projectId',
})

// Mark v9: one job with stages + vehicle board + Stuff. Projects are merged into jobs by lib/mergeProjects.ts
// (runs at start-up, idempotent; the projects table is kept, emptied). Tools table = Stuff (tools, parts, fluids).
db.version(9).stores({
  jobs: 'id, vehicleId, status, updatedAt, projectId',
  tools: 'id, categoryId, state, name, seedId, kind',
})

// Mao v10: tools vs materials. Old 'part'/'fluid' kinds and the "Consumables to keep stocked" category become materials.
db.version(10).stores({
  tools: 'id, categoryId, state, name, seedId, kind, vehicleId',
}).upgrade(async (tx) => {
  const cats = await tx.table('categories').toArray() as Category[]
  const stocked = cats.find((c) => /consumables/i.test(c.name))?.id
  await tx.table('tools').toCollection().modify((t: Omit<Tool, 'kind'> & { kind?: string }) => {
    if (t.kind === 'part' || t.kind === 'fluid') t.kind = 'material'
    if (stocked && t.categoryId === stocked) { t.kind = 'material'; t.keepStocked = true }
  })
})

/** Job groups from the old tool finder, so the first tool has somewhere to go. Editable later. */
const defaultCategories = [
  'Lifting and holding', 'Hand tools', 'Stuck and broken bolts', 'Servicing and fluids',
  'Brakes and suspension', 'Engine and cooling', 'Motorbike-specific', 'Electrics',
  'Bodywork rust and paint', 'Cleaning and detailing', 'Drilling cutting and DIY',
  'Safety and workshop', 'Consumables to keep stocked',
]

/** Money in the chosen currency (Settings), formatted for the chosen language. Amounts are never converted. */
export const gbp = money

db.on('populate', (tx) => {
  tx.table('categories').bulkAdd(defaultCategories.map((name, order) => ({ id: crypto.randomUUID(), name: trv(name), order })))
})

export const now = () => new Date().toISOString()
/** Today's date in local time (not UTC), YYYY-MM-DD. */
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const newId = () => crypto.randomUUID()

// Ask the browser not to evict our data. Ignored where unsupported.
void navigator.storage?.persist?.()
