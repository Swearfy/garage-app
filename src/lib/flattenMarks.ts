import type { Mark, Photo } from '../db'

/*
 * Mark 20 Dec: marks drawn onto the picture as one PNG (the vault's <photo>.annotated.png), so a sketch or a marked
 * photo reads anywhere, not only in this app. Same look as components/PhotoMarks.tsx: dark outline, then the colour.
 */

/**
 * Measuring line: the line, a tick across each end, and where its label sits. Flat-ish lines: label centred above
 * the middle. Steep lines: label beside the middle, on the left unless that runs off the picture.
 */
export function measureGeom(m: Extract<Mark, { kind: 'measure' }>, sw: number, width = Infinity) {
  const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), t = sw * 4
  const nx = -Math.sin(a), ny = Math.cos(a)
  const tick = (x: number, y: number) => [x - nx * t, y - ny * t, x + nx * t, y + ny * t]
  const mx = (m.x1 + m.x2) / 2, my = (m.y1 + m.y2) / 2
  const lines = [[m.x1, m.y1, m.x2, m.y2], tick(m.x1, m.y1), tick(m.x2, m.y2)]
  if (Math.abs(Math.cos(a)) >= 0.5) { const side = ny > 0 ? -1 : 1, off = sw * 9; return { lines, lx: mx + nx * off * side, ly: my + ny * off * side, anchor: 'middle' as const } }
  const labelW = (m.label?.length ?? 0) * sw * 7 * 0.6, gap = sw * 6
  return mx - gap - labelW > 0 ? { lines, lx: mx - gap, ly: my, anchor: 'end' as const } : { lines, lx: Math.min(mx + gap, width - labelW), ly: my, anchor: 'start' as const }
}

function drawMarks(ctx: CanvasRenderingContext2D, marks: Mark[], width: number, height: number) {
  const sw = Math.max(width, height) / 160, fs = sw * 7
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  const font = `700 ${fs}px "Atkinson Hyperlegible", "Inter Variable", sans-serif`
  const text = (s: string, x: number, y: number, color: string, anchor?: 'middle' | 'start' | 'end') => {
    ctx.font = font; ctx.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left'; ctx.textBaseline = anchor ? 'middle' : 'alphabetic'
    ctx.lineWidth = sw * 1.6; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.strokeText(s, x, y)
    ctx.fillStyle = color; ctx.fillText(s, x, y)
  }
  for (const m of marks) {
    if (m.kind === 'text') { text(m.text, m.x, m.y, m.color); continue }
    for (const l of [{ c: 'rgba(0,0,0,0.75)', w: sw * 2.2 }, { c: m.color, w: sw }]) {
      ctx.strokeStyle = l.c; ctx.lineWidth = l.w; ctx.beginPath()
      if (m.kind === 'arrow') {
        const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), h = sw * 6
        ctx.moveTo(m.x1, m.y1); ctx.lineTo(m.x2, m.y2)
        ctx.moveTo(m.x2 - h * Math.cos(a + 0.5), m.y2 - h * Math.sin(a + 0.5)); ctx.lineTo(m.x2, m.y2)
        ctx.lineTo(m.x2 - h * Math.cos(a - 0.5), m.y2 - h * Math.sin(a - 0.5))
      } else if (m.kind === 'circle') ctx.arc(m.cx, m.cy, m.r, 0, Math.PI * 2)
      else if (m.kind === 'pen') { for (let i = 0; i < m.points.length; i += 2) (i ? ctx.lineTo : ctx.moveTo).call(ctx, m.points[i], m.points[i + 1]) }
      else for (const [a, b, c, d] of measureGeom(m, sw).lines) { ctx.moveTo(a, b); ctx.lineTo(c, d) }
      ctx.stroke()
    }
    if (m.kind === 'measure' && m.label) { const g = measureGeom(m, sw, width); text(m.label, g.lx, g.ly, m.color, g.anchor) }
  }
}

/** The photo with its marks drawn on, as a PNG. Undefined when there are no marks or the browser can't decode it. */
export async function flattenPhoto(p: Photo): Promise<Blob | undefined> {
  if (!p.marks?.length || typeof document === 'undefined') return undefined
  try {
    const bmp = await createImageBitmap(p.blob)
    const w = p.width ?? bmp.width, h = p.height ?? bmp.height
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const ctx = c.getContext('2d')!
    ctx.drawImage(bmp, 0, 0, w, h); bmp.close()
    drawMarks(ctx, p.marks, w, h)
    return await new Promise<Blob | undefined>((res) => c.toBlob((b) => res(b ?? undefined), 'image/png'))
  } catch { return undefined }
}

// Rebuilt only when the marks change, so the live folder mirror doesn't redraw every photo on every save.
const cache = new Map<string, { sig: string; blob: Blob }>()
export async function flattenedCached(p: Photo) {
  const sig = `${p.blob.size}|${JSON.stringify(p.marks ?? [])}`
  const hit = cache.get(p.id)
  if (hit?.sig === sig) return hit.blob
  const blob = await flattenPhoto(p)
  if (blob) cache.set(p.id, { sig, blob })
  return blob
}
