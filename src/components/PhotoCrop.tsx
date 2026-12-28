import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import type { PhotoPos, Vehicle } from '../db'
import type { CardInfo } from '../lib/vehicleLines'
import { useBackCloses } from '../lib/backCloses'
import { useScrollLock } from '../lib/scrollLock'
import { Icon } from './Icon'
import { centred, placeIn } from './PlacedPhoto'
import { CardWords } from './VehiclePic'
import { tr } from '../i18n'

const MAX = 4

/**
 * "Position photo" (design/screens T8): the whole picture is kept; this only chooses where it sits on the card.
 * Drag to move, two fingers, the slider or the wheel to zoom. It is the card itself, with the words that lie over the photo.
 */
export function PhotoCrop({ photo, start, v, info, onDone, onCancel }: { photo: Blob; start?: PhotoPos; /** as it is typed now */ v: Pick<Vehicle, 'nickname' | 'reg' | 'mileage' | 'unit'>; info: CardInfo; onDone: (pos: PhotoPos) => void; onCancel: () => void }) {
  useBackCloses(true, onCancel)
  useScrollLock(true)
  const [frame, setFrame] = useState<HTMLDivElement | null>(null)
  const [img, setImg] = useState<{ url: string; w: number; h: number }>()
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [pos, setPos] = useState<PhotoPos>(start ?? centred)
  const fingers = useRef(new Map<number, { x: number; y: number }>())

  useEffect(() => {
    const url = URL.createObjectURL(photo), i = new Image()
    i.onload = () => setImg({ url, w: i.naturalWidth, h: i.naturalHeight })
    i.src = url
    return () => URL.revokeObjectURL(url)
  }, [photo])
  useEffect(() => {
    if (!frame) return
    const ro = new ResizeObserver(() => setBox({ w: frame.clientWidth, h: frame.clientHeight }))
    ro.observe(frame)
    return () => ro.disconnect()
  }, [frame])

  const ready = !!img && box.w > 0

  /** Moves the picture by (dx, dy) and zooms by `by`, keeping the point under (cx, cy) under the fingers. */
  function change(dx: number, dy: number, by = 1, cx = box.w / 2, cy = box.h / 2) {
    if (!img || !box.w) return
    setPos((o) => {
      const a = placeIn(box.w, box.h, img.w, img.h, o)
      const z = Math.min(MAX, Math.max(1, o.z * by)), k = z / o.z
      const width = a.width * k, height = a.height * k
      // What is in the middle afterwards, read back from where the picture's corner ends up.
      const inside = (at: number, room: number) => Math.min(0, Math.max(room, at))
      const left = inside(cx - (cx - a.left) * k + dx, box.w - width), top = inside(cy - (cy - a.top) * k + dy, box.h - height)
      return { x: (box.w / 2 - left) / width, y: (box.h / 2 - top) / height, z }
    })
  }
  const at = (x: number, y: number) => { const r = frame!.getBoundingClientRect(); return [x - r.left, y - r.top] as const }
  const down = (e: RPointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }) }
  const move = (e: RPointerEvent) => {
    const prev = fingers.current.get(e.pointerId)
    if (!prev) return
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1]
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (!other) return change(e.clientX - prev.x, e.clientY - prev.y)
    if (fingers.current.size > 2) return
    const was = Math.hypot(prev.x - other.x, prev.y - other.y), is = Math.hypot(e.clientX - other.x, e.clientY - other.y)
    const [cx, cy] = at((e.clientX + other.x) / 2, (e.clientY + other.y) / 2)
    if (was > 0) change((e.clientX - prev.x) / 2, (e.clientY - prev.y) / 2, is / was, cx, cy)
  }
  const up = (e: RPointerEvent) => void fingers.current.delete(e.pointerId)
  const step = (by: number) => change(0, 0, by)
  const sign = 'w-11 h-11 shrink-0 flex items-center justify-center text-2xl text-muted'

  return (
    <Dialog.Root open modal={false}>
      <Dialog.Portal>
        <Dialog.Content aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => { e.preventDefault(); onCancel() }}
          className="fixed inset-0 z-40 bg-base-100 flex flex-col outline-none pointer-events-auto">
          <header className="flex items-start gap-2 px-4 pt-[calc(14px+env(safe-area-inset-top))] pb-2 w-full max-w-2xl mx-auto">
            <button type="button" onClick={onCancel} aria-label={tr('Back')} className="w-11 h-11 -ms-2 shrink-0 flex items-center justify-center"><Icon name="arrowBack" /></button>
            <div className="min-w-0">
              <Dialog.Title className="text-[26px] leading-tight font-display font-bold break-words">{tr('Position photo')}</Dialog.Title>
              <p className="text-sm text-muted">{tr('Drag to move, pinch to zoom')}</p>
            </div>
          </header>
          <div className="flex-1 overflow-y-auto px-4 w-full max-w-2xl mx-auto">
            <div ref={setFrame} className="vpic vpic-photo touch-none select-none cursor-grab"
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
              onWheel={(e) => { const [cx, cy] = at(e.clientX, e.clientY); change(0, 0, e.deltaY < 0 ? 1.1 : 1 / 1.1, cx, cy) }}>
              {ready && <img src={img.url} alt="" draggable={false} className="absolute max-w-none pointer-events-none" style={placeIn(box.w, box.h, img.w, img.h, pos)} />}
              <span className="pointer-events-none"><CardWords v={v} info={info} /></span>
            </div>
            <p className="text-muted text-[15px] mt-3 mb-2">{tr('This is how it looks on Vehicles.')}</p>
            <div className="flex items-center gap-2">
              <button type="button" className={sign} aria-label={tr('Zoom out')} onClick={() => step(1 / 1.2)}>−</button>
              <input type="range" className="range range-sm flex-1 min-w-0" aria-label={tr('Zoom')} min={1} max={MAX} step={0.01} value={pos.z} onChange={(e) => step(Number(e.target.value) / pos.z)} />
              <button type="button" className={sign} aria-label={tr('Zoom in')} onClick={() => step(1.2)}>+</button>
            </div>
          </div>
          <div className="px-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom))] w-full max-w-2xl mx-auto">
            <button type="button" className="btn btn-primary w-full !rounded-[10px]" disabled={!ready} onClick={() => onDone(pos)}>{tr('Save')}</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
