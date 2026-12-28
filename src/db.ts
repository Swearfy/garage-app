import { dbName } from './lib/demoMode'
import Dexie, { type EntityTable } from 'dexie'
import { plainSource, type Manual, type SpecRow } from './lib/specSheet'
import type { Reminder } from './lib/reminders'
import { money, tr, trv, type Currency } from './i18n'
import { budgetSettings, withoutLater } from './lib/convert13'
import { withParts } from './lib/fits'

export type DistanceUnit = 'mi' | 'km'
/** 'listed' = on a vehicle's parts list only: not owned, and on the wishlist only while a project needs it. Ask `state === 'owned'`, never `=== 'wishlist'`, to tell owned from not owned. */
export type ToolState = 'owned' | 'wishlist' | 'listed'
export const wishStatuses = ['Need now', 'Need for garage', 'Nice to have', 'Hire or borrow', 'Keep stocked'] as const
export type WishStatus = (typeof wishStatuses)[number]
export type VehicleKind = 'car' | 'van' | 'motorbike' | 'other'

/** A figure with where it came from. Unconfirmed figures show ❓. Never guess: leave value empty. */
export interface Fact { value: string; source?: string; confirmed: boolean; /** a web page, or a page in one of the vehicle's own manuals */ url?: string; manualId?: string; page?: number }
export const quickLookKeys = [
  ['oilGrade', tr('Oil grade'), 'e.g. 0W-20'],
  ['oilSpec', tr('Oil must say'), 'e.g. VW 508 00'],
  ['oilCapacity', tr('Oil with filter'), tr('e.g. 4.0 L')],
  ['tyreFront', tr('Front tyres'), 'e.g. 36 psi'],
  ['tyreRear', tr('Rear tyres'), 'e.g. 42 psi'],
  ['wheelTorque', tr('Wheel bolts'), 'e.g. 120 Nm'],
  ['tyreSize', tr('Tyre size'), 'e.g. 185/65 R15'],
  ['chainSlack', tr('Chain slack'), 'e.g. 30 mm'], // motorbikes only
] as const
export type QuickLookKey = (typeof quickLookKeys)[number][0]

/** A shop link: a deal pinned to buy, or an upgrade for an owned tool. */
export interface ShopLink { name: string; url?: string; price?: number }

/** Mao v10: tools come back; materials (parts, fluids, consumables) get used up. */
export type StuffKind = 'tool' | 'material'

/** A vehicle this item is for. `qty` is how much one job takes, in the item's unit (unset = one); `use` is what for (unset = Other). */
export interface Fit { vehicleId: string; qty?: number; use?: string }
export interface PartNumber { number: string; make?: string }

export interface Category { id: string; name: string; order: number }

/** One vehicle's cart. No qty: nobody said how much it takes. */
export interface Cart { vehicleId: string; qty?: number }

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
  /** owned, and wanted again: true = put on the wishlist with Buy again, false = taken off it, unset = low stock decides, as before */
  again?: boolean
  /** How much the cart on a parts list asked for, in `unit` (see cartQty in lib/stuff.ts). Gone once it is bought or taken off. */
  againQty?: number
  /** The vehicles whose cart asked for it, each with what it takes in all, before what is owned. `againQty` is what they need together. */
  carts?: Cart[]
  /** What the carts asked for before this purchase, so "Back to wishlist" gives back the same (see unbuy). */
  cartsBought?: { buyId: string; was: Partial<Tool> }
  /** The vehicles whose parts list it is on. Save with fitsPatch, which keeps the first one in `vehicleId` too. */
  fits?: Fit[]
  vehicleId?: string                    // the first of `fits`; on a material without `fits` it only says what it is for
  /** Save with numbersPatch, which keeps the first one in `partNumber` too. */
  numbers?: PartNumber[]
  partNumber?: string
  high?: boolean                        // High priority on the wishlist. Low is `later`; neither = no priority (see priorityOf)
  later?: boolean                       // "Maybe later" is gone since v13: only false (asked for it) is still written
  packSize?: number                     // optional: one bottle/box holds this much (in unit), for To buy
  part?: boolean                        // 19 Dec Kit item: a material shown as "Part" (Tool / Part / Material)
  fields?: { label: string; value: string }[] // 19 Dec Kit item: your own fields ("Range: 28–210 Nm")
  useBy?: string                        // Picture garage: goes off after this day (YYYY-MM-DD), optional
  photoId?: string                      // Picture garage: its picture (photos table, no jobId)
  photoIds?: string[]                   // all of them when there are several, photoId first (lib/photoIds.ts)
  undated?: boolean                     // owned: the price paid is known but not when, so it isn't in Spending
  priceEach?: boolean                   // owned stock counted one by one: the price is for one piece, not for the whole last purchase
  needsDetails?: boolean                // bought in bulk or from Complete project: price and location still to fill in
  onFinish?: 'keep' | 'log'            // 19 Dec Kit item: when a job is finished, keep it in Kit or log it with the job (used up)
}

