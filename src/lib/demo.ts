import { db, type Category, type ExtraSpend, type Flag, type Job, type JobPart, type LogEntry, type Mark, type MileageEntry, type Photo, type SketchGrid, type Tool, type Vehicle } from '../db'
import { lang, trv } from '../i18n'
import { demoPicture, type DemoPicture } from './demoPictures'
import { fitsPatch, numbersPatch } from './fits'
import { blankPage } from './jobLog'
import { addDays, addMonths, todayDay, type Reminder } from './reminders'
import type { Manual, SpecRow } from './specSheet'

/**
 * Demo data: one made-up garage with a year behind it, saved the way the app saves it today.
 * - Clio: the daily car, with everything filled in. Trafic: a big camper project. Street Twin: on SORN, on its second engine,
 *   its panels half repaired. Duster: somebody else's, in km and euros, without a photo.
 * - Remake it at every major change and bump DEMO_VERSION. Every page and tab should have something real to show.
 * - Days count back from today, so it never goes stale. The plates are ones that are never issued, the numbers and makes don't exist.
 * - It only ever goes into the demo's own database (demoMode.ts). Nothing here is the owner's: that lives in src/personal/ (gitignored).
 * - English or Romanian, by the app's language when it is loaded. Not in the word files, because this isn't UI text.
 */
export const DEMO_VERSION = 17
const VERSION_KEY = 'demo.version'
const D = 'demo-'
const L = (en: string, ro: string) => (lang === 'ro' ? ro : en)

const hasDemo = async () => (await db.vehicles.where('id').startsWith(D).count()) > 0
/** True when this browser still holds an older demo. It isn't replaced by itself: you may have tried things in it. */
export const demoIsOld = async () => (await hasDemo()) && (await db.settings.get(VERSION_KEY))?.value !== DEMO_VERSION

/** A small made-up handbook, so the reader has something to open. Plain letters only: these built-in PDF fonts have no Romanian ones. */
function handbook(pages: { title: string; lines: [string, string?][] }[]): Blob {
  const esc = (t: string) => t.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/[\\()]/g, '\\$&')
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  pages.forEach((p, i) => {
    const text = (size: number, x: number, y: number, t: string) => `BT /F1 ${size} Tf ${x} ${y} Td (${esc(t)}) Tj ET\n`
    const body = text(20, 40, 520, p.title) + p.lines.map(([a, b], n) => text(13, 40, 480 - n * 28, a) + (b ? text(13, 280, 480 - n * 28, b) + `40 ${472 - n * 28} m 380 ${472 - n * 28} l 0.5 w S\n` : '')).join('') + text(10, 205, 24, String(i + 1))
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 580] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${body.length} >>\nstream\n${body}endstream`)
  })
  let out = '%PDF-1.4\n'
  const at = objects.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n }), xref = out.length
  out += `xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new Blob([out], { type: 'application/pdf' })
}

