import { getStroke } from 'perfect-freehand'
import type { Mark, SketchGrid } from '../db'

/*
 * Mark 20 Dec (draw editor, direction B): one place for the geometry of marks, used by the live SVG (PhotoMarks),
 * the editor (hit test, move, snap) and the flattened .annotated.png (flattenMarks). Coordinates are image pixels.
 */

export type MeasureMark = Extract<Mark, { kind: 'measure' }>
export const SIZE = { 1: 0.6, 2: 1, 3: 1.7 } as Record<number, number>
/** Stroke width for a picture of this size, times the mark's own size. */
type Look = { size?: number; thick?: number }
/** The slider's number, 1 to 24. Older marks have a size of 1, 2 or 3. */
export const MEDIUM = 8
export const thickOf = (m: Look) => m.thick ?? Math.round((SIZE[m.size ?? 2] ?? 1) * MEDIUM)
/** `m` left out: a medium line. */
export const strokeOf = (width: number, height: number, m: Look = {}) => (Math.max(width, height) / 160) * (m.thick ? m.thick / MEDIUM : SIZE[m.size ?? 2] ?? 1)
/** Words grow with the slider too, but not as fast as a line. */
export const fontOf = (width: number, height: number, m: Look = {}) => (Math.max(width, height) / 160) * 7 * (m.thick ? 0.6 + (0.4 * m.thick) / MEDIUM : 1)

/** Pen stroke as a filled outline (perfect-freehand), as an SVG path. Also works as a canvas Path2D. */
export function penPath(points: number[], sw: number): string {
  const pts: [number, number][] = []
  for (let i = 0; i < points.length; i += 2) pts.push([points[i], points[i + 1]])
  const o = getStroke(pts, { size: sw * 1.8, thinning: 0.35, smoothing: 0.6, streamline: 0.45, last: true })
  if (!o.length) return ''
  const d = o.reduce((acc, [x0, y0], i, arr) => { const [x1, y1] = arr[(i + 1) % arr.length]; acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2); return acc }, ['M', ...o[0], 'Q'] as (string | number)[])
  return d.join(' ') + ' Z'
}

/**
 * Measuring line: the line, a tick across each end, and where its label sits. Flat-ish lines: label centred above
 * the middle. Steep lines: label beside the middle, on the left unless that runs off the picture.
 */
export function measureGeom(m: MeasureMark, sw: number, width = Infinity, fs = sw * 7) {
  const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), t = sw * 4
  const nx = -Math.sin(a), ny = Math.cos(a)
  const tick = (x: number, y: number) => [x - nx * t, y - ny * t, x + nx * t, y + ny * t]
  const mx = (m.x1 + m.x2) / 2, my = (m.y1 + m.y2) / 2
  const lines = [[m.x1, m.y1, m.x2, m.y2], tick(m.x1, m.y1), tick(m.x2, m.y2)]
  if (Math.abs(Math.cos(a)) >= 0.5) { const side = ny > 0 ? -1 : 1, off = fs * 1.3; return { lines, lx: mx + nx * off * side, ly: my + ny * off * side, anchor: 'middle' as const } }
  const labelW = (m.label?.length ?? 0) * fs * 0.6, gap = sw * 6
  return mx - gap - labelW > 0 ? { lines, lx: mx - gap, ly: my, anchor: 'end' as const } : { lines, lx: Math.min(mx + gap, width - labelW), ly: my, anchor: 'start' as const }
}

let pen: CanvasRenderingContext2D | null | undefined
/** How wide these words are at size 1. */
function textWidth(text: string) {
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return text.length * 0.58
  pen.font = '700 100px Atkinson Hyperlegible, Inter Variable, sans-serif'
  return pen.measureText(text).width / 100
}
/** Box behind a label: labels and measure values sit on #000000B8 so they read on any photo. */
export function labelBox(text: string, x: number, y: number, fs: number, anchor: 'start' | 'middle' | 'end', baseline: 'middle' | 'alphabetic') {
  const w = textWidth(text) * fs + fs * 0.6, h = fs * 1.35
  const left = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w + fs * 0.3 : x - fs * 0.3
  const top = baseline === 'middle' ? y - h / 2 : y - fs * 1.02
  return { x: left, y: top, w, h, r: fs * 0.3 }
}

/** Rough box around a mark, for tapping and dragging it. */
export function bbox(m: Mark, fs: number): { x: number; y: number; w: number; h: number } {
  if (m.kind === 'arrow' || m.kind === 'measure' || m.kind === 'line') return { x: Math.min(m.x1, m.x2), y: Math.min(m.y1, m.y2), w: Math.abs(m.x2 - m.x1), h: Math.abs(m.y2 - m.y1) }
  if (m.kind === 'circle') return { x: m.cx - m.r, y: m.cy - m.r, w: m.r * 2, h: m.r * 2 }
  if (m.kind === 'box') return { x: Math.min(m.x, m.x + m.w), y: Math.min(m.y, m.y + m.h), w: Math.abs(m.w), h: Math.abs(m.h) }
  if (m.kind === 'text') return { x: m.x, y: m.y - fs, w: m.text.length * fs * 0.6, h: fs * 1.2 }
  const xs = m.points.filter((_, i) => i % 2 === 0), ys = m.points.filter((_, i) => i % 2 === 1)
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
}

type Area = { x: number; y: number; w: number; h: number }
/**
 * The part of a sketch that is drawn on, with its sizes and words and a small edge around it. An empty one is the whole
 * page. A single short line isn't blown up to fill everything: at least a quarter of the page stays in view.
 */
