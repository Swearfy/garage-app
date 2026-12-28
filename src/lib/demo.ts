import { db, now, type Category, type Job, type MileageEntry, type Photo, type Tool, type Vehicle, type ExtraSpend, type Flag } from '../db'
import { addDays, addMonths, todayDay, type Reminder } from './reminders'
import { blankPage } from './jobLog'
import type { Manual, SpecRow } from './specSheet'
import { lang } from '../i18n'

/**
 * Demo data (remade 26 Dec: camper job with ordered step photos, grid sketches and a laid-out board).
 * Rule: remake it at every major change and bump DEMO_VERSION. Made-up vehicles, jobs, Kit, reminders, photos and
 * spending so every screen shows something. Dates are relative to today, spread over about 8 months, so it never goes stale.
 * Only ever loaded into the separate demo database (see demoMode.ts), never into real data.
 * Nothing here comes from the owner's own notes (those live only in the gitignored src/personal/).
 * Names are English or Romanian, picked once from the app language (not via en.ts: demo text isn't UI text).
 */
const D = 'demo-'
const L = (en: string, ro: string) => (lang === 'ro' ? ro : en)

export async function hasDemo(): Promise<boolean> {
  return (await db.vehicles.where('id').startsWith(D).count()) > 0
}

// ---- made-up pictures, drawn on a canvas (no real photos) ----
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void
async function picture(draw: Draw, w = 1200, h = 800): Promise<{ blob: Blob; width: number; height: number }> {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!
  draw(g, w, h)
  const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.82))
  return { blob, width: w, height: h }
}
const sky = (g: CanvasRenderingContext2D, w: number, h: number, top: string, bottom: string, ground: string, horizon = 0.72) => {
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, top); s.addColorStop(1, bottom)
  g.fillStyle = s; g.fillRect(0, 0, w, h)
  g.fillStyle = ground; g.fillRect(0, h * horizon, w, h * (1 - horizon))
}
const wheel = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  g.fillStyle = '#1b1b1f'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#9aa0a8'; g.beginPath(); g.arc(x, y, r * 0.5, 0, Math.PI * 2); g.fill()
}
const round = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill()
}
// Vehicle pictures are 3 to 2 like the cards, with the vehicle in the upper two thirds: words cover the bottom.
const carPic: Draw = (g, w, h) => {
  sky(g, w, h, '#7fa7c9', '#d9e4ec', '#5b5f63', 0.6)
  g.fillStyle = '#b3262d'; round(g, 230, 260, 740, 170, 60); round(g, 380, 150, 400, 150, 70)
  g.fillStyle = '#c9dbe6'; round(g, 420, 175, 150, 95, 20); round(g, 590, 175, 160, 95, 20)
  wheel(g, 400, 440, 75); wheel(g, 800, 440, 75)
}
const vanPic: Draw = (g, w, h) => {
  sky(g, w, h, '#a9b7c2', '#e8ecef', '#4d5054', 0.6)
  g.fillStyle = '#e9e9e6'; round(g, 170, 130, 820, 300, 40)
  g.fillStyle = '#e9e9e6'; round(g, 860, 210, 200, 220, 50)
  g.fillStyle = '#26323b'; round(g, 900, 230, 120, 90, 18)
  g.fillStyle = '#c94f2c'; g.fillRect(170, 320, 890, 24)
  wheel(g, 330, 440, 72); wheel(g, 880, 440, 72)
}
const bikePic: Draw = (g, w, h) => {
  sky(g, w, h, '#93b08f', '#e3ead9', '#56584f', 0.6)
  wheel(g, 370, 395, 110); wheel(g, 830, 395, 110)
  g.strokeStyle = '#2b2d33'; g.lineWidth = 30; g.lineCap = 'round'
  for (const [a, b, c, d] of [[370, 395, 540, 270], [540, 270, 760, 250], [830, 395, 740, 190], [540, 270, 640, 400], [640, 400, 760, 250], [370, 395, 640, 400], [740, 190, 690, 160]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke() }
  g.fillStyle = '#2f6f5e'; round(g, 570, 190, 190, 90, 40)                     // tank
  g.fillStyle = '#1b1b1f'; round(g, 400, 215, 190, 48, 22)                     // seat
  g.fillStyle = '#9aa0a8'; round(g, 560, 310, 150, 80, 24)                     // engine
  g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(775, 195, 30, 0, Math.PI * 2); g.fill()
}
const workPic = (tone: string, marks: boolean): Draw => (g, w, h) => {
  const s = g.createLinearGradient(0, 0, w, h); s.addColorStop(0, '#3a3530'); s.addColorStop(1, '#1f1c19')
  g.fillStyle = s; g.fillRect(0, 0, w, h)
  g.fillStyle = tone; g.beginPath(); g.ellipse(w * 0.5, h * 0.55, w * 0.36, h * 0.3, 0, 0, Math.PI * 2); g.fill()
  if (marks) { g.fillStyle = '#7a4a22'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(w * 0.38 + (i * 37) % 300, h * 0.45 + (i * 53) % 180, 6 + (i % 5) * 3, 0, Math.PI * 2); g.fill() } }
  g.fillStyle = '#121212'; g.beginPath(); g.arc(w * 0.5, h * 0.55, h * 0.12, 0, Math.PI * 2); g.fill()
}
const bulbPic: Draw = (g, w, h) => {
  g.fillStyle = '#16181c'; g.fillRect(0, 0, w, h)
  const s = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, 420); s.addColorStop(0, '#fff6d8'); s.addColorStop(1, 'rgba(255,240,200,0)')
  g.fillStyle = s; g.fillRect(0, 0, w, h)
  g.fillStyle = '#4a4f57'; round(g, 260, 250, 680, 300, 120)
  g.fillStyle = '#fffbea'; g.beginPath(); g.arc(w / 2, h / 2, 110, 0, Math.PI * 2); g.fill()
}

