import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { tr } from '../i18n'

/**
 * Mark (K's feedback: "should let me crop the photo"): drag to move, slider (or two fingers / wheel) to zoom,
 * inside a 16:9 frame like the Garage card. Saves a 1280×720 JPEG.
 */
const OUT_W = 1280, OUT_H = 720
type View = { z: number; x: number; y: number } // zoom ≥ 1, offset of the image's top-left in frame px

export function PhotoCrop({ file, onDone, onCancel }: { file: File; onDone: (b: Blob) => void; onCancel: () => void }) {
  const frame = useRef<HTMLDivElement>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [url, setUrl] = useState('')
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [v, setV] = useState<View>({ z: 1, x: 0, y: 0 })
  const drag = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<number | null>(null)

  useEffect(() => {
    const u = URL.createObjectURL(file); setUrl(u)
    const i = new Image(); i.onload = () => setImg(i); i.src = u
    return () => URL.revokeObjectURL(u)
  }, [file])
  useEffect(() => {
    const el = frame.current; if (!el) return
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el); return () => ro.disconnect()
  }, [])

  const base = img && box.w ? Math.max(box.w / img.naturalWidth, box.h / img.naturalHeight) : 1
  // Keep the photo covering the frame: no empty edges.
  const clamp = (n: View): View => {
    if (!img) return n
    const s = base * n.z, dw = img.naturalWidth * s, dh = img.naturalHeight * s
    return { z: n.z, x: Math.min(0, Math.max(box.w - dw, n.x)), y: Math.min(0, Math.max(box.h - dh, n.y)) }
  }
  // Centre the photo once it and the frame are known.
  useEffect(() => {
    if (!img || !box.w) return
    const s = base
    setV({ z: 1, x: (box.w - img.naturalWidth * s) / 2, y: (box.h - img.naturalHeight * s) / 2 })
  }, [img, box.w, box.h, base])

  // Zoom around a point in the frame (its centre for the slider).
  const zoomTo = (z: number, cx = box.w / 2, cy = box.h / 2) => setV((o) => {
    const nz = Math.min(4, Math.max(1, z)), k = nz / o.z
    return clamp({ z: nz, x: cx - (cx - o.x) * k, y: cy - (cy - o.y) * k })
  })

  const down = (e: RPointerEvent) => { (e.target as Element).setPointerCapture(e.pointerId); drag.current.set(e.pointerId, { x: e.clientX, y: e.clientY }) }
  const move = (e: RPointerEvent) => {
    const prev = drag.current.get(e.pointerId); if (!prev) return
    drag.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...drag.current.values()]
    if (pts.length === 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      if (pinch.current) { const r = frame.current!.getBoundingClientRect(); zoomTo(v.z * (d / pinch.current), (pts[0].x + pts[1].x) / 2 - r.left, (pts[0].y + pts[1].y) / 2 - r.top) }
      pinch.current = d
      return
    }
    setV((o) => clamp({ ...o, x: o.x + e.clientX - prev.x, y: o.y + e.clientY - prev.y }))
  }
  const up = (e: RPointerEvent) => { drag.current.delete(e.pointerId); if (drag.current.size < 2) pinch.current = null }

  async function save() {
    if (!img) return
    const s = base * v.z
    const c = document.createElement('canvas'); c.width = OUT_W; c.height = OUT_H
    c.getContext('2d')!.drawImage(img, -v.x / s, -v.y / s, box.w / s, box.h / s, 0, 0, OUT_W, OUT_H)
    const b = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.85))
    if (b) onDone(b)
  }

  const s = base * v.z
  return (
    <div>
      <p className="text-muted mb-2">{tr('Drag to move it. Zoom to fit what you want on the card.')}</p>
      <div ref={frame} className="relative w-full aspect-video overflow-hidden rounded-[20px] bg-neutral touch-none select-none cursor-grab mb-3"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(e) => { const r = frame.current!.getBoundingClientRect(); zoomTo(v.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top) }}>
        {img && url && <img src={url} alt="" draggable={false} className="absolute top-0 left-0 max-w-none origin-top-left pointer-events-none"
          style={{ width: img.naturalWidth * s, height: img.naturalHeight * s, transform: `translate(${v.x}px, ${v.y}px)` }} />}
      </div>
      <label className="flex items-center gap-3 min-h-12 mb-3">
        <span className="text-muted">{tr('Zoom')}</span>
        <input type="range" className="range range-sm flex-1" min={1} max={4} step={0.01} value={v.z} onChange={(e) => zoomTo(Number(e.target.value))} />
      </label>
      <div className="flex flex-wrap gap-[10px]">
        <button type="button" className="btn btn-primary" disabled={!img} onClick={() => void save()}>{tr('Use photo')}</button>
        <button type="button" className="btn btn-tonal" onClick={onCancel}>{tr('Choose another')}</button>
      </div>
    </div>
  )
}