export function drawnArea(marks: Mark[], width: number, height: number, grid?: SketchGrid): Area {
  const sizes = grid && grid.style !== 'plain', all: Area[] = []
  for (const m of marks) {
    const sw = strokeOf(width, height, m), fs = fontOf(width, height, m)
    if (m.kind === 'text') { all.push(labelBox(m.text, m.x, m.y, fs, 'start', 'alphabetic')); continue }
    const b = bbox(m, fs), edge = m.kind === 'measure' ? sw * 4 : m.kind === 'arrow' ? sw * 3 : sw
    all.push({ x: b.x - edge, y: b.y - edge, w: b.w + edge * 2, h: b.h + edge * 2 })
    if (m.kind === 'measure' && m.label) { const g = measureGeom(m, sw, width, fs); all.push(labelBox(m.label, g.lx, g.ly, fs, g.anchor, 'middle')) }
    if (sizes && m.kind === 'line') all.push(labelBox(sizeLabel(Math.hypot(m.x2 - m.x1, m.y2 - m.y1), grid), (m.x1 + m.x2) / 2, (m.y1 + m.y2) / 2 - fs * 1.1, fs, 'middle', 'middle'))
    if (sizes && m.kind === 'box') all.push(labelBox(`${sizeLabel(Math.abs(m.w), grid)} × ${sizeLabel(Math.abs(m.h), grid)}`, b.x + b.w / 2, b.y - fs * 0.9, fs, 'middle', 'middle'))
  }
  if (!all.length) return { x: 0, y: 0, w: width, h: height }
  const pad = Math.max(width, height) * 0.03
  /** From here to there, not past the page and not smaller than a quarter of it. */
  const span = (from: number, to: number, room: number) => {
    const size = Math.min(room, Math.max(to - from + pad * 2, room / 4)), start = (from + to - size) / 2
    return [Math.max(0, Math.min(start, room - size)), size]
  }
  const [x, w] = span(Math.min(...all.map((a) => a.x)), Math.max(...all.map((a) => a.x + a.w)), width)
  const [y, h] = span(Math.min(...all.map((a) => a.y)), Math.max(...all.map((a) => a.y + a.h)), height)
  return { x, y, w, h }
}

/** A label written near an edge moves in far enough to be read whole, as long as the picture has the room. */
export function keepLabelIn(m: Extract<Mark, { kind: 'text' }>, width: number, height: number): Mark {
  const b = labelBox(m.text, m.x, m.y, fontOf(width, height, m), 'start', 'alphabetic')
  const into = (from: number, size: number, room: number) => Math.max(0, Math.min(from, room - size)) - from
  return { ...m, x: m.x + into(b.x, b.w, width), y: m.y + into(b.y, b.h, height) }
}

export function shift(m: Mark, dx: number, dy: number): Mark {
  if (m.kind === 'arrow' || m.kind === 'measure' || m.kind === 'line') return { ...m, x1: m.x1 + dx, y1: m.y1 + dy, x2: m.x2 + dx, y2: m.y2 + dy }
  if (m.kind === 'circle') return { ...m, cx: m.cx + dx, cy: m.cy + dy }
  if (m.kind === 'text' || m.kind === 'box') return { ...m, x: m.x + dx, y: m.y + dy }
  return { ...m, points: m.points.map((v, i) => v + (i % 2 ? dy : dx)) }
}

// ---- sketch pad grid ----
export const defaultGrid = (): SketchGrid => {
  try { const g = JSON.parse(localStorage.getItem('garage.sketch.grid') ?? '') as SketchGrid; if (g?.style) return { ...g, cell: 40 } } catch { /* first time */ }
  return { style: 'squares', cell: 40, scale: 5, unit: 'cm' }
}
export const rememberGrid = (g: SketchGrid) => localStorage.setItem('garage.sketch.grid', JSON.stringify(g))
export const snap = (v: number, g?: SketchGrid) => (g && g.style !== 'plain' ? Math.round(v / g.cell) * g.cell : v)
/** "35 cm" from a length in pixels and the grid's scale. Rounded to something you'd write down. */
export function sizeLabel(px: number, g: SketchGrid) {
  const n = (px / g.cell) * g.scale
  const r = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10
  return `${r.toLocaleString()} ${g.unit}`
}

/** Draws a sketch's grid on a canvas (the flattened PNG). The live editor draws the same grid as an SVG pattern. */
/** Sketch pad grid colours (Vera R13: the old 9% lines were invisible on the dark page). */
export const GRID_MINOR = 'rgba(255,255,255,0.16)', GRID_MAJOR = 'rgba(255,255,255,0.34)', GRID_DOT = 'rgba(255,255,255,0.38)'

export function drawGrid(ctx: CanvasRenderingContext2D, g: SketchGrid, w: number, h: number) {
  if (g.style === 'plain') return
  ctx.save()
  if (g.style === 'squares') {
    let k = 0
    for (let x = g.cell; x < w; x += g.cell) { k++; ctx.strokeStyle = k % 5 ? GRID_MINOR : GRID_MAJOR; ctx.lineWidth = k % 5 ? 1.5 : 2; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke() }
    k = 0
    for (let y = g.cell; y < h; y += g.cell) { k++; ctx.strokeStyle = k % 5 ? GRID_MINOR : GRID_MAJOR; ctx.lineWidth = k % 5 ? 1.5 : 2; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke() }
  } else {
    let i = 0
    for (let x = g.cell; x < w; x += g.cell) { i++; let k = 0; for (let y = g.cell; y < h; y += g.cell) { k++; const major = i % 5 === 0 && k % 5 === 0; ctx.fillStyle = major ? GRID_MAJOR : GRID_DOT; ctx.beginPath(); ctx.arc(x, y, major ? 3.5 : 2.5, 0, Math.PI * 2); ctx.fill() } }
  }
  ctx.restore()
}