export interface PhotoPos { x: number; y: number; z: number }
export interface Vehicle {
  id: string; kind: VehicleKind; nickname: string
  reg?: string; make?: string; model?: string; year?: number; fuel?: string; engineCode?: string
  firstRegistered?: string; unit: DistanceUnit; mileage?: number; mileageAt?: string
  notes?: string; archived: boolean; createdAt: string; updatedAt: string
  photoId?: string
  /** Where the picture sits on its card: the point (x, y, 0 to 1) in the middle, zoomed z times past covering. */
  photoPos?: PhotoPos
  /** Fran: whose vehicle. Free text; empty = mine. Not indexed, so no schema change. */
  owner?: string
  /** Mao: the currency this vehicle's costs are in. Empty = the Settings money. */
  currency?: Currency
  specs?: Partial<Record<QuickLookKey, Fact>>
  /** Where the card's figures sit on Specifications, once moved (lib/cardFigures.ts). */
  specPlaces?: Partial<Record<QuickLookKey, { group: string; order: number }>>
  /** Fran: off the road (laid up). sorn = declared SORN, so MOT and tax don't apply. Pauses reminders. */
  laidUp?: { since: string; sorn?: boolean }
  frameNumber?: string
  /** The engine that is in it now. `engineCode` is the older field for the type of engine. */
  engineNumber?: string
  engines?: EngineSwap[]
}
/** One engine swap, in the vehicle's unit. The engine's own miles are worked out (lib/engines.ts), never saved as a reading. */
export interface EngineSwap {
  id: string; /** YYYY-MM-DD */ day: string
  /** what the display said that day */ display: number
  /** what the new engine had already done */ engineHad: number
  number?: string; /** the number of the one that came out */ oldNumber?: string; cost?: number
  /** the reading that was saved with it */ mileageId?: string
}

/** Drawn marks over a photo, in the stored image's pixel space. The photo itself is never changed. */
type MarkBase = { color: string; /** 20 Dec: line size, 1 thin · 2 medium (default) · 3 thick */ size?: number; /** 28 Dec: 1 to 24, from the slider; without it `size` counts */ thick?: number }
export type Mark = MarkBase & (
  | { kind: 'arrow'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'text'; x: number; y: number; text: string }
  | { kind: 'pen'; points: number[] }
  /** 20 Dec: a measuring line with end ticks; label is what the user typed (e.g. "42 mm"), or worked out from a sketch's scale. */
  | { kind: 'measure'; x1: number; y1: number; x2: number; y2: number; label?: string }
  /** 20 Dec (sketch pad): straight line and box, snapped to the grid on sketches. */
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'box'; x: number; y: number; w: number; h: number }
)

/** 20 Dec (sketch pad): the page's grid. cell = px per square; one square = `scale` `unit` (e.g. 5 cm). */
export interface SketchGrid { style: 'squares' | 'dots' | 'plain'; cell: number; scale: number; unit: string }

export interface Photo {
  id: string; blob: Blob; createdAt: string
  jobId?: string; caption?: string; width?: number; height?: number; marks?: Mark[]
  /** 19 Dec: a drawing on a blank page (no photo underneath). */
  sketch?: boolean
  /** 20 Dec: new sketches draw their grid live (old ones have it baked into the page). */
  grid?: SketchGrid
  /** 20 Dec: a sketch's name (shown in the editor's top row and on cards). */
  name?: string
}
/** 19 Dec (sketch log): a photo, sketch or note filed under a step of a job, in order, like a log. */
export interface LogEntry { id: string; at: string; stepId?: string; photoId?: string; text?: string; /** Picture garage: a link under the step; `text` is its name */ url?: string }