const boltPic: Draw = (g, w, h) => {
  g.fillStyle = '#3B3F45'; g.fillRect(0, 0, w, h)
  g.fillStyle = '#565C64'; g.fillRect(0, h * 0.58, w, h * 0.16)
  g.fillStyle = '#9A7A5E'; g.beginPath()
  for (let i = 0; i < 6; i++) g.lineTo(600 + 170 * Math.cos((i * Math.PI) / 3), 370 + 150 * Math.sin((i * Math.PI) / 3))
  g.closePath(); g.fill()
  g.strokeStyle = '#5E4532'; g.lineWidth = 28; g.beginPath(); g.moveTo(530, 310); g.lineTo(670, 430); g.stroke()
}

/** Bump this whenever the demo data is remade (user rule 26 Dec: remake it at every major change). */
export const DEMO_VERSION = 13
const VERSION_KEY = 'demo.version'
/** True when this browser still holds an older demo. It isn't replaced by itself: you may have tried things in it. */
export const demoIsOld = async () => (await hasDemo()) && ((await db.settings.get(VERSION_KEY))?.value ?? 1) !== DEMO_VERSION

/** A small made-up manual, so the reader has something to open. Plain letters only: these built-in PDF fonts have no Romanian ones. */
function manualPdf(pages: { title: string; lines: [string, string?][] }[]): Blob {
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

/** The back of a van, doors open, at each stage of a camper build (0 empty, 1 floor, 2 lined, 3 bed frame, 4 finished). */
const camperPic = (stage: 0 | 1 | 2 | 3 | 4): Draw => (g, w, h) => {
  sky(g, w, h, '#8fa9ba', '#dfe7ea', '#565a5d')
  g.fillStyle = '#eceae4'; round(g, 90, 60, 1020, 640, 50)                     // body
  g.fillStyle = stage >= 2 ? '#c9a06c' : '#8d9296'; round(g, 200, 120, 800, 500, 30)   // walls
  if (stage >= 2) { g.fillStyle = '#a9814f'; for (let y = 180; y < 480; y += 60) g.fillRect(200, y, 800, 4) }
  else { g.fillStyle = '#6f7478'; for (let x = 300; x < 1000; x += 150) g.fillRect(x, 130, 22, 360) }
  g.fillStyle = stage >= 1 ? '#7b5a3a' : '#4a4e51'
  g.beginPath(); g.moveTo(330, 480); g.lineTo(870, 480); g.lineTo(1000, 620); g.lineTo(200, 620); g.closePath(); g.fill()
  if (stage >= 3) {
    g.fillStyle = '#e0c193'; g.fillRect(230, 380, 740, 26); for (const x of [240, 470, 700, 935]) g.fillRect(x, 400, 26, 200)
  }
  if (stage === 4) {
    g.fillStyle = '#31506b'; round(g, 230, 320, 740, 70, 24); g.fillStyle = '#f1ece1'; round(g, 250, 290, 190, 50, 18); round(g, 760, 290, 190, 50, 18)
    g.fillStyle = '#d5b283'; g.fillRect(270, 420, 190, 170); g.fillRect(505, 420, 190, 170); g.fillRect(735, 420, 190, 170)
    g.fillStyle = '#3a2c1d'; for (const x of [345, 580, 810]) g.fillRect(x, 445, 40, 10)
    g.fillStyle = '#ffe9a8'; for (let x = 290; x < 960; x += 110) { g.beginPath(); g.arc(x, 150, 12, 0, Math.PI * 2); g.fill() }
  }
  g.fillStyle = '#d9d6ce'; g.fillRect(40, 60, 70, 620); g.fillRect(1090, 60, 70, 620)      // open doors
  g.fillStyle = '#b3262d'; g.fillRect(100, 560, 40, 90); g.fillRect(1060, 560, 40, 90)     // lights
}

export async function loadDemo(): Promise<void> {
  if (await hasDemo()) return
  const t = now(), day = todayDay()
  const ago = (days: number) => addDays(day, -days)                     // YYYY-MM-DD
  const at = (days: number) => `${ago(days)}T10:00:00.000Z`             // ISO time
  const cat = async (name: string) => {
    const found = (await db.categories.toArray()).find((c) => c.name === name)
    if (found) return found.id
    const c: Category = { id: D + 'cat-' + name, name, order: 99 }
    await db.categories.add(c); return c.id
  }
  const [hand, fluids, lifting] = [await cat('Hand tools'), await cat('Servicing and fluids'), await cat('Lifting and holding')]
  const [diy, electrics, stock] = [await cat('Drilling cutting and DIY'), await cat('Electrics'), await cat('Consumables to keep stocked')]
  const body = await cat(L('Bodywork', 'Caroserie'))   // a category the user added

  // ---- photos ----
  const photo = async (id: string, draw: Draw, extra: Partial<Photo> = {}): Promise<Photo> => ({ id: D + id, ...(await picture(draw)), createdAt: t, ...extra })
  const photos: Photo[] = [
    await photo('ph-fiesta', carPic),
    await photo('ph-van', vanPic),
    await photo('ph-bike', bikePic),
    await photo('ph-rust1', workPic('#8c7a6a', true), { jobId: D + 'rust', createdAt: at(9), caption: L('Rust bubbling under the paint', 'Rugină sub vopsea'),
      marks: [{ kind: 'circle', color: '#ff5a4f', cx: 520, cy: 420, r: 150 }, { kind: 'arrow', color: '#ffd166', x1: 980, y1: 160, x2: 700, y2: 360 },
        { kind: 'measure', color: '#7fd1ff', x1: 380, y1: 640, x2: 760, y2: 640, label: '95 mm' }] }),
    await photo('ph-rust2', workPic('#9a9a96', false), { jobId: D + 'rust', createdAt: at(4), caption: L('Sanded back to bare metal', 'Șlefuit până la metal') }),
    { id: D + 'ph-sketch', blob: await blankPage(), width: 1200, height: 900, jobId: D + 'rust', sketch: true, createdAt: at(3),
      marks: [{ kind: 'pen', color: '#ffffff', points: [200, 600, 320, 420, 560, 360, 820, 400, 980, 600] },
        { kind: 'measure', color: '#7fd1ff', x1: 200, y1: 680, x2: 980, y2: 680, label: '310 mm' },
        { kind: 'text', color: '#ffd166', x: 430, y: 300, text: L('patch panel', 'petic') }] },
    // Camper build: several photos and grid sketches under one step, in the order they were taken.
    await photo('ph-c0', camperPic(0), { jobId: D + 'camper', createdAt: at(34), caption: L('Empty van', 'Duba goală') }),
    await photo('ph-c1', camperPic(1), { jobId: D + 'camper', createdAt: at(27), caption: L('Floor down', 'Podea pusă') }),
    await photo('ph-c2', camperPic(2), { jobId: D + 'camper', createdAt: at(19), caption: L('Walls lined', 'Pereți placați') }),
    await photo('ph-c3', camperPic(3), { jobId: D + 'camper', createdAt: at(6), caption: L('Bed frame in', 'Cadrul patului'),
      marks: [{ kind: 'measure', color: '#7fd1ff', x1: 230, y1: 350, x2: 970, y2: 350, label: '1850 mm' }, { kind: 'arrow', color: '#FFD54A', x1: 640, y1: 200, x2: 490, y2: 390 }, { kind: 'text', color: '#FFD54A', x: 560, y: 180, text: L('add a brace', 'adaugă o traversă') }] }),
    await photo('ph-c4', camperPic(4), { jobId: D + 'camper', createdAt: at(2), caption: L('Trying the drawers', 'Probă sertare') }),
    { id: D + 'ph-csk1', blob: await blankPage(900, 1200, false), width: 900, height: 1200, jobId: D + 'camper', sketch: true, name: L('Bed frame', 'Cadru pat'), grid: { style: 'squares', cell: 40, scale: 10, unit: 'cm' }, createdAt: at(8),
      marks: [{ kind: 'box', color: '#FFD54A', x: 80, y: 280, w: 720, h: 480 }, { kind: 'line', color: '#ffffff', x1: 320, y1: 280, x2: 320, y2: 760 }, { kind: 'line', color: '#ffffff', x1: 560, y1: 280, x2: 560, y2: 760 },
        { kind: 'text', color: '#7fd1ff', x: 120, y: 860, text: L('45 mm timber', 'lemn 45 mm') }] },
    { id: D + 'ph-csk2', blob: await blankPage(900, 1200, false), width: 900, height: 1200, jobId: D + 'camper', sketch: true, name: L('Drawers', 'Sertare'), grid: { style: 'dots', cell: 40, scale: 5, unit: 'cm' }, createdAt: at(5),
      marks: [{ kind: 'box', color: '#7fd1ff', x: 120, y: 320, w: 280, h: 400 }, { kind: 'box', color: '#7fd1ff', x: 440, y: 320, w: 280, h: 400 }, { kind: 'pen', color: '#ffffff', points: [200, 420, 230, 440, 270, 445, 310, 438, 330, 420] }, { kind: 'pen', color: '#ffffff', points: [520, 420, 550, 440, 590, 445, 630, 438, 650, 420] }] },
    { id: D + 'ph-bench', blob: await blankPage(900, 1200, false), width: 900, height: 1200, jobId: D + 'bench', sketch: true, name: L('Workbench', 'Banc de lucru'), grid: { style: 'squares', cell: 40, scale: 10, unit: 'cm' }, createdAt: at(18),
      marks: [{ kind: 'box', color: '#FFD54A', x: 80, y: 400, w: 720, h: 80 }, { kind: 'line', color: '#FFD54A', x1: 120, y1: 480, x2: 120, y2: 840 }, { kind: 'line', color: '#FFD54A', x1: 760, y1: 480, x2: 760, y2: 840 }] },
    await photo('ph-bulb', bulbPic, { jobId: D + 'bulb', createdAt: at(21), caption: L('New bulb in', 'Bec nou montat') }),
  ]

  photos.push(await photo('ph-bolt', boltPic, { marks: [{ kind: 'circle', color: '#FFD166', cx: 600, cy: 370, r: 250, size: 3 }] }))
  const flags: Flag[] = [
    { id: D + 'fl1', vehicleId: D + 'van', text: L('Exhaust bolt might snap', 'Șurubul de la evacuare se poate rupe'), when: 'soon', photoId: D + 'ph-bolt', createdAt: at(6), updatedAt: t },
    { id: D + 'fl2', vehicleId: D + 'fiesta', text: L('Left rear tyre is wearing on the inside', 'Anvelopa stânga spate se uzează pe interior'), when: 'next', createdAt: at(12), updatedAt: t },
    { id: D + 'fl3', vehicleId: D + 'fiesta', text: L('Rear light', 'Lampa din spate'), when: 'soon', createdAt: at(30), updatedAt: t, sortedAt: at(17), fixedReading: 77400 },
    { id: D + 'fl4', vehicleId: D + 'van', text: L('Side door seal is loose', 'Garnitura ușii laterale e slăbită'), when: 'someday', createdAt: at(20), updatedAt: t },
  ]

  const vehicles: Vehicle[] = [
    { id: D + 'fiesta', kind: 'car', nickname: L('Daily Fiesta', 'Fiesta de zi cu zi'), reg: 'AB12 CDE', make: 'Ford', model: 'Fiesta', year: 2012, fuel: 'Petrol', engineCode: 'SNJB',
      unit: 'mi', mileage: 78200, mileageAt: ago(2), archived: false, createdAt: at(240), updatedAt: t, photoId: D + 'ph-fiesta',
      specs: {
        oilGrade: { value: '5W-20', source: L("Owner's manual (demo)", 'Manualul proprietarului (demo)'), confirmed: true },
        oilSpec: { value: 'WSS-M2C948-B', source: L("Owner's manual (demo)", 'Manualul proprietarului (demo)'), confirmed: true },
        oilCapacity: { value: '3.8 L', source: L('Forum post (demo)', 'Postare pe forum (demo)'), confirmed: false },
        tyreFront: { value: '32 psi', source: L('Door sticker (demo)', 'Eticheta de pe ușă (demo)'), confirmed: true },
        tyreRear: { value: '30 psi', source: L('Door sticker (demo)', 'Eticheta de pe ușă (demo)'), confirmed: true },
        wheelTorque: { value: '120 Nm', source: L('Workshop manual (demo)', 'Manual de service (demo)'), confirmed: false },
      } },
    { id: D + 'van', kind: 'van', nickname: L('Work van', 'Duba'), reg: 'XY34 ZZZ', make: 'Ford', model: 'Transit', year: 2016, fuel: 'Diesel',
      unit: 'mi', mileage: 112400, mileageAt: ago(5), archived: false, createdAt: at(239), updatedAt: t, photoId: D + 'ph-van', owner: 'Sam' },
    { id: D + 'bike', kind: 'motorbike', nickname: L('Weekend bike', 'Motocicleta de weekend'), reg: 'MN56 OPQ', make: 'Honda', model: 'CB500', year: 2019,
      unit: 'km', mileage: 14900, mileageAt: ago(40), archived: false, createdAt: at(238), updatedAt: t, laidUp: { since: ago(35), sorn: true }, photoId: D + 'ph-bike', engineNumber: 'DEMO-E-20417',
      // Its engine was swapped at 13,800 on the display for one that had done 3,200.
      engines: [{ id: D + 'swap', day: ago(130), display: 13800, engineHad: 3200, number: 'DEMO-E-20417', oldNumber: 'DEMO-E-00913', cost: 380, mileageId: D + 'mi-' + D + 'bike-2' }],
      specs: { tyreSize: { value: '120/70 R17', confirmed: true },  tyreFront: { value: '36 psi', confirmed: false } } },
    // No photo, no dates, no issues, no projects: a card with only a name and mileage, and the empty vehicle page.
    { id: D + 'mini', kind: 'car', nickname: L('Old Mini', 'Mini-ul vechi'), reg: 'RS78 TUV', make: 'Mini', model: 'Cooper', year: 1998, fuel: 'Petrol',
      unit: 'mi', mileage: 61300, mileageAt: ago(9), archived: false, createdAt: at(30), updatedAt: t },
  ]

  // ---- mileage: readings over 8 months ----
  const readings: [string, number[], number][] = [
    [D + 'fiesta', [72100, 73300, 74400, 75600, 76500, 77400, 78200], 35],
    [D + 'van', [104800, 106500, 108200, 109700, 111000, 112400], 42],
    [D + 'bike', [12100, 12900, 13800, 14500, 14900], 45],
    [D + 'mini', [61300], 30],
  ]
  // The last reading is on the vehicle's own mileage day.
  const lastRead: Record<string, number> = { [D + 'fiesta']: 2, [D + 'van']: 5, [D + 'bike']: 40, [D + 'mini']: 9 }
  const mileage: MileageEntry[] = readings.flatMap(([vehicleId, list, step]) => list.map((reading, i) => ({
    id: `${D}mi-${vehicleId}-${i}`, vehicleId, reading, unit: vehicleId === D + 'bike' ? 'km' as const : 'mi' as const,
    at: at((list.length - 1 - i) * step + lastRead[vehicleId]),
  })))

  // ---- Kit ----
  const item = (id: string, name: string, categoryId: string, extra: Partial<Tool> = {}): Tool =>
    ({ id: D + id, name, categoryId, state: 'owned', kind: 'tool', createdAt: at(200), updatedAt: t, ...extra })
  const kit: Tool[] = [
    item('socket', L('Socket set (1/2 inch)', 'Set de tubulare (1/2 inch)'), hand, { where: L('Toolbox', 'Trusa de scule'), paid: 45, boughtAt: ago(170) }),
    item('torque', L('Torque wrench', 'Cheie dinamometrică'), hand, { where: L('Toolbox', 'Trusa de scule'), paid: 38, boughtAt: ago(120), fields: [{ label: L('Range', 'Interval'), value: '28–210 Nm' }] }),
    item('breaker', L('Breaker bar', 'Levier de forță'), hand, { where: L('In the van', 'În dubă'), paid: 22, boughtAt: ago(95), lentTo: { name: 'Sam', since: ago(14) } }),
    item('jack', L('Trolley jack', 'Cric hidraulic'), lifting, { where: L('Garage', 'Garaj'), paid: 60, boughtAt: ago(150) }),
    item('multimeter', L('Multimeter', 'Multimetru'), electrics, { where: L('Garage', 'Garaj'), paid: 19, boughtAt: ago(60) }),
    item('sander', L('Orbital sander', 'Șlefuitor orbital'), diy, { where: L('Shed shelf', 'Raftul din magazie'), paid: 49, boughtAt: ago(12) }),
    item('stands', L('Axle stands (pair)', 'Capre auto (pereche)'), lifting, { state: 'wishlist', wishStatus: 'Need now', price: 32, shop: 'Halfords' }),
    item('filterwrench', L('Oil filter wrench', 'Cheie pentru filtrul de ulei'), fluids, { state: 'wishlist', wishStatus: 'Nice to have', price: 9 }),
    item('compressor', L('Engine hoist', 'Macara pentru motor'), lifting, { state: 'wishlist', wishStatus: 'Hire or borrow' }),
    item('washer', L('Pressure washer', 'Aparat de spălat cu presiune'), hand, { state: 'wishlist', wishStatus: 'Nice to have', price: 129 }),
    item('oil', L('5W-20 engine oil', 'Ulei de motor 5W-20'), fluids, { kind: 'material', amount: 2, unit: 'L', packSize: 5, trackAmount: true, keepStocked: true, vehicleId: D + 'fiesta', where: L('Garage', 'Garaj'), paid: 32, boughtAt: ago(130) }),
    item('filter', L('Oil filter', 'Filtru de ulei'), fluids, { kind: 'material', part: true, partNumber: 'DEMO-FL-0412', amount: 1, unit: 'pcs', trackAmount: true, vehicleId: D + 'fiesta', where: L('Shed shelf', 'Raftul din magazie'), paid: 8, boughtAt: ago(130) }),
    item('filter2', L('Oil filters', 'Filtre de ulei'), fluids, { kind: 'material', part: true, amount: 1, unit: 'pcs', trackAmount: true, where: L('In the van', 'În dubă'), notes: L('Bought twice by mistake.', 'Cumpărat de două ori din greșeală.'), paid: 7, boughtAt: ago(70) }),
    item('primer', L('Etch primer (aerosol)', 'Grund (spray)'), body, { kind: 'material', amount: 1, unit: L('can', 'cutie'), trackAmount: true, useBy: addMonths(day, 2), where: L('Shed shelf', 'Raftul din magazie'), boughtAt: ago(10) }),   // paid on the job, counted once
    item('brakefluid', L('Brake fluid DOT 4', 'Lichid de frână DOT 4'), fluids, { kind: 'material', state: 'wishlist', price: 8, amount: 0, unit: 'L', trackAmount: true }),
    item('chainlube', L('Chain lube', 'Spray pentru lanț'), fluids, { kind: 'material', low: true, keepStocked: true, trackAmount: false, ownedDetail: L('Half a can', 'Jumătate de cutie'), vehicleId: D + 'bike', where: L('Garage', 'Garaj') }),
    item('jigsaw', L('Jigsaw', 'Fierăstrău pendular'), diy, { state: 'wishlist', price: 45, wishStatus: 'Need now', high: true }),   // a tool the camper still needs
    item('screws', L('Wood screws, 4 × 40 mm', 'Șuruburi pentru lemn, 4 × 40 mm'), stock, { kind: 'material', amount: 60, unit: L('pcs', 'buc'), trackAmount: true, price: 6, where: L('Shed shelf', 'Raftul din magazie') }),   // the camper needs more than this
    item('trim', L('Trim removal tools', 'Scule pentru tapițerie'), hand, { needsDetails: true }),   // only a name
    item('paint', L('Touch-up paint, Race Red', 'Vopsea de retuș, roșu'), body, { kind: 'material', state: 'wishlist', wishStatus: 'Need now', high: true }),   // no price
  ]

  // ---- jobs: one of every status ----
  const job = (id: string, title: string, vehicleId: string | undefined, status: Job['status'], created: number, extra: Partial<Job> = {}): Job =>
    ({ id: D + id, title, vehicleId, status, steps: [], toolIds: [], parts: [], createdAt: at(created), updatedAt: t, ...extra })
  const steps = (prefix: string, ...items: [string, boolean, string?][]): Job['steps'] => items.map(([text, done, stageId], i) => ({ id: `${D}${prefix}-s${i}`, text, done, stageId: stageId ? D + stageId : undefined }))
  const rustSteps = steps('rust',
    [L('Mask off the area', 'Maschează zona'), true, 'st-sand'], [L('Sand to bare metal', 'Șlefuiește până la metal'), true, 'st-sand'], [L('Treat the rust', 'Tratează rugina'), true, 'st-sand'],
    [L('Etch primer, 2 coats', 'Grund, 2 straturi'), false, 'st-prime'], [L('Filler primer and flat back', 'Grund de umplere și șlefuire'), false, 'st-prime'],
    [L('Base coat', 'Strat de bază'), false, 'st-paint'], [L('Lacquer', 'Lac'), false, 'st-paint'])
  rustSteps[3].notes = L('Thin coats, 10 minutes between them.\nKeep the can warm.', 'Straturi subțiri, 10 minute între ele.\nȚine spray-ul la cald.')
  const camperSteps = steps('cmp',
    [L('Empty and clean the van', 'Golește și curăță duba'), true, 'st-shell'], [L('Lay the floor', 'Montează podeaua'), true, 'st-shell'], [L('Line the walls', 'Plachează pereții'), true, 'st-shell'],
    [L('Build the bed and drawers', 'Construiește patul și sertarele'), false, 'st-bed'], [L('Fit the mattress', 'Pune salteaua'), false, 'st-bed'], [L('Make the curtains', 'Fă perdelele'), false, 'st-bed'],
    [L('Choose where the battery goes', 'Alege unde stă bateria'), false, 'st-power'],
    [L('Fit the leisure battery', 'Montează bateria auxiliară'), false, 'st-power'], [L('Wire the LED strips', 'Leagă benzile LED'), false, 'st-power'])
  const jobs: Job[] = [
    job('rust', L('Rust repair, rear arch', 'Reparație rugină, aripa spate'), D + 'fiesta', 'In progress', 20, {
      startedAt: ago(9), notes: L('Small patch on the passenger side. Keep it to a weekend.', 'Pată mică pe partea pasagerului. Un weekend.'),
      stages: [{ id: D + 'st-sand', name: L('Sand', 'Șlefuire') }, { id: D + 'st-prime', name: L('Prime', 'Grunduire') }, { id: D + 'st-paint', name: L('Paint', 'Vopsire') }],
      steps: rustSteps, toolIds: [D + 'sander', D + 'stands'],
      parts: [
        { id: D + 'rp1', name: L('Etch primer (aerosol)', 'Grund (spray)'), itemId: D + 'primer', price: 11, bought: true, boughtAt: ago(10), qty: 1 },
        { id: D + 'rp2', name: L('Touch-up paint, Race Red', 'Vopsea de retuș, roșu'), itemId: D + 'paint', bought: false },
        { id: D + 'rp3', name: L('Sanding discs P80/P120', 'Discuri de șlefuit P80/P120'), price: 9.5, bought: true, boughtAt: ago(10) },
        { id: D + 'rp4', name: L('Rust converter', 'Convertor de rugină'), price: 7, bought: false },
      ],
      log: [
        { id: D + 'lg1', at: at(9), stepId: rustSteps[1].id, photoId: D + 'ph-rust1' },
        { id: D + 'lg2', at: at(4), stepId: rustSteps[1].id, photoId: D + 'ph-rust2' },
        { id: D + 'lg3', at: at(3), stepId: rustSteps[2].id, photoId: D + 'ph-sketch' },
        { id: D + 'lg4', at: at(3), stepId: rustSteps[2].id, text: L('Hole is smaller than it looked: no welding needed.', 'Gaura e mai mică decât părea: nu trebuie sudură.') },
      ] }),
    job('camper', L('Camper conversion', 'Transformare în rulotă'), D + 'van', 'In progress', 40, {
      startedAt: ago(34), notes: L('Bed across the back, all of it removable.', 'Pat în spate, totul demontabil.'),
      stages: [{ id: D + 'st-shell', name: L('Floor and walls', 'Podea și pereți') }, { id: D + 'st-bed', name: L('Bed and storage', 'Pat și depozitare') }, { id: D + 'st-power', name: L('Power and lights', 'Curent și lumini') }],
      steps: camperSteps, toolIds: [D + 'sander', D + 'multimeter', D + 'jigsaw'],
      parts: [
        { id: D + 'cmp1', name: L('Plywood sheets, 12 mm', 'Plăci de placaj, 12 mm'), price: 114, qty: 3, bought: true, boughtAt: ago(29) },
        { id: D + 'cmp2', name: L('Drawer runners (pair)', 'Glisiere pentru sertar (pereche)'), price: 42, qty: 3, bought: true, boughtAt: ago(7) },
        { id: D + 'cmp5', name: L('Wood screws, 4 × 40 mm', 'Șuruburi pentru lemn, 4 × 40 mm'), itemId: D + 'screws', qty: 200, price: 6, bought: false },
        { id: D + 'cmp3', name: L('LED strip, 12 V', 'Bandă LED, 12 V'), price: 16, bought: false },
        { id: D + 'cmp4', name: L('Leisure battery', 'Baterie auxiliară'), price: 95, bought: false },
      ],
      log: [
        { id: D + 'cl1', at: at(34), stepId: camperSteps[0].id, photoId: D + 'ph-c0' },
        { id: D + 'cl2', at: at(27), stepId: camperSteps[1].id, photoId: D + 'ph-c1' },
        { id: D + 'cl3', at: at(19), stepId: camperSteps[2].id, photoId: D + 'ph-c2' },
        { id: D + 'cl4', at: at(8), stepId: camperSteps[3].id, photoId: D + 'ph-csk1' },
        { id: D + 'cl5', at: at(6), stepId: camperSteps[3].id, photoId: D + 'ph-c3' },
        { id: D + 'cl6', at: at(5), stepId: camperSteps[3].id, photoId: D + 'ph-csk2' },
        { id: D + 'cl7', at: at(2), stepId: camperSteps[3].id, photoId: D + 'ph-c4' },
        { id: D + 'cl8', at: at(2), stepId: camperSteps[3].id, text: L('Middle drawer sticks. Move the runner down 3 mm.', 'Sertarul din mijloc se blochează. Coboară glisiera cu 3 mm.') },
        { id: D + 'cl10', at: at(2), stepId: camperSteps[3].id, url: 'https://example.com/van-bed-with-drawers', text: L('Van bed with drawers, step by step', 'Pat de dubă cu sertare, pas cu pas') },
        { id: D + 'cl11', at: at(12), url: 'https://example.com/small-van-layouts', text: L('Ideas for small van layouts', 'Idei de amenajare pentru dube mici') },
        { id: D + 'cl9', at: at(1), text: L('Ask Sam about the swivel seat.', 'Întreabă-l pe Sam de scaunul rotativ.') },
      ], }),
    job('oil', L('Oil and filter change', 'Schimb ulei și filtru'), D + 'fiesta', 'Planned', 30, {
      order: 0, toolIds: [D + 'socket', D + 'jack', D + 'filterwrench'],
      steps: steps('oil', [L('Warm the engine', 'Încălzește motorul'), false], [L('Drain the old oil', 'Golește uleiul vechi'), false], [L('Fit the new filter', 'Montează filtrul nou'), false], [L('Refill and check the level', 'Umple și verifică nivelul'), false]),
      parts: [{ id: D + 'op1', name: L('Oil filter', 'Filtru de ulei'), itemId: D + 'filter', bought: false, qty: 1 }, { id: D + 'op2', name: L('5W-20 engine oil', 'Ulei de motor 5W-20'), itemId: D + 'oil', qty: 4, bought: false, price: 6 }] }),
    job('pads', L('Front brake pads', 'Plăcuțe de frână față'), D + 'fiesta', 'Planned', 28, { order: 1, after: [D + 'oil'], notes: L('Check the discs while the wheels are off.', 'Verifică discurile când roțile sunt jos.'),
      toolIds: [D + 'jack', D + 'stands', D + 'torque'], parts: [{ id: D + 'pp1', name: L('Front pads', 'Plăcuțe față'), price: 28, bought: false }, { id: D + 'pp2', name: L('Brake fluid DOT 4', 'Lichid de frână DOT 4'), itemId: D + 'brakefluid', bought: false }] }),
    job('wipers', L('New wiper blades', 'Ștergătoare noi'), D + 'fiesta', 'Idea', 6),
    job('bulb', L('Replace headlight bulb', 'Schimbă becul de far'), D + 'fiesta', 'Done', 26, { doneAt: ago(21), startedAt: ago(21), coverPhotoId: D + 'ph-bulb',
      steps: steps('bulb', [L('Unclip the cover', 'Scoate capacul'), true], [L('Swap the bulb', 'Schimbă becul'), true]),
      parts: [{ id: D + 'bp1', name: 'H7 bulb', price: 12, bought: true, boughtAt: ago(22), used: 1 }] }),
    job('belt', L('Timing belt and water pump', 'Distribuție și pompă de apă'), D + 'fiesta', 'Done', 110, { doneAt: ago(95), doneBy: 'Bridge Street Motors (demo)', shopCost: 420 }),
    job('shelves', L('Fit van shelving', 'Rafturi în dubă'), D + 'van', 'Paused', 60, { startedAt: ago(50), pausedAt: ago(12), pausedReason: L('Waiting for the plywood', 'Aștept placajul'), steps: steps('sh', [L('Measure the load bay', 'Măsoară spațiul'), true], [L('Cut the frame', 'Taie cadrul'), false]) }),
    job('rack', L('Roof rack', 'Portbagaj de acoperiș'), D + 'van', 'Waiting for tools or parts', 15, { order: 0, parts: [{ id: D + 'rk1', name: L('Rack feet (set of 4)', 'Picioare portbagaj (set de 4)'), price: 65, bought: false }] }),
    job('airbag', L('Airbag light on', 'Martor airbag aprins'), D + 'fiesta', 'Sent to a shop', 4, { doneBy: 'Bridge Street Motors (demo)' }),
    job('dashcam', L('Fit a dash cam', 'Montează o cameră de bord'), D + 'van', 'Dropped', 150, { notes: L('Sam got one built in. Maybe one day.', 'Sam are deja una. Poate cândva.') }),
    job('chain', L('Clean and lube the chain', 'Curăță și unge lanțul'), D + 'bike', 'Done', 50, { doneAt: ago(45), startedAt: ago(45), parts: [{ id: D + 'cp1', name: L('Chain lube', 'Spray pentru lanț'), itemId: D + 'chainlube', price: 9, bought: true, boughtAt: ago(46) }] }),
    job('fairing', L('Repair the fairing', 'Repară carena'), D + 'bike', 'Paused', 70, { startedAt: ago(64), pausedAt: ago(40), pausedReason: L('Too cold', 'Prea frig'), askAt: ago(2),
      steps: steps('fr', [L('Take the panels off', 'Dă jos panourile'), true], [L('Glue the cracks', 'Lipește crăpăturile'), false], [L('Fill and sand', 'Chituiește și șlefuiește'), false], [L('Paint', 'Vopsește'), false], [L('Put the panels back', 'Pune panourile la loc'), false]) }),
    job('sidedoor', L('Look for a roof box', 'Caută o cutie de plafon'), D + 'van', 'Idea', 2, { quick: true }),
    job('radio', L('Try the old radio on the bench', 'Încearcă radioul vechi pe banc'), undefined, 'Idea', 5, { quick: true }),
    job('grips', L('Fit heated grips', 'Mânere încălzite'), D + 'bike', 'Idea', 25),
    job('bench', L('Build a workbench', 'Construiește un banc de lucru'), undefined, 'Idea', 18, { notes: L('Something sturdy for the vice, about 1.8 m.', 'Ceva solid pentru menghină, cam 1,8 m.'), log: [{ id: D + 'bl1', at: at(18), photoId: D + 'ph-bench' }] }),
  ]

  // ---- reminders ----
  const rem = (id: string, vehicleId: string | undefined, kind: Reminder['kind'], title: string, extra: Partial<Reminder> = {}): Reminder =>
    ({ id: D + id, vehicleId, kind, title, remindDays: 28, createdAt: at(200), updatedAt: t, ...extra })
  const reminders: Reminder[] = [
    rem('mot', D + 'fiesta', 'mot', 'MOT', { dueDate: addDays(day, 12), history: [{ at: addMonths(day, -12).slice(0, 10), cost: 54.85 }] }),
    rem('service', D + 'fiesta', 'service', L('Oil service', 'Revizie ulei'), { every: 6000, everyMonths: 12, lastDoneAt: ago(330), lastDoneReading: 71900, history: [{ at: ago(330), reading: 71900, cost: 45 }] }),            // overdue by miles
    rem('tyres', D + 'fiesta', 'service', L('Rotate the tyres', 'Rotește anvelopele'), { every: 5000, lastDoneReading: 75000 }),                                         // mileage only
    rem('coolant', D + 'fiesta', 'service', L('Coolant change', 'Schimb antigel'), { everyMonths: 24 }),                                                                  // needs a starting point
    rem('pressure', D + 'fiesta', 'other', L('Check tyre pressures', 'Verifică presiunea în anvelope'), { everyMonths: 1, lastDoneAt: ago(33), snoozedUntil: addDays(day, 3) }),
    rem('miles', D + 'fiesta', 'mileage', L('Update the mileage', 'Actualizează kilometrajul'), { everyDays: 14 }),
    rem('aircon', D + 'fiesta', 'other', L('Air con regas', 'Reîncărcare aer condiționat'), { everyMonths: 24, off: true }),
    rem('battery', D + 'fiesta', 'other', L('Replace the battery', 'Schimbă bateria'), { once: true, off: true, dueDate: ago(40), history: [{ at: ago(40), cost: 89 }] }),
    rem('tax', D + 'van', 'tax', L('Vehicle tax', 'Impozit auto'), { dueDate: addDays(day, 20), payment: 'one-off', amount: 195 }),
    rem('vanins', D + 'van', 'insurance', L('Insurance', 'Asigurare'), { dueDate: addDays(day, 11), payment: 'monthly', amount: 38 }),
    rem('vanmot', D + 'van', 'mot', 'MOT', { dueDate: addDays(day, -3) }),                                                                                                // overdue by date
    rem('bikeins', D + 'bike', 'insurance', L('Insurance', 'Asigurare'), { dueDate: addMonths(day, 7), payment: 'monthly', amount: 24 }),
    rem('bikeoil', D + 'bike', 'service', L('Oil service', 'Revizie ulei'), { every: 6000, everyMonths: 12, lastDoneAt: ago(130), lastDoneReading: 13800, history: [{ at: ago(130), reading: 13800, cost: 38 }] }),   // counts the new engine
    rem('bikemot', D + 'bike', 'mot', 'MOT', { dueDate: addMonths(day, 2) }),                                                                                             // paused while SORN
  ]

  // ---- spending by hand (job parts, Kit purchases and the shop bill count too) ----
  const spend = (id: string, daysAgo: number, amount: number, kind: ExtraSpend['kind'], label: string, vehicleId?: string): ExtraSpend =>
    ({ id: D + id, day: ago(daysAgo), amount, kind, label, vehicleId, createdAt: at(daysAgo), updatedAt: t })
  const spends: ExtraSpend[] = [
    spend('sp1', 8, 18, 'Parts', L('Wiper blades', 'Ștergătoare'), D + 'fiesta'),
    spend('sp2', 38, 89, 'Bills', L('Breakdown cover', 'Asistență rutieră')),
    spend('sp3', 64, 35, 'Garage work', L('Tyre puncture repair', 'Reparație pană'), D + 'van'),
    spend('sp4', 125, 14, 'Parts', L('Bike chain cleaner', 'Soluție curățat lanț'), D + 'bike'),
    spend('sp5', 160, 26, 'Tools', L('Work light', 'Lampă de lucru')),
    spend('sp6', 185, 42, 'Parts', L('Van wiper motor fuse kit', 'Siguranțe dubă'), D + 'van'),
  ]

  // ---- torque and fluids sheet (Fiesta) ----
  const src = L('Workshop manual (demo)', 'Manual de service (demo)')
  const row = (i: number, group: string, item: string, value: string, confirmed: boolean, source?: string): SpecRow =>
    ({ id: `${D}spec-${i}`, vehicleId: D + 'fiesta', group, item, value, confirmed, source, order: i, createdAt: t, updatedAt: t })
  const specRows: SpecRow[] = [
    row(1, 'Oil', L('Drain plug', 'Bușon de golire'), L('25 Nm, new washer', '25 Nm, șaibă nouă'), false, L('Forum post (demo)', 'Postare pe forum (demo)')),
    row(3, 'Torque', L('Spark plugs', 'Bujii'), '25 Nm', false),
    row(4, 'Torque', L('Brake caliper bolts', 'Șuruburi etrier'), '28 Nm', true, src),
    row(7, L('Bulbs', 'Becuri'), L('Headlight', 'Far'), 'H7', true, src),
  ]

  specRows.push(
    { ...row(2, 'Oil', L('Oil filter', 'Filtru de ulei'), '18 Nm', true, L('Fiesta manual (demo), page 2', 'Manual Fiesta (demo), pagina 2')), manualId: D + 'manual', page: 2 },
    row(5, 'Torque', L('Subframe bolts', 'Șuruburi punte'), '', false),   // still to look up, on page 3 of the manual
  )
  const manuals: Manual[] = [manualPdf([
    { title: L('Fiesta manual (demo)', 'Manual Fiesta (demo)'), lines: [[L('Made up for the demo.', 'Inventat pentru demo.')], [L('Do not use these figures on a real car.', 'Nu folosi valorile pe o masina reala.')]] },
    { title: L('Engine oil', 'Ulei de motor'), lines: [[L('Oil type', 'Tip ulei'), '5W-20'], [L('Amount with filter', 'Cantitate cu filtru'), '3.8 L'], [L('Drain plug', 'Buson de golire'), '25 Nm'], [L('Oil filter', 'Filtru de ulei'), '18 Nm']] },
    { title: L('Tightening torques', 'Cupluri de strangere'), lines: [[L('Wheel bolts', 'Prezoane'), '120 Nm'], [L('Brake caliper bolts', 'Suruburi etrier'), '28 Nm'], [L('Subframe bolts', 'Suruburi punte'), '115 Nm'], [L('Spark plugs', 'Bujii'), '25 Nm']] },
  ])].map((blob) => ({ id: D + 'manual', vehicleId: D + 'fiesta', name: L('Fiesta manual (demo)', 'Manual Fiesta (demo)'), blob, size: blob.size, createdAt: at(60) }))

  // ---- settings: places, budget, rates ----
  const settings = [
    { key: VERSION_KEY, value: DEMO_VERSION },
    { key: 'kit.places', value: [L('Toolbox', 'Trusa de scule'), L('Garage', 'Garaj'), L('In the van', 'În dubă'), L('Shed shelf', 'Raftul din magazie')] },
    { key: 'budgets', value: { all: { amount: 120, per: 'month' }, vehicles: { [D + 'fiesta']: { amount: 650, per: 'year' }, [D + 'van']: { amount: 350, per: 'year' } } } },
    { key: 'rates', value: { rates: { EUR: 1, GBP: 0.85, RON: 5 }, editedAt: at(30) } },
  ]

  await db.transaction('rw', [db.vehicles, db.tools, db.jobs, db.reminders, db.categories, db.spends, db.photos, db.mileage, db.specRows, db.settings, db.flags, db.manuals], async () => {
    await db.photos.bulkAdd(photos)
    await db.flags.bulkAdd(flags)
    await db.vehicles.bulkAdd(vehicles)
    await db.mileage.bulkAdd(mileage)
    await db.tools.bulkAdd(kit)
    await db.jobs.bulkAdd(jobs)
    await db.reminders.bulkAdd(reminders)
    await db.spends.bulkAdd(spends)
    await db.specRows.bulkAdd(specRows)
    await db.manuals.bulkAdd(manuals)
    await db.settings.bulkPut(settings)
  })
}

/**
 * Mark: PR 1 briefly put demo rows (ids "demo-") into the REAL database. Remove them once, outside demo mode.
 * Only demo ever made "demo-" ids, so this never touches the user's own rows.
 */
export async function cleanOldDemoRows(): Promise<void> {
  if (localStorage.getItem('garage.demoCleaned') === '1') return
  const isDemo = (id?: string) => !!id && id.startsWith(D)
  await db.transaction('rw', [db.vehicles, db.tools, db.jobs, db.reminders, db.categories, db.spends, db.mileage, db.specRows, db.photos, db.manuals], async () => {
    for (const table of [db.vehicles, db.tools, db.jobs, db.reminders, db.categories, db.spends, db.mileage, db.specRows, db.photos, db.manuals] as const) {
      await (table as typeof db.tools).where('id').startsWith(D).delete()
    }
    await db.jobs.filter((j) => isDemo(j.vehicleId)).delete()
    await db.reminders.filter((r) => isDemo(r.vehicleId)).delete()
    await db.spends.filter((s) => isDemo(s.vehicleId)).delete()
    await db.tools.filter((x) => isDemo(x.vehicleId)).delete()
  })
  localStorage.setItem('garage.demoCleaned', '1')
}
