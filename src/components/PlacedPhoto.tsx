import { useLayoutEffect, useRef, useState } from 'react'
import type { PhotoPos } from '../db'

export const centred: PhotoPos = { x: 0.5, y: 0.5, z: 1 }

/**
 * Where a picture of nw×nh goes in a W×H frame: the point (x, y) of the picture in the middle, z times the size
 * that just covers. Moved back as far as needed so no edge is ever empty.
 */
export function placeIn(W: number, H: number, nw: number, nh: number, pos: PhotoPos = centred) {
  const s = Math.max(W / nw, H / nh) * Math.max(1, pos.z), width = nw * s, height = nh * s
  const inside = (at: number, room: number) => Math.min(0, Math.max(room, at))
  return { width, height, left: inside(W / 2 - pos.x * width, W - width), top: inside(H / 2 - pos.y * height, H - height) }
}

/** A photo filling its parent, whatever shape that is, placed as saved. No position = centred. */
export function PlacedPhoto({ url, pos, alt = '' }: { url: string; pos?: PhotoPos; alt?: string }) {
  const frame = useRef<HTMLSpanElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [size, setSize] = useState({ url: '', w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = frame.current!
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const ready = size.url === url && size.w > 0 && box.w > 0
  return (
    <span ref={frame} className="absolute inset-0 block overflow-hidden">
      <img src={url} alt={alt} draggable={false} onLoad={(e) => setSize({ url, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        className={ready ? 'absolute max-w-none' : 'absolute inset-0 w-full h-full object-cover'} style={ready ? placeIn(box.w, box.h, size.w, size.h, pos) : undefined} />
    </span>
  )
}