/** Picture garage: a "Don't forget" on a vehicle. Stays on top of it until sorted. */
export type FlagWhen = 'soon' | 'next' | 'someday'
export interface Flag { id: string; text: string; when: FlagWhen; vehicleId?: string; /** With `stepId`: it became that step. Without: it was started as this project, and is left out of Issues. */ jobId?: string; photoId?: string; /** all of them when there are several, photoId first */ photoIds?: string[]; createdAt: string; updatedAt: string; /** the day it was fixed */ sortedAt?: string; /** the vehicle's mileage then */ fixedReading?: number; /** the step it became, in the project `jobId` */ stepId?: string }

// v9 board: Idea → Ideas; Planned / Waiting → Next; In progress → Doing; Paused → Paused; Done / Sent to a shop → Done.
export const jobStatuses = ['Idea', 'Planned', 'Waiting for tools or parts', 'In progress', 'Paused', 'Done', 'Sent to a shop', 'Dropped'] as const
export type JobStatus = (typeof jobStatuses)[number]
export interface Step { id: string; text: string; done: boolean; stageId?: string /* v9: which stage it belongs to */; notes?: string /* shown in grey under the step */ }
/** v9: a named group of steps inside a job, e.g. Sand · Fill · Prime · Paint · Refit. */
export interface Stage { id: string; name: string }
export interface JobPart {
  id: string; name: string; url?: string; price?: number; bought: boolean; boughtAt?: string /* Mark: YYYY-MM-DD, for Spending */
  itemId?: string /* v9: the Stuff item (tools table) it is; price here stays this job's own */; qty?: number
  used?: number | false /* Mao v10: asked on Done. Amount taken from stock, or false = skipped */
  /** Bought for this project without a price yet (counted stock keeps the line unbought): how many. */
  unpaid?: number
  /** The tick that bought it: every project's share of one purchase has the same id. */
  buyId?: string
  /** How much that tick bought in all, so returning it leaves what was there before. */
  buyQty?: number
}
/** 21 Dec: job board. Keys are 'step:<id>' | 'photo:<id>' | 'note:<logEntryId>'. Board units = CSS px at zoom 1. */
export interface JobBoard { pos: Record<string, { x: number; y: number }>; /** card spot inside its step frame, from the frame's top-left content corner */ rel?: Record<string, { x: number; y: number }>; links: { a: string; b: string }[]; marks: Mark[]; hidden?: string[] }
export interface Job {
  id: string; title: string; vehicleId?: string; projectId?: string; status: JobStatus; notes?: string
  steps: Step[]; toolIds: string[]; parts: JobPart[]; createdAt: string; updatedAt: string
  doneBy?: string       // Mark F2: empty = done by me; otherwise e.g. "Halfords"
  shopCost?: number     // Mark F2: what the shop charged, counts in Spending
  doneAt?: string       // Mark F2: date finished (YYYY-MM-DD)
  doneReading?: number | null // the vehicle's mileage when it was finished, in its own unit; null = left empty on purpose. Older ones have none: see readingWhen
  order?: number        // place in My order on the vehicle page; none yet = new, on top. See lib/order.ts
  quick?: boolean       // a Quick note that hasn't been given a When or a step yet
  // v9 (one job with stages, on the vehicle board)
  stages?: Stage[]      // optional; a small job has none
  after?: string[]      // soft "do after" job ids; never blocks
  pausedReason?: string // why it is waiting (status Paused)
  askAt?: string        // Picture garage: "ask me again" day for a waiting project (YYYY-MM-DD)
  pausedAt?: string     // the day it was paused (YYYY-MM-DD)
  wasStatus?: JobStatus // what it was before it was paused or completed, for Resume and Reopen
  log?: LogEntry[]      // 19 Dec: photos, sketches and notes under steps
  coverPhotoId?: string // 19 Dec: picked on Finish job; until then the newest photo is the cover
  board?: JobBoard      // 21 Dec: the job board view (positions, links, free drawing, hidden cards). Items themselves live in steps/photos/log.
  againOf?: string      // Do it again: the id of the first one, the same for all copies
  startedAt?: string    // 20 Dec (QA R12 #2): first time it went to Doing (YYYY-MM-DD). Set by the hook below.
}