export async function loadDemo(): Promise<void> {
  if (await hasDemo()) return
  const day = todayDay()
  const ago = (days: number) => addDays(day, -days)           // YYYY-MM-DD
  const at = (days: number) => `${ago(days)}T10:00:00.000Z`   // ISO time
  const CLIO = D + 'clio', VAN = D + 'van', BIKE = D + 'bike', DUSTER = D + 'duster'
  const YEARS = 420                                           // when all of this was first written down

  // ---------- Pictures ----------
  const photos: Photo[] = []
  const yellow = '#FFD54A', blue = '#7FD1FF', white = '#FFFFFF', red = '#FF5A4F'
  const photo = async (id: string, picture: DemoPicture, days: number, more: Partial<Photo> = {}) => { photos.push({ id: D + id, ...(await demoPicture(picture)), createdAt: at(days), ...more }); return D + id }
  const squares = (cell: number, scale: number, style: SketchGrid['style'] = 'squares'): SketchGrid => ({ style, cell, scale, unit: 'cm' })
  const sketch = async (id: string, jobId: string, name: string, days: number, grid: SketchGrid, marks: Mark[]) => { photos.push({ id: D + id, blob: await blankPage(900, 1200, false), width: 900, height: 1200, jobId: D + jobId, sketch: true, name, grid, marks, createdAt: at(days) }); return D + id }
  /** Under a step of a project, or loose (no step). */
  const under = (step: string | undefined, days: number, what: Pick<LogEntry, 'photoId' | 'text' | 'url'>): LogEntry => ({ id: `${D}log-${step ?? 'loose'}-${what.photoId ?? days + (what.url ? 'u' : 't')}`, at: at(days), stepId: step && D + step, ...what })

  // ---------- Vehicles ----------
  const sticker = L('Door sticker', 'Eticheta de pe ușă'), book = (page: number) => ({ source: L(`Clio handbook, page ${page}`, `Manual Clio, pagina ${page}`), manualId: D + 'manual', page })
  const vehicle = (id: string, kind: Vehicle['kind'], nickname: string, reg: string, make: string, model: string, year: number, miles: [number, number], extra: Partial<Vehicle>): Vehicle =>
    ({ id, kind, nickname, reg, make, model, year, unit: 'mi', mileage: miles[1], mileageAt: at(miles[0]), archived: false, createdAt: at(YEARS), updatedAt: at(miles[0]), ...extra })
  /** [days ago, what the display said], newest last. */
  const readings: Record<string, [number, number][]> = {
    [CLIO]: [[400, 52900], [350, 53980], [300, 55020], [255, 56010], [214, 56900], [170, 57870], [128, 58790], [92, 59560], [60, 60270], [31, 60880], [3, 61480]],
    [VAN]: [[395, 109800], [330, 111300], [270, 112700], [205, 114200], [140, 115900], [80, 117300], [6, 118900]],
    [BIKE]: [[390, 6900], [300, 7650], [210, 8300], [130, 8870], [85, 9130], [40, 9240]],
    [DUSTER]: [[380, 121500], [250, 129300], [110, 137600], [12, 143200]],
  }
  const last = (v: string) => readings[v].at(-1)!
  const mileage: MileageEntry[] = Object.entries(readings).flatMap(([vehicleId, list]) => list.map(([days, reading]) => ({ id: `${vehicleId}-mi-${days}`, vehicleId, at: at(days), reading, unit: vehicleId === DUSTER ? 'km' as const : 'mi' as const })))
  const vehicles: Vehicle[] = [
    vehicle(CLIO, 'car', 'Clio', 'TJ16 OQB', 'Renault', 'Clio', 2016, last(CLIO), {
      fuel: L('Petrol', 'Benzină'), photoId: await photo('ph-clio', 'hatchback', YEARS), engineNumber: 'H4X-207731',
      notes: L('Spare key is in the kitchen drawer. The locking wheel bolt key is under the boot floor.', 'Cheia de rezervă e în sertarul din bucătărie. Cheia pentru prezonul antifurt e sub podeaua portbagajului.'),
      specs: {
        oilGrade: { value: '5W-40', confirmed: true, ...book(2) }, oilSpec: { value: 'RN 0710', confirmed: true, ...book(2) }, oilCapacity: { value: '4.5 L', confirmed: true, ...book(2) },
        tyreFront: { value: '33 psi', source: sticker, confirmed: true }, tyreRear: { value: '30 psi', source: sticker, confirmed: true }, tyreSize: { value: '185/65 R15', source: L('Side of the tyre', 'Pe flancul anvelopei'), confirmed: true },
        wheelTorque: { value: '110 Nm', source: L('A forum post', 'O postare pe forum'), confirmed: false },
      } }),
    vehicle(VAN, 'van', 'Trafic', 'UX62 QVN', 'Renault', 'Trafic', 2012, last(VAN), {
      fuel: L('Diesel', 'Motorină'), photoId: await photo('ph-van', 'van', YEARS - 1), createdAt: at(YEARS - 1),
      notes: L('2 m high: too tall for the car park at work.', '2 m înălțime: nu încape în parcarea de la serviciu.'),
      specs: { oilGrade: { value: '5W-30', source: L('Under the bonnet', 'Sub capotă'), confirmed: true }, oilCapacity: { value: '7.4 L', confirmed: false }, tyreFront: { value: '50 psi', source: sticker, confirmed: true }, tyreRear: { value: '55 psi', source: sticker, confirmed: true } } }),
    vehicle(BIKE, 'motorbike', 'Street Twin', 'ZT17 QBK', 'Triumph', 'Street Twin', 2017, last(BIKE), {
      fuel: L('Petrol', 'Benzină'), photoId: await photo('ph-bike', 'motorbike', YEARS - 2), createdAt: at(YEARS - 2), laidUp: { since: ago(35), sorn: true }, frameNumber: 'SMX-90417-Q', engineNumber: 'TW-55208',
      notes: L('The battery is on the charger in the hall. Pump the tyres up before it goes back out.', 'Bateria e la încărcat pe hol. Umflă roțile înainte să iasă iar la drum.'),
      // The first engine gave up at 8,870; the one in it now had done 3,150.
      engines: [{ id: D + 'swap', day: ago(130), display: 8870, engineHad: 3150, number: 'TW-55208', oldNumber: 'TW-31874', cost: 640, mileageId: `${BIKE}-mi-130` }],
      specs: { oilGrade: { value: '10W-40', source: L('Owner\'s manual', 'Manualul motocicletei'), confirmed: true }, oilCapacity: { value: '3.2 L', source: L('Owner\'s manual', 'Manualul motocicletei'), confirmed: true }, tyreFront: { value: '33 psi', confirmed: false }, tyreRear: { value: '38 psi', confirmed: false }, chainSlack: { value: '30 mm', source: L('Sticker on the swingarm', 'Eticheta de pe basculă'), confirmed: true } } }),
    vehicle(DUSTER, 'car', 'Duster', 'B 417 QDX', 'Dacia', 'Duster', 2019, last(DUSTER), { fuel: L('Diesel', 'Motorină'), unit: 'km', currency: 'EUR', owner: 'Alex', createdAt: at(YEARS - 3), notes: L('Alex\'s car. Ask before booking anything.', 'Mașina lui Alex. Întreabă înainte să programezi ceva.') }),
  ]

  // ---------- Inventory ----------
  const known = await db.categories.toArray(), added: Category[] = []
  const cat = (name: string) => {
    const has = [...known, ...added].find((c) => c.name === name || c.name === trv(name))
    if (has) return has.id
    added.push({ id: D + 'cat-' + name, name: trv(name), order: 99 })
    return added.at(-1)!.id
  }
  const hand = cat('Hand tools'), lifting = cat('Lifting and holding'), fluids = cat('Servicing and fluids'), brakesCat = cat('Brakes and suspension'), engine = cat('Engine and cooling'), bikeCat = cat('Motorbike-specific')
  const electrics = cat('Electrics'), paint = cat('Bodywork rust and paint'), diy = cat('Drilling cutting and DIY'), safety = cat('Safety and workshop'), cleaning = cat('Cleaning and detailing'), stocked = cat('Consumables to keep stocked')
  const toolbox = L('Toolbox', 'Trusa de scule'), shelf = L('Garage shelf', 'Raftul din garaj'), wall = L('Garage wall', 'Peretele din garaj'), inVan = L('In the van', 'În dubă'), shed = L('Shed', 'Magazie')
  // What a part is for: the first is also the name of a reminder.
  const oilChange = L('Oil change', 'Schimb de ulei'), brakes = L('Brakes', 'Frâne'), filters = L('Filters', 'Filtre'), ignition = L('Ignition', 'Aprindere'), chainUse = L('Chain', 'Lanț')

  const kit = new Map<string, Tool>()
  const spends: ExtraSpend[] = []
  const item = (id: string, name: string, categoryId: string, extra: Partial<Tool>) => { const days = extra.boughtAt ? 0 : 200; kit.set(id, { id: D + id, name, categoryId, state: 'owned', createdAt: extra.boughtAt ? `${extra.boughtAt}T10:00:00.000Z` : at(days), updatedAt: at(20), ...extra }) }
  /** A tool you own. `paid` = [price, days ago]. */
  const tool = (id: string, name: string, categoryId: string, where: string, paid?: [number, number], extra: Partial<Tool> = {}) => item(id, name, categoryId, { kind: 'tool', where, ...(paid ? { paid: paid[0], boughtAt: ago(paid[1]) } : {}), ...extra })
  const material = (id: string, name: string, categoryId: string, extra: Partial<Tool>) => item(id, name, categoryId, { kind: 'material', ...extra })
  /** On a vehicle's Parts tab. fits = [vehicle, how much it takes, what for]. */
  const part = (id: string, name: string, categoryId: string, numbers: [string, string?][], fits: [string, number | undefined, string?][], extra: Partial<Tool>) =>
    material(id, name, categoryId, { state: 'listed', part: extra.unit === 'L' ? undefined : true, ...numbersPatch(numbers.map(([number, make]) => ({ number, make }))), ...fitsPatch(fits.map(([vehicleId, qty, use]) => ({ vehicleId, qty, use }))), ...extra })
  /** A cost of its own: something bought for no project, or a bill. */
  const spend = (id: string, days: number, amount: number, kind: ExtraSpend['kind'], label: string, extra: Partial<ExtraSpend> = {}) => spends.push({ id: `${D}sp-${id}`, day: ago(days), amount, kind, label, createdAt: at(days), updatedAt: at(days), ...extra })
  const bought = (id: string, days: number, amount: number, qty: number, vehicleId?: string) => spend(id, days, amount, 'Parts', kit.get(id)!.name, { itemId: D + id, buyId: `${D}buy-${id}`, buyQty: qty, vehicleId })

  tool('sockets', L('Socket set, 1/2 inch', 'Set tubulare, 1/2 inch'), hand, toolbox, [64, 392], { notes: L('The 13 mm is missing.', 'Lipsește cea de 13 mm.') })
  tool('spanners', L('Combination spanners, 8 to 19 mm', 'Chei combinate, 8 - 19 mm'), hand, toolbox)
  tool('torque', L('Torque wrench', 'Cheie dinamometrică'), hand, toolbox, [42, 268], { ownedDetail: 'Brackwell TW210', fields: [{ label: L('Range', 'Interval'), value: '28 - 210 Nm' }], photoId: await photo('ph-torque', 'torque', 268) })
  tool('breaker', L('Breaker bar', 'Levier de forță'), hand, wall, [19, 236], { lentTo: { name: 'Sam', since: ago(16) } })
  tool('drivers', L('Screwdriver set', 'Set de șurubelnițe'), hand, toolbox)
  tool('hex', L('Hex keys', 'Chei imbus'), hand, toolbox)
  tool('pliers', L('Pliers, set of 3', 'Clești, set de 3'), hand, toolbox, [27, 318])
  tool('brush', L('Wire brush', 'Perie de sârmă'), hand, shelf)
  tool('trim', L('Trim removal tools', 'Scule pentru tapițerie'), hand, '', undefined, { where: undefined, needsDetails: true, createdAt: at(7), updatedAt: at(7) })
  tool('jack', L('Trolley jack', 'Cric crocodil'), lifting, wall, [79, 246], { ownedDetail: L('2 tonnes', '2 tone'), photoId: await photo('ph-jack', 'jack', 246) })
  tool('chocks', L('Wheel chocks', 'Cale pentru roți'), lifting, wall, undefined, { amount: 2 })
  tool('paddock', L('Paddock stand', 'Stander'), bikeCat, wall, [38, 176])
  tool('pan', L('Oil drain pan', 'Tavă pentru ulei'), fluids, shelf, [12, 262])
  tool('funnel', L('Funnel', 'Pâlnie'), fluids, shelf)
  tool('meter', L('Multimeter', 'Multimetru'), electrics, toolbox, [23, 104], { photoId: await photo('ph-meter', 'meter', 104) })
  tool('charger', L('Battery charger', 'Redresor'), electrics, L('Hall', 'Hol'), [45, 41])
  tool('iron', L('Soldering iron', 'Ciocan de lipit'), electrics, shed)
  tool('drill', L('Cordless drill', 'Bormașină cu acumulator'), diy, inVan, [89, 205], { photoId: await photo('ph-drill', 'drill', 205), notes: L('The second battery only lasts ten minutes.', 'A doua baterie ține doar zece minute.') })
  tool('sander', L('Orbital sander', 'Șlefuitor orbital'), diy, inVan, undefined, { photoId: await photo('ph-sander', 'sander', 30) })
  tool('grinder', L('Angle grinder', 'Polizor unghiular'), diy, shed, [48, 338])
  tool('clamps', L('Clamps', 'Menghine de mână'), diy, shed, undefined, { amount: 4 })
  tool('torch', L('Head torch', 'Lanternă de cap'), safety, toolbox, [16, 72])
  material('gloves', L('Nitrile gloves', 'Mănuși de nitril'), stocked, { amount: 60, unit: 'pcs', where: shelf, price: 9 })
  material('discs-sand', L('Sanding discs, P80 and P120', 'Discuri abrazive, P80 și P120'), stocked, { amount: 14, unit: 'pcs', where: inVan })
  material('screws', L('Wood screws, 4 × 40 mm', 'Holșuruburi, 4 × 40 mm'), stocked, { amount: 60, unit: 'pcs', packSize: 200, price: 6, where: shed })
  material('ties', L('Cable ties', 'Coliere de plastic'), stocked, { ownedDetail: L('Half a bag', 'Jumătate de pungă'), where: toolbox })
  material('cleaner', L('Brake cleaner', 'Spray pentru frâne'), stocked, { amount: 2, unit: 'pcs', where: shelf })
  material('penetrating', L('Penetrating oil spray', 'Spray degripant'), stocked, { low: true, keepStocked: true, trackAmount: false, price: 7, where: shelf })
  material('primer', L('Etch primer', 'Grund reactiv'), paint, { amount: 1, unit: L('can', 'spray'), useBy: addDays(day, 24), where: shelf })
  material('filler', L('Body filler', 'Chit auto'), paint, { ownedDetail: L('Half a tin', 'Jumătate de cutie'), useBy: ago(18), where: shed })
  material('tape', L('Masking tape', 'Bandă de mascare'), paint, { amount: 3, unit: 'pcs', where: shed })
  bought('gloves', 58, 9, 100)
  bought('cleaner', 12, 8.5, 2, CLIO)

  // Parts: the Clio's list has a row in every state.
  part('oil', L('Engine oil 5W-40', 'Ulei de motor 5W-40'), fluids, [['RN0710-540', 'Norvane']], [[CLIO, undefined, oilChange]], { state: 'owned', amount: 1.5, unit: 'L', packSize: 5, price: 34, keepStocked: true, where: shelf, photoId: await photo('ph-oil', 'oil', 262) })
  part('oilfilter', L('Oil filter', 'Filtru de ulei'), fluids, [['OF-4172', 'Norvane'], ['7701 0Q8 412', 'Renault']], [[CLIO, 1, oilChange]], { state: 'owned', amount: 1, unit: 'pcs', price: 8, where: shelf })
  part('washer', L('Sump washer', 'Șaibă bușon ulei'), fluids, [['WS-16']], [[CLIO, 1, oilChange]], { price: 1.5 })
  part('discs', L('Front disc', 'Disc de frână față'), brakesCat, [['BD-2580V', 'Kestrel']], [[CLIO, 2, brakes]], { state: 'owned', amount: 2, unit: 'pcs', price: 31, where: shelf })
  part('pads', L('Front brake pads', 'Plăcuțe de frână față'), brakesCat, [['BP-1163', 'Kestrel']], [[CLIO, 1, brakes]], { state: 'owned', amount: 1, unit: 'pcs', price: 27, where: shelf })
  // Two vehicles want it: one line on the wishlist.
  part('brakefluid', L('Brake fluid DOT 4', 'Lichid de frână DOT 4'), fluids, [], [[CLIO, 0.5, brakes], [BIKE, 0.25, brakes]], { state: 'wishlist', unit: 'L', price: 9, ownedDetail: '0.75 L', againQty: 0.75, carts: [{ vehicleId: CLIO, qty: 0.5 }, { vehicleId: BIKE, qty: 0.25 }] })
  part('airfilter', L('Air filter', 'Filtru de aer'), engine, [['AF-2210', 'Norvane']], [[CLIO, 1, filters]], { price: 13 })
  part('cabinfilter', L('Cabin filter', 'Filtru de habitaclu'), engine, [['CF-0931', 'Norvane']], [[CLIO, 1, filters]], { state: 'wishlist', price: 11, carts: [{ vehicleId: CLIO, qty: 1 }], againQty: 1 })
  part('plugs', L('Spark plug', 'Bujie'), engine, [['SP-77E', 'Kestrel']], [[CLIO, 4, ignition]], { state: 'owned', amount: 1, unit: 'pcs', price: 6, where: shelf })
  part('coil', L('Ignition coil', 'Bobină de inducție'), engine, [['IC-3051', 'Kestrel']], [[CLIO, 4, ignition]], { price: 29 })
  part('keycell', L('Key battery CR2032', 'Baterie de cheie CR2032'), electrics, [['CR2032']], [[CLIO, 1], [VAN, 1]], { state: 'owned', amount: 3, unit: 'pcs', where: toolbox })
  part('bulb', L('Headlight bulb H7', 'Bec de far H7'), electrics, [['H7']], [[CLIO, 2]], { state: 'owned', amount: 1, unit: 'pcs', price: 6, where: L('Glovebox', 'Torpedou') })
  part('coolant', L('Coolant', 'Antigel'), fluids, [], [[CLIO, undefined]], { unit: 'L', state: 'owned', low: true, again: false, trackAmount: false, ownedDetail: L('A splash left', 'Un deget pe fund'), price: 12, where: shelf })
  part('vanoil', L('Engine oil 5W-30, diesel', 'Ulei de motor 5W-30, diesel'), fluids, [['DX-530', 'Norvane']], [[VAN, undefined, oilChange]], { unit: 'L', price: 46, packSize: 5 })
  part('vanfilter', L('Oil filter, van', 'Filtru de ulei, dubă'), fluids, [['OF-6620', 'Norvane']], [[VAN, 1, oilChange]], { state: 'owned', amount: 1, unit: 'pcs', price: 11, where: inVan })
  part('fuelfilter', L('Fuel filter', 'Filtru de motorină'), engine, [['FF-1187', 'Norvane']], [[VAN, 1, filters]], { price: 24 })
  part('exbolts', L('Exhaust bolts, M8', 'Șuruburi evacuare, M8'), engine, [['M8 × 40']], [[VAN, 3, L('Exhaust', 'Evacuare')]], { state: 'wishlist', high: true, price: 2, carts: [{ vehicleId: VAN, qty: 3 }], againQty: 3, ownedDetail: '3' })
  part('bikeoil', L('Engine oil 10W-40, bike', 'Ulei de motor 10W-40, moto'), bikeCat, [], [[BIKE, undefined, oilChange]], { unit: 'L', state: 'owned', amount: 4, price: 38, where: shelf })
  part('bikefilter', L('Oil filter, bike', 'Filtru de ulei, moto'), bikeCat, [['OF-0338', 'Norvane']], [[BIKE, 1, oilChange]], { price: 9 })
  part('chain', L('Chain and sprockets', 'Lanț și pinioane'), bikeCat, [['CK-520-17', 'Kestrel']], [[BIKE, 1, chainUse]], { price: 96 })
  part('chainlube', L('Chain lube', 'Spray pentru lanț'), bikeCat, [], [[BIKE, undefined, chainUse]], { state: 'owned', low: true, keepStocked: true, trackAmount: false, price: 10, where: shelf, part: undefined })
  bought('vanfilter', 124, 11, 1, VAN)
  bought('bikeoil', 44, 38, 4, BIKE)
  bought('bulb', 88, 12, 2, CLIO)

  // Things a project bought or still needs.
  material('ply', L('Plywood, 12 mm', 'Placaj, 12 mm'), diy, { amount: 3, unit: L('sheets', 'plăci'), where: inVan })
  material('insulation', L('Insulation roll', 'Rolă de izolație'), diy, { amount: 1, unit: 'pcs', where: inVan })
  material('runners', L('Drawer runners, pair', 'Glisiere sertar, pereche'), diy, { amount: 3, unit: 'pcs', where: inVan })
  material('timber', L('Timber, 95 × 45 mm', 'Grinzi, 95 × 45 mm'), diy, { amount: 5, unit: 'pcs', where: shed })
  material('battery', L('Leisure battery, 100 Ah', 'Baterie auxiliară, 100 Ah'), electrics, { state: 'wishlist', high: true, price: 95, notes: L('Has to fit under the bed: 24 cm high at most.', 'Trebuie să încapă sub pat: cel mult 24 cm înălțime.') })
  material('leds', L('LED strip, 12 V', 'Bandă LED, 12 V'), electrics, { state: 'wishlist', price: 16 })
  material('fuses', L('Fuse box, 6 way', 'Cutie de siguranțe, 6 căi'), electrics, { state: 'wishlist', price: 14 })
  material('fabric', L('Curtain fabric', 'Material pentru perdele'), diy, { state: 'wishlist' })
  item('jigsaw', L('Jigsaw', 'Fierăstrău pendular'), diy, { kind: 'tool', state: 'wishlist', high: true, price: 45, notes: L('Has to cut 18 mm ply.', 'Trebuie să taie placaj de 18 mm.') })
  item('stands', L('Axle stands, pair', 'Capre auto, pereche'), lifting, { kind: 'tool', state: 'wishlist', high: true, price: 32 })
  item('filterwrench', L('Oil filter wrench', 'Cheie filtru de ulei'), fluids, { kind: 'tool', state: 'wishlist', price: 9 })
  item('vice', L('Bench vice', 'Menghină de banc'), diy, { kind: 'tool', state: 'wishlist', price: 38 })
  material('grease', L('Copper grease', 'Vaselină cu cupru'), brakesCat, { state: 'wishlist', price: 6 })
  material('paintwhite', L('Touch-up paint, white', 'Vopsea de retuș, albă'), paint, { state: 'wishlist', high: true })
  material('converter', L('Rust converter', 'Convertor de rugină'), paint, { state: 'wishlist', price: 8 })
  material('paintgreen', L('Spray paint, dark green', 'Vopsea spray, verde închis'), paint, { state: 'wishlist', price: 14 })
  material('vent', L('Roof vent', 'Trapă de aerisire'), diy, { state: 'wishlist', price: 72 })
  item('washer-jet', L('Pressure washer', 'Aparat de spălat cu presiune'), cleaning, { kind: 'tool', state: 'wishlist', price: 119 })
  item('hoist', L('Engine hoist', 'Macara de motor'), lifting, { kind: 'tool', state: 'wishlist', notes: L('Only for a day. See if we can hire one.', 'Doar pentru o zi. Vezi dacă se poate închiria.') })
  item('light', L('Work light', 'Lampă de lucru'), safety, { kind: 'tool', state: 'wishlist', price: 24 })

  // ---------- Projects ----------
  /** Steps under their headings: '' = no heading. true = done, a text = its notes. */
  const stepsOf = (job: string, groups: [string, [string, boolean, string?][]][]): Pick<Job, 'steps' | 'stages'> => ({
    stages: groups.some(([name]) => name) ? groups.flatMap(([name], g) => (name ? [{ id: `${D}${job}-g${g}`, name }] : [])) : undefined,
    steps: groups.flatMap(([name, list], g) => list.map(([text, done, notes], i) => ({ id: `${D}${job}-${g}${i}`, text, done, notes, stageId: name ? `${D}${job}-g${g}` : undefined }))),
  })
  const needs = (id: string, qty = 1): JobPart => { const t = kit.get(id)!; return { id: `${D}need-${id}-${qty}`, name: t.name, itemId: t.id, qty, bought: false } }
  /** Bought for the project: the total that was paid, and how many days ago. `used` once the project is done. */
  const got = (id: string, qty: number, price: number, days: number, used?: number): JobPart => ({ ...needs(id, qty), bought: true, price, boughtAt: ago(days), buyId: `${D}buy-${id}-${days}`, buyQty: qty, used })
  const project = (id: string, title: string, vehicleId: string | undefined, status: Job['status'], created: number, changed: number, extra: Partial<Job> = {}): Job =>
    ({ id: D + id, title, vehicleId, status, steps: [], toolIds: [], createdAt: at(created), updatedAt: at(changed), ...extra, parts: (extra.parts ?? []).map((p) => ({ ...p, id: `${p.id}-${id}` })) })
  const finished = (days: number, reading: number): Partial<Job> => ({ startedAt: ago(days), doneAt: ago(days), doneReading: reading, wasStatus: 'In progress' })

  const oilTitle = L('Oil and filter change', 'Schimb de ulei și filtru')
  const oilSteps = (id: string, done: boolean) => stepsOf(id, [['', [[L('Warm the engine up', 'Încălzește motorul'), done], [L('Drain the old oil', 'Golește uleiul vechi'), done, L('17 mm. New washer every time.', 'Cheie de 17. Șaibă nouă de fiecare dată.')], [L('Fit the new filter', 'Montează filtrul nou'), done], [L('Fill up and check the level', 'Umple și verifică nivelul'), done]]]])
  const inJob = (jobId: string) => ({ jobId: D + jobId })

  const jobs: Job[] = [
    // Clio
    project('brakes', L('Front discs and pads', 'Discuri și plăcuțe față'), CLIO, 'In progress', 16, 1, {
      startedAt: ago(2), notes: L('The left side took two hours. Soak the bolts the night before.', 'Partea stângă a durat două ore. Dă cu degripant pe șuruburi cu o seară înainte.'),
      ...stepsOf('brakes', [
        [L('Left side', 'Partea stângă'), [[L('Take the caliper off', 'Dă jos etrierul'), true, L('Hang it up, not by the hose.', 'Agață-l, nu-l lăsa în furtun.')], [L('Swap the disc', 'Schimbă discul'), true], [L('Fit the new pads', 'Montează plăcuțele noi'), true]]],
        [L('Right side', 'Partea dreaptă'), [[L('Take the caliper off', 'Dă jos etrierul'), false], [L('Swap the disc', 'Schimbă discul'), false], [L('Fit the new pads', 'Montează plăcuțele noi'), false]]],
        [L('Finish', 'Final'), [[L('Tighten the wheel bolts', 'Strânge prezoanele'), false, L('110 Nm, still to check in the handbook.', '110 Nm, de verificat în manual.')], [L('Bed the brakes in', 'Rodează frânele'), false]]],
      ]),
      parts: [got('discs', 2, 62, 9), got('pads', 1, 27, 9), needs('stands'), needs('grease'), needs('torque'), needs('jack'), needs('cleaner')],
      log: [
        under('brakes-01', 2, { photoId: await photo('ph-brake1', 'brakeOld', 2, { ...inJob('brakes'), caption: L('Old disc, 1.5 mm lip', 'Disc vechi, prag de 1,5 mm'), marks: [{ kind: 'circle', color: yellow, cx: 330, cy: 250, r: 110, thick: 8 }, { kind: 'text', color: yellow, x: 130, y: 110, text: L('deep grooves', 'șanțuri adânci') }] }) }),
        under('brakes-01', 2, { photoId: await photo('ph-brake2', 'brakeNew', 1, { ...inJob('brakes'), caption: L('New disc and pads on', 'Disc și plăcuțe noi') }) }),
        under('brakes-01', 2, { text: L('The small screw in the disc was seized. Drilled it out.', 'Șurubul mic din disc era gripat. L-am dat cu burghiul.') }),
        under(undefined, 9, { url: 'https://example.com/front-brakes-step-by-step', text: L('Front brakes, step by step', 'Frâne față, pas cu pas') }),
      ] }),
    project('oil', oilTitle, CLIO, 'Planned', 10, 5, { againOf: D + 'oil1', ...oilSteps('oil', false), parts: [needs('oil', 4.5), needs('oilfilter'), needs('washer'), needs('filterwrench'), needs('pan'), needs('sockets')] }),
    project('dashcam', L('Fit a dash cam', 'Montează o cameră de bord'), CLIO, 'Idea', 48, 48, { notes: L('Wire it to the fuse box, not the lighter socket.', 'Legată la siguranțe, nu la brichetă.') }),
    project('headlight', L('Replace the headlight bulb', 'Schimbă becul de far'), CLIO, 'Done', 90, 87, { ...finished(87, 59680), ...stepsOf('headlight', [['', [[L('Take the cover off', 'Scoate capacul'), true], [L('Swap the bulb', 'Schimbă becul'), true, L('Do not touch the glass.', 'Nu atinge sticla.')]]]]), parts: [{ ...needs('bulb'), used: 1 }],
      log: [under('headlight-01', 87, { photoId: await photo('ph-headlight', 'headlight', 87, { ...inJob('headlight'), caption: L('New bulb in', 'Bec nou montat') }) })] }),
    project('oil2', oilTitle, CLIO, 'Done', 265, 261, { ...finished(261, 55880), againOf: D + 'oil1', ...oilSteps('oil2', true), parts: [got('oil', 4.5, 33, 262, 4.5), got('oilfilter', 1, 7.5, 262, 1)] }),
    project('oil1', oilTitle, CLIO, 'Done', YEARS, 405, { ...finished(405, 52790), ...oilSteps('oil1', true), parts: [got('oil', 4.5, 31, 406, 4.5), got('oilfilter', 1, 7, 406, 1)] }),
    project('battery-clio', L('New battery', 'Baterie nouă'), CLIO, 'Done', 96, 96, { doneAt: ago(96), doneReading: 59470, doneBy: 'Hillside Garage', shopCost: 118 }),
    // Trafic
    project('camper', L('Camper conversion', 'Transformare în rulotă'), VAN, 'In progress', 62, 2, {
      startedAt: ago(52), coverPhotoId: D + 'ph-camper4', notes: L('Everything comes out again in ten minutes. Budget is about £600.', 'Totul se scoate în zece minute. Buget de vreo 600.'),
      ...stepsOf('camper', [
        [L('Floor and walls', 'Podea și pereți'), [[L('Empty and clean the van', 'Golește și curăță duba'), true], [L('Lay the floor', 'Montează podeaua'), true], [L('Insulate the sides', 'Izolează pereții'), true], [L('Line the walls', 'Plachează pereții'), true]]],
        [L('Bed and storage', 'Pat și depozitare'), [[L('Build the bed frame', 'Construiește cadrul patului'), true], [L('Make the drawers', 'Fă sertarele'), false, L('Three, on runners. Leave 3 mm on each side.', 'Trei, pe glisiere. Lasă 3 mm pe fiecare parte.')], [L('Cut the mattress to size', 'Taie salteaua la măsură'), false], [L('Hang the curtains', 'Pune perdelele'), false]]],
        [L('Power and lights', 'Curent și lumini'), [[L('Find a place for the battery', 'Găsește un loc pentru baterie'), false], [L('Fit the battery and fuse box', 'Montează bateria și siguranțele'), false], [L('Wire the lights', 'Leagă luminile'), false]]],
      ]),
      parts: [got('ply', 3, 114, 47), got('insulation', 1, 48, 41), got('runners', 3, 42, 12), got('sander', 1, 49, 30), needs('jigsaw'), needs('battery'), needs('leds'), needs('fuses'), needs('screws', 200), needs('fabric'), needs('drill'), needs('meter')],
      log: [
        under('camper-00', 52, { photoId: await photo('ph-camper0', 'van0', 52, { ...inJob('camper'), caption: L('Empty at last', 'În sfârșit goală') }) }),
        under('camper-01', 45, { photoId: await photo('ph-camper1', 'van1', 45, { ...inJob('camper'), caption: L('Floor down', 'Podeaua e pusă') }) }),
        under('camper-03', 33, { photoId: await photo('ph-camper2', 'van2', 33, { ...inJob('camper'), caption: L('Walls lined', 'Pereții placați') }) }),
        under('camper-10', 21, { photoId: await sketch('ph-bed', 'camper', L('Bed frame', 'Cadrul patului'), 21, squares(40, 10), [{ kind: 'box', color: yellow, x: 80, y: 280, w: 720, h: 480 }, { kind: 'line', color: white, x1: 320, y1: 280, x2: 320, y2: 760 }, { kind: 'line', color: white, x1: 560, y1: 280, x2: 560, y2: 760 }, { kind: 'text', color: blue, x: 120, y: 860, text: L('45 mm timber', 'lemn de 45 mm') }]) }),
        under('camper-10', 14, { photoId: await photo('ph-camper3', 'van3', 14, { ...inJob('camper'), caption: L('Bed frame in', 'Cadrul e montat'), marks: [{ kind: 'measure', color: blue, x1: 226, y1: 340, x2: 974, y2: 340, label: '1850 mm' }, { kind: 'arrow', color: yellow, x1: 850, y1: 190, x2: 790, y2: 470 }, { kind: 'text', color: yellow, x: 600, y: 170, text: L('needs a brace', 'o traversă aici') }] }) }),
        under('camper-11', 8, { photoId: await sketch('ph-drawers', 'camper', L('Drawers', 'Sertare'), 8, squares(40, 5, 'dots'), [{ kind: 'box', color: blue, x: 120, y: 320, w: 640, h: 400 }, { kind: 'line', color: blue, x1: 440, y1: 320, x2: 440, y2: 720 }, { kind: 'pen', color: white, points: [200, 420, 230, 440, 270, 445, 310, 438, 330, 420] }, { kind: 'pen', color: white, points: [540, 420, 570, 440, 610, 445, 650, 438, 670, 420] }]) }),
        under('camper-11', 2, { photoId: await photo('ph-camper4', 'van4', 2, { ...inJob('camper'), caption: L('Trying it all in place', 'Probă cu totul la loc') }) }),
        under('camper-11', 2, { text: L('The middle drawer sticks. Move its runner down 3 mm.', 'Sertarul din mijloc se blochează. Coboară glisiera cu 3 mm.') }),
        under('camper-11', 11, { url: 'https://example.com/van-bed-with-drawers', text: L('Van bed with drawers', 'Pat de dubă cu sertare') }),
        under(undefined, 58, { url: 'https://example.com/small-van-layouts', text: L('Layouts for small vans', 'Amenajări pentru dube mici') }),
        under(undefined, 3, { text: L('Sam has a swivel seat we could have for £60.', 'Sam are un scaun rotativ pe care ni-l dă cu 60.') }),
      ] }),
    project('rust', L('Rust on the rear wheel arch', 'Rugină la aripa din spate'), VAN, 'Paused', 34, 11, {
      startedAt: ago(19), pausedAt: ago(11), pausedReason: L('Needs a dry weekend', 'Trebuie un weekend fără ploaie'), askAt: addDays(day, 9), wasStatus: 'In progress',
      ...stepsOf('rust', [
        [L('Sand', 'Șlefuire'), [[L('Mask off the arch', 'Maschează aripa'), true], [L('Sand back to bare metal', 'Șlefuiește până la metal'), true]]],
        [L('Prime', 'Grunduire'), [[L('Brush on the rust converter', 'Dă cu convertor de rugină'), false], [L('Two coats of primer', 'Două straturi de grund'), false, L('Thin coats, ten minutes between them.', 'Straturi subțiri, la zece minute unul de altul.')]]],
        [L('Paint', 'Vopsire'), [[L('Two coats of white', 'Două straturi de alb'), false], [L('Lacquer', 'Lac'), false]]],
      ]),
      parts: [got('primer', 1, 11, 22), needs('converter'), needs('paintwhite'), needs('discs-sand', 6), needs('tape')],
      log: [
        under('rust-01', 19, { photoId: await photo('ph-rust1', 'rust', 19, { ...inJob('rust'), caption: L('Before', 'Înainte'), marks: [{ kind: 'arrow', color: yellow, x1: 540, y1: 130, x2: 800, y2: 310 }, { kind: 'text', color: yellow, x: 360, y: 110, text: L('a hole, 20 mm', 'gaură, 20 mm') }] }) }),
        under('rust-01', 12, { photoId: await photo('ph-rust2', 'bareMetal', 12, { ...inJob('rust'), caption: L('Back to bare metal', 'Până la metal') }) }),
      ] }),
    project('vent', L('Fit a roof vent', 'Montează o trapă de aerisire'), VAN, 'Planned', 26, 13, { ...stepsOf('vent', [['', [[L('Mark the hole from inside', 'Trasează gaura din interior'), false], [L('Cut the roof', 'Taie plafonul'), false, L('Measure three times.', 'Măsoară de trei ori.')], [L('Seal and screw it down', 'Etanșează și prinde în șuruburi'), false]]]]), parts: [needs('vent'), needs('jigsaw')] }),
    project('shocks', L('Rear shocks replaced', 'Amortizoare spate înlocuite'), VAN, 'Done', 226, 226, { doneAt: ago(226), doneReading: 113700, doneBy: 'Hillside Garage', shopCost: 286 }),
    project('radio', L('New radio and rear speakers', 'Radio nou și boxe spate'), VAN, 'Done', 172, 158, { ...finished(158, 115400), ...stepsOf('radio', [['', [[L('Take the old one out', 'Scoate-l pe cel vechi'), true], [L('Run the speaker wires', 'Trage firele la boxe'), true], [L('Fit and test', 'Montează și testează'), true]]]]), parts: [{ id: D + 'radio-line', name: L('Radio and speakers', 'Radio și boxe'), price: 84, bought: true, boughtAt: ago(165), used: 1 }] }),
    // Street Twin
    project('panels', L('Repair the side panels', 'Repară carenele laterale'), BIKE, 'Paused', 66, 15, {
      startedAt: ago(38), pausedAt: ago(15), pausedReason: L('Waiting for the paint', 'Aștept vopseaua'), askAt: addDays(day, 5), wasStatus: 'In progress',
      ...stepsOf('panels', [['', [[L('Take the panels off', 'Dă jos carenele'), true, L('Three bolts and a clip at the back.', 'Trei șuruburi și o clemă în spate.')], [L('Glue and fill the cracks', 'Lipește și chituiește crăpăturile'), true], [L('Sand smooth', 'Șlefuiește fin'), true], [L('Prime', 'Grunduiește'), false], [L('Paint, three coats', 'Vopsește, trei straturi'), false], [L('Put them back on', 'Pune-le la loc'), false]]]]),
      parts: [needs('paintgreen', 2), needs('primer'), needs('filler'), needs('sander')],
      log: [
        under('panels-01', 36, { photoId: await photo('ph-panel1', 'panelCracked', 36, { ...inJob('panels'), caption: L('Left panel, cracked', 'Carena stângă, crăpată'), marks: [{ kind: 'circle', color: red, cx: 645, cy: 440, r: 175, thick: 8 }] }) }),
        under('panels-02', 17, { photoId: await photo('ph-panel2', 'panelSanded', 17, { ...inJob('panels'), caption: L('Filled and sanded', 'Chituită și șlefuită') }) }),
      ] }),
    project('grips', L('Fit heated grips', 'Montează mânere încălzite'), BIKE, 'Idea', 80, 80),
    project('chainjob', L('New chain and sprockets', 'Lanț și pinioane noi'), BIKE, 'Done', 95, 86, { ...finished(86, 9120), ...stepsOf('chainjob', [['', [[L('Swap the sprockets', 'Schimbă pinioanele'), true], [L('Fit the chain and set the slack', 'Montează lanțul și reglează jocul'), true]]]]), parts: [got('chain', 1, 96, 93, 1)] }),
    // Not for a vehicle
    project('bench', L('Build a workbench', 'Construiește un banc de lucru'), undefined, 'In progress', 40, 4, {
      startedAt: ago(24), notes: L('1.8 m wide, 90 cm high, solid enough for the vice.', '1,8 m lățime, 90 cm înălțime, destul de solid pentru menghină.'),
      ...stepsOf('bench', [['', [[L('Cut the timber', 'Taie grinzile'), true], [L('Build the frame', 'Construiește cadrul'), true], [L('Cut and fit the top', 'Taie și montează blatul'), false], [L('Sand and oil it', 'Șlefuiește și dă cu ulei'), false], [L('Bolt the vice on', 'Prinde menghina'), false]]]]),
      parts: [got('timber', 5, 52, 27), needs('jigsaw'), needs('vice'), needs('drill'), needs('clamps', 4)],
      log: [
        under('bench-00', 39, { photoId: await sketch('ph-benchplan', 'bench', L('Workbench', 'Banc de lucru'), 39, squares(40, 10), [{ kind: 'box', color: yellow, x: 80, y: 400, w: 720, h: 40 }, { kind: 'line', color: yellow, x1: 120, y1: 440, x2: 120, y2: 760 }, { kind: 'line', color: yellow, x1: 760, y1: 440, x2: 760, y2: 760 }, { kind: 'line', color: white, x1: 120, y1: 680, x2: 760, y2: 680 }]) }),
        under('bench-01', 4, { photoId: await photo('ph-bench', 'benchFrame', 4, { ...inJob('bench'), caption: L('Frame is standing', 'Cadrul stă în picioare') }) }),
      ] }),
    project('wall', L('Hooks for the tool wall', 'Cârlige pentru peretele cu scule'), undefined, 'Idea', 21, 21),
    // Quick notes
    project('note1', L('Get a price for two rear tyres', 'Cere preț pentru două anvelope spate'), CLIO, 'Idea', 1, 1, { quick: true }),
    project('note2', L('Neighbour is giving away a roof box', 'Vecinul dă o cutie de plafon'), VAN, 'Idea', 4, 4, { quick: true }),
    project('note3', L('Take the old oil to the tip', 'Du uleiul vechi la reciclare'), undefined, 'Idea', 9, 9, { quick: true }),
  ]

  // ---------- Issues ----------
  const issue = (id: string, vehicleId: string, text: string, when: Flag['when'], days: number, extra: Partial<Flag> = {}): Flag => ({ id: `${D}issue-${id}`, vehicleId, text, when, createdAt: at(days), updatedAt: at(days), ...extra })
  const flags: Flag[] = [
    issue('squeal', CLIO, L('Squeals when braking', 'Scârțâie la frânare'), 'soon', 18, inJob('brakes')),   // became the brakes project
    issue('tyre', CLIO, L('Rear left tyre wears on the inside', 'Anvelopa stânga spate se uzează la interior'), 'next', 31),
    issue('scratch', CLIO, L('Scratch on the driver\'s door', 'Zgârietură pe ușa șoferului'), 'someday', 74, { photoId: await photo('ph-scratch', 'scratch', 74) }),
    issue('plate', CLIO, L('Number plate light is out', 'Nu merge lumina de la număr'), 'next', 55, { sortedAt: at(47), fixedReading: 60560 }),
    issue('bolt', VAN, L('Exhaust bolt is about to snap', 'Șurubul de la evacuare stă să se rupă'), 'soon', 13, { photoId: await photo('ph-bolt', 'bolt', 13, { marks: [{ kind: 'circle', color: yellow, cx: 600, cy: 400, r: 185, thick: 9 }] }) }),
    issue('door', VAN, L('Sliding door sticks halfway', 'Ușa culisantă se blochează la jumătate'), 'next', 29),
    issue('mirror', VAN, L('Left mirror rattles', 'Oglinda stângă vibrează'), 'someday', 140, { sortedAt: at(101), fixedReading: 116800 }),
    issue('wiper', DUSTER, L('Rear wiper leaves streaks', 'Ștergătorul din spate lasă dungi'), 'next', 12),
  ]

  // ---------- Reminders ----------
  const reminder = (id: string, vehicleId: string, kind: Reminder['kind'], title: string, extra: Partial<Reminder>): Reminder => ({ id: `${D}rem-${id}`, vehicleId, kind, title, remindDays: kind === 'service' ? 14 : 30, createdAt: at(YEARS), updatedAt: at(30), ...extra })
  /** MOT, tax or insurance that ends on `end`, and the last time it was paid for. */
  const yearly = (id: string, vehicleId: string, kind: 'mot' | 'tax' | 'insurance', end: string, cost?: number, extra: Partial<Reminder> = {}) =>
    reminder(`${id}-${kind}`, vehicleId, kind, { mot: L('MOT', 'ITP'), tax: L('Tax', 'Taxă'), insurance: L('Insurance', 'Asigurare') }[kind], { dueDate: end, everyMonths: 12, ...(cost != null ? { history: [{ at: addMonths(end, -12), cost, newDate: end }] } : {}), ...extra })
  /** Something that comes round again, with every time it was done: [days ago, reading, cost, project]. */
  const every = (id: string, vehicleId: string, title: string, miles: number | undefined, months: number | undefined, times: [number, number | undefined, number?, string?][], kind: 'service' | 'other' = 'service'): Reminder =>
    reminder(id, vehicleId, kind, title, { every: miles, everyMonths: months, lastDoneAt: times.length ? ago(times.at(-1)![0]) : undefined, lastDoneReading: times.at(-1)?.[1], history: times.map(([days, reading, cost, job]) => ({ at: ago(days), reading, cost, jobId: job && D + job })) })
  const reminders: Reminder[] = [
    yearly('clio', CLIO, 'mot', addDays(day, 12), 54.85), yearly('clio', CLIO, 'tax', addMonths(day, 5), 195), yearly('clio', CLIO, 'insurance', addMonths(day, 8), undefined, { payment: 'monthly', amount: 34, createdAt: at(120) }),
    every('clio-oil', CLIO, oilChange, 6000, 12, [[405, 52790, undefined, 'oil1'], [261, 55880, undefined, 'oil2']]),
    every('clio-pressure', CLIO, L('Tyre pressures', 'Presiune în anvelope'), undefined, 1, [[34, undefined]], 'other'),
    every('clio-cabin', CLIO, L('Cabin filter', 'Filtru de habitaclu'), 12000, 12, [[290, 55240, 11]]),
    every('clio-belt', CLIO, L('Timing belt', 'Distribuție'), 72000, 72, [[152, 58260, 365]]),
    every('clio-fluid', CLIO, L('Brake fluid', 'Lichid de frână'), undefined, 24, [[410, 52700, 48]]),
    reminder('clio-miles', CLIO, 'mileage', L('Update the mileage', 'Actualizează kilometrajul'), { everyDays: 14, remindDays: 0 }),
    reminder('clio-aircon', CLIO, 'other', L('Air con regas', 'Încărcare aer condiționat'), { everyMonths: 24, off: true }),
    yearly('van', VAN, 'mot', addMonths(day, 4), 54.85), yearly('van', VAN, 'tax', addDays(day, 20), 335), yearly('van', VAN, 'insurance', addMonths(day, 3), undefined, { payment: 'monthly', amount: 46, createdAt: at(270) }),
    every('van-oil', VAN, oilChange, 10000, 12, [[120, 116400, 58]]),
    every('van-rails', VAN, L('Grease the door rails', 'Unge șinele ușii'), undefined, 6, [[150, undefined]], 'other'),
    reminder('van-belt', VAN, 'service', L('Timing belt', 'Distribuție'), { every: 90000, everyMonths: 60 }),   // nobody knows when it was last done
    yearly('bike', BIKE, 'mot', addMonths(day, 2), 29.65), yearly('bike', BIKE, 'insurance', addMonths(day, 7), undefined, { payment: 'monthly', amount: 19, createdAt: at(150) }),
    every('bike-oil', BIKE, oilChange, 6000, 12, [[128, 8880, 42]]),
    every('bike-chain', BIKE, L('Clean and lube the chain', 'Curăță și unge lanțul'), 500, undefined, [[60, 9190]]),
    yearly('duster', DUSTER, 'mot', ago(4), 42), yearly('duster', DUSTER, 'insurance', addMonths(day, 2), 210),
    every('duster-oil', DUSTER, oilChange, 15000, 12, [[110, 137600, 115]]),
  ]

  // ---------- Costs of their own ----------
  spend('breakdown', 143, 68, 'Bills', L('Breakdown cover', 'Asistență rutieră'))
  spend('puncture', 199, 22, 'Garage work', L('Puncture repair', 'Reparație pană'), { vehicleId: CLIO })
  spend('wipers', 36, 19, 'Parts', L('Wiper blades', 'Lame de ștergător'), { vehicleId: CLIO })
  spend('wash', 71, 14, 'Bills', L('Car wash', 'Spălătorie'), { vehicleId: CLIO })
  spend('tyres-van', 308, 236, 'Parts', L('Two front tyres', 'Două anvelope față'), { vehicleId: VAN })
  spend('tyres-duster', 63, 284, 'Parts', L('Four tyres', 'Patru anvelope'), { vehicleId: DUSTER })
  spend('gear', 224, 58, 'Parts', L('Brake lever and mirror', 'Manetă și oglindă'), { vehicleId: BIKE })

  // ---------- Specifications (Clio) ----------
  const spec = (order: number, group: string, name: string, value: string, extra: Partial<SpecRow>): SpecRow => ({ id: `${D}spec-${order}`, vehicleId: CLIO, group, item: name, value, confirmed: false, order, createdAt: at(200), updatedAt: at(200), ...extra })
  const specRows: SpecRow[] = [
    spec(1, 'Oil', L('Drain plug', 'Bușon de golire'), '20 Nm', { confirmed: true, ...book(2) }),
    spec(2, 'Oil', L('Oil filter', 'Filtru de ulei'), L('3/4 turn by hand', '3/4 tură, cu mâna'), { confirmed: true, ...book(2) }),
    spec(3, 'Torque', L('Caliper bolts', 'Șuruburi etrier'), '27 Nm', { confirmed: true, ...book(3) }),
    spec(4, 'Torque', L('Caliper bracket', 'Suport etrier'), '105 Nm', { confirmed: true, ...book(3) }),
    spec(5, 'Torque', L('Spark plugs', 'Bujii'), '', {}),            // to look up: it is on page 3 of the handbook
    spec(6, 'Brakes', L('Front disc, thinnest', 'Disc față, minim'), '19.8 mm', { source: L('Stamped on the disc', 'Ștanțat pe disc'), confirmed: true }),
    spec(7, 'Brakes', L('Front pads, thinnest', 'Plăcuțe față, minim'), '', {}),
    spec(8, 'Fluids', L('Coolant', 'Antigel'), L('5.5 L, type D', '5,5 L, tip D'), { source: L('A forum post', 'O postare pe forum') }),
    spec(9, 'Fluids', L('Brake fluid', 'Lichid de frână'), 'DOT 4', { source: L('On the cap', 'Pe capac'), confirmed: true }),
    spec(10, L('Bulbs', 'Becuri'), L('Headlight', 'Far'), 'H7', { confirmed: true, ...book(4) }),
    spec(11, L('Bulbs', 'Becuri'), L('Indicator', 'Semnalizare'), 'PY21W', { confirmed: true, ...book(4) }),
  ]
  const pdf = handbook([
    { title: L('Clio handbook', 'Manual Clio'), lines: [[L('Made up for the demo.', 'Inventat pentru demo.')], [L('Do not use these figures on a real car.', 'Nu folosi valorile pe o masina reala.')]] },
    { title: L('Engine oil', 'Ulei de motor'), lines: [[L('Grade', 'Tip'), '5W-40'], [L('Standard', 'Standard'), 'RN 0710'], [L('Amount with filter', 'Cantitate cu filtru'), '4.5 L'], [L('Drain plug', 'Buson de golire'), '20 Nm'], [L('Oil filter', 'Filtru de ulei'), L('3/4 turn by hand', '3/4 tura, cu mana')]] },
    { title: L('Tightening torques', 'Cupluri de strangere'), lines: [[L('Wheel bolts', 'Prezoane'), '110 Nm'], [L('Caliper bolts', 'Suruburi etrier'), '27 Nm'], [L('Caliper bracket', 'Suport etrier'), '105 Nm'], [L('Spark plugs', 'Bujii'), '23 Nm']] },
    { title: L('Bulbs', 'Becuri'), lines: [[L('Headlight', 'Far'), 'H7'], [L('Indicator', 'Semnalizare'), 'PY21W'], [L('Number plate', 'Numar'), 'W5W']] },
  ])
  const manuals: Manual[] = [{ id: D + 'manual', vehicleId: CLIO, name: L('Clio handbook', 'Manual Clio'), blob: pdf, size: pdf.size, createdAt: at(200) }]

  const settings = [
    { key: VERSION_KEY, value: DEMO_VERSION },
    { key: 'kit.places', value: [toolbox, shelf, wall, shed, inVan] },
    { key: 'budgets', value: { all: { amount: 250, per: 'month' }, vehicles: { [CLIO]: { amount: 1300, per: 'year' }, [VAN]: { amount: 2400, per: 'year' }, [BIKE]: { amount: 900, per: 'year' } } } },
    { key: 'rates', value: { rates: { EUR: 1, GBP: 0.85, RON: 5 }, editedAt: at(30) } },
  ]

  await db.transaction('rw', db.tables, async () => {
    await db.categories.bulkAdd(added)
    await db.photos.bulkAdd(photos)
    await db.vehicles.bulkAdd(vehicles)
    await db.mileage.bulkAdd(mileage)
    await db.tools.bulkAdd([...kit.values()])
    await db.jobs.bulkAdd(jobs)
    await db.flags.bulkAdd(flags)
    await db.reminders.bulkAdd(reminders)
    await db.spends.bulkAdd(spends)
    await db.specRows.bulkAdd(specRows)
    await db.manuals.bulkAdd(manuals)
    await db.settings.bulkPut(settings)
  })
}
