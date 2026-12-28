import type { Mark, Photo, SketchGrid } from '../db'
import { drawGrid, fontOf, labelBox, measureGeom, penPath, sizeLabel, strokeOf } from './marks'
export { measureGeom } from './marks'

/*
 * Mark 20 Dec: marks drawn onto the picture as one PNG (the vault's <photo>.annotated.png), so a sketch or a marked
 * photo reads anywhere, not only in this app. Same look as components/PhotoMarks.tsx: dark outline, then the colour.
 */

function drawMarks(ctx: CanvasRenderingContext2D, marks: Mark[], width: number, height: number, grid?: SketchGrid) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  const label = (fs: number, s: string, x: number, y: number, color: string, anchor: 'middle' | 'start' | 'end', baseline: 'middle' | 'alphabetic') => {
    const b = labelBox(s, x, y, fs, anchor, baseline)
    ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, b.r); ctx.fill()
    ctx.font = `700 ${fs}px "Atkinson Hyperlegible", "Inter Variable", sans-serif`; ctx.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left'; ctx.textBaseline = baseline
    ctx.fillStyle = color; ctx.fillText(s, x, y)
  }
  for (const m of marks) {
    const sw = strokeOf(width, height, m), fs = fontOf(width, height, m)
    if (m.kind === 'text') { label(fs, m.text, m.x, m.y, m.color, 'start', 'alphabetic'); continue }
    if (m.kind === 'pen') {
      const p = new Path2D(penPath(m.points, sw))
      ctx.lineWidth = sw * 0.5; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.stroke(p)
      ctx.fillStyle = m.color; ctx.fill(p); continue
    }
    for (const l of [{ c: 'rgba(0,0,0,0.75)', w: sw * 2.2 }, { c: m.color, w: sw }]) {
      ctx.strokeStyle = l.c; ctx.lineWidth = l.w; ctx.beginPath()
      if (m.kind === 'arrow') {
        const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), h = sw * 6
        ctx.moveTo(m.x1, m.y1); ctx.lineTo(m.x2, m.y2)
        ctx.moveTo(m.x2 - h * Math.cos(a + 0.5), m.y2 - h * Math.sin(a + 0.5)); ctx.lineTo(m.x2, m.y2)
        ctx.lineTo(m.x2 - h * Math.cos(a - 0.5), m.y2 - h * Math.sin(a - 0.5))
      } else if (m.kind === 'circle') ctx.arc(m.cx, m.cy, m.r, 0, Math.PI * 2)
      else if (m.kind === 'line') { ctx.moveTo(m.x1, m.y1); ctx.lineTo(m.x2, m.y2) }
      else if (m.kind === 'box') ctx.rect(m.x, m.y, m.w, m.h)
      else for (const [a, b, c, d] of measureGeom(m, sw, width, fs).lines) { ctx.moveTo(a, b); ctx.lineTo(c, d) }
      ctx.stroke()
    }
    if (m.kind === 'measure' && m.label) { const g = measureGeom(m, sw, width, fs); label(fs, m.label, g.lx, g.ly, m.color, g.anchor, 'middle') }
    if (grid && grid.style !== 'plain' && m.kind === 'line') label(fs, sizeLabel(Math.hypot(m.x2 - m.x1, m.y2 - m.y1), grid), (m.x1 + m.x2) / 2, (m.y1 + m.y2) / 2 - fs * 1.1, m.color, 'middle', 'middle')
    if (grid && grid.style !== 'plain' && m.kind === 'box') label(fs, `${sizeLabel(Math.abs(m.w), grid)} × ${sizeLabel(Math.abs(m.h), grid)}`, Math.min(m.x, m.x + m.w) + Math.abs(m.w) / 2, Math.min(m.y, m.y + m.h) - fs * 0.9, m.color, 'middle', 'middle')
  }
}

/** The photo with its marks drawn on, as a PNG. Undefined when there are no marks or the browser can't decode it. */
export async function flattenPhoto(p: Photo): Promise<Blob | undefined> {
  if ((!p.marks?.length && !p.grid) || typeof document === 'undefined') return undefined
  try {
    const bmp = await createImageBitmap(p.blob)
    const w = p.width ?? bmp.width, h = p.height ?? bmp.height
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const ctx = c.getContext('2d')!
    ctx.drawImage(bmp, 0, 0, w, h); bmp.close()
    if (p.grid) drawGrid(ctx, p.grid, w, h)
    drawMarks(ctx, p.marks ?? [], w, h, p.grid)
    return await new Promise<Blob | undefined>((res) => c.toBlob((b) => res(b ?? undefined), 'image/png'))
  } catch { return undefined }
}

// Rebuilt only when the marks change, so the live folder mirror doesn't redraw every photo on every save.
const cache = new Map<string, { sig: string; blob: Blob }>()
export async function flattenedCached(p: Photo) {
  const sig = `${p.blob.size}|${JSON.stringify(p.marks ?? [])}|${JSON.stringify(p.grid ?? '')}`
  const hit = cache.get(p.id)
  if (hit?.sig === sig) return hit.blob
  const blob = await flattenPhoto(p)
  if (blob) cache.set(p.id, { sig, blob })
  return blob
}