/** A project holds several jobs, e.g. the Vito camper build. Tools can be tagged to it too (from the old tool finder). */
/** Mark: key/value app settings kept with the data (so they go in backups). */
export interface Setting { key: string; value: unknown }
/** Setting `budgets`. */
export interface Budget { amount: number; per: 'month' | 'year' }
export interface Budgets { all?: Budget; vehicles: Record<string, Budget> }

export const projectStatuses = ['Active', 'Paused', 'Done'] as const
export type ProjectStatus = (typeof projectStatuses)[number]
export interface Project {
  id: string; title: string; vehicleId?: string; status: ProjectStatus; notes?: string
  toolIds: string[]; seedId?: string; createdAt: string; updatedAt: string
}

export interface MileageEntry { id: string; vehicleId: string; at: string; reading: number; unit: DistanceUnit; /** written down with a piece of work: when it is lower, it never lowers the vehicle's miles */ work?: boolean }

/** Mark: a cost logged by hand without a job (chain lube, a garage bill). Shown in Spending. */
export interface ExtraSpend {
  id: string; day: string /* YYYY-MM-DD */; amount: number
  kind: 'Tools' | 'Parts' | 'Garage work' | 'Bills'
  label: string; vehicleId?: string; projectId?: string
  /** The item that was bought, when the cost came from ticking it. */
  itemId?: string
  buyId?: string
  buyQty?: number
  createdAt: string; updatedAt: string
}

/** Recently deleted (lib/bin.ts). A row is a whole record of that table; 'step' and 'log' are parts of a project. */
export interface BinRow { table: string; value: unknown }
export interface BinEntry { id: string; kind: string; title: string; at: string; rows: BinRow[]; links?: { vehicleId: string; jobIds: string[] } }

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
  flags: EntityTable<Flag, 'id'>
  bin: EntityTable<BinEntry, 'id'>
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

// Picture garage (26 Dec): "Don't forget" flags. Only adds a table, so nothing already saved changes.
db.version(11).stores({
  flags: 'id, vehicleId, jobId',
})
// Recently deleted, kept 30 days. Only adds a table.
db.version(12).stores({
  bin: 'id, at',
})

// 28 Dec: "Maybe later" is gone, and the monthly budget becomes the budget for all vehicles (lib/convert13.ts).
db.version(13).stores({}).upgrade(async (tx) => {
  await tx.table('tools').toCollection().modify((t: Tool, ref: { value: Tool }) => { ref.value = withoutLater(t) })
  const settings = tx.table<Setting, string>('settings')
  if (await settings.get('monthlyBudget')) { await settings.bulkPut(budgetSettings(await settings.toArray())); await settings.delete('monthlyBudget') }
})

// 28 Dec: parts list per vehicle. A part's number and vehicle become lists (lib/fits.ts); nothing is taken away.
db.version(14).stores({}).upgrade((tx) => tx.table('tools').toCollection().modify((t: Tool, ref: { value: Tool }) => { ref.value = withParts(t) }))

// QA R12 #2: remember when a job first went to Doing, wherever the status was changed (picker, board, finish).
db.jobs.hook('creating', (_k, obj) => { if (obj.status === 'In progress' && !obj.startedAt) obj.startedAt = today() })
db.jobs.hook('updating', (mods, _k, obj) => {
  const m = mods as Partial<Job>
  const extra: Partial<Job> = {}
  if (m.status === 'In progress' && !obj.startedAt && !('startedAt' in m)) extra.startedAt = today()
  if (Object.keys(extra).length) return extra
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
/** The local day of a saved day or timestamp. Cutting a UTC timestamp at 10 gives yesterday just after midnight in summer. */
export const dayOf = (s: string) => { if (s.length <= 10) return s; const d = new Date(s); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** Today's date in local time (not UTC), YYYY-MM-DD. */
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const newId = () => crypto.randomUUID()

// Ask the browser not to evict our data. Ignored where unsupported.
void navigator.storage?.persist?.()
