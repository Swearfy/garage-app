import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import type { Mark, Photo, SketchGrid } from '../db'
import { PhotoMarks } from './PhotoMarks'
import { Icon, type IconName } from './Icon'
import { dismissToast } from './inplace'
import { MenuButton } from './MenuButton'
import { usePhotoUrl } from '../lib/usePhoto'
import { bbox, fontOf, keepLabelIn, MEDIUM, rememberGrid, shift, sizeLabel, snap, strokeOf, thickOf } from '../lib/marks'
import { tr } from '../i18n'

/*
 * The drawing page (PAGE-RULES X7): the photo fills the screen, Close, Undo and Save lie over it, and one bar at the
 * bottom holds the colours, the thickness and the tools. One finger draws; two fingers pinch and pan.
 * The same editor draws on a grid instead of a photo (sketch): lines, boxes and measures snap and print their size.
 */

type Tool = 'move' | 'pen' | 'arrow' | 'circle' | 'text' | 'measure' | 'line' | 'box'
export interface Draft { marks: Mark[]; caption: string; name: string; grid?: SketchGrid }

const COLOURS = [
  { v: '#FFD166', label: tr('Yellow') }, { v: '#FF5A4D', label: tr('Red') }, { v: '#6FD08C', label: tr('Green') },
  { v: '#6CB6FF', label: tr('Blue') }, { v: '#FFFFFF', label: tr('White') }, { v: '#111111', label: tr('Black') },
]
/** The yellow of before the new colours. */
const OLD_YELLOW = '#FFD54A'
const THICKEST = 24
const TOOL: Record<Tool, { icon: IconName; label: string }> = {
  move: { icon: 'toolMove', label: tr('Move') }, pen: { icon: 'toolPen', label: tr('Pen') }, arrow: { icon: 'toolArrow', label: tr('Arrow') },
  circle: { icon: 'toolCircle', label: tr('Circle') }, text: { icon: 'toolText', label: tr('Text') }, measure: { icon: 'straighten', label: tr('Measure') },
  line: { icon: 'toolLine', label: tr('Line') }, box: { icon: 'toolBox', label: tr('Box') },
}
const remembered = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(`garage.draw.${k}`); return v ? (JSON.parse(v) as T) : d } catch { return d } }
const remember = (k: string, v: unknown) => localStorage.setItem(`garage.draw.${k}`, JSON.stringify(v))

export function DrawEditor({ photos, drafts, setDraft, index, setIndex, onClose, onSave, onDelete, onMove }: {
  photos: Photo[]; drafts: Record<string, Draft>; setDraft: (id: string, d: Draft) => void
  index: number; setIndex: (i: number) => void
  onClose: () => void; onSave: () => void; onDelete: (p: Photo) => void
  /** A project's picture can go under another step. */ onMove?: (p: Photo) => void
}) {
  const photo = photos[index]
  const d = drafts[photo.id]
  const sketch = !!photo.sketch
  const dock: Tool[] = sketch ? ['move', 'pen', 'line', 'box', 'text', 'measure'] : ['move', 'pen', 'arrow', 'circle', 'text', 'measure']
  const [tool, setToolRaw] = useState<Tool>(() => { const t = remembered<Tool>('tool', 'pen'); return dock.includes(t) ? t : 'pen' })
  const setTool = (t: Tool) => { setToolRaw(t); remember('tool', t); setSel(null); setTextAt(null); setCaptioning(false) }
  const [color, setColorRaw] = useState<string>(() => { const c = remembered('colour', COLOURS[0].v); return c === OLD_YELLOW ? COLOURS[0].v : c })
  const [thick, setThickRaw] = useState<number>(() => remembered('thick', MEDIUM))
  const [captioning, setCaptioning] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [sel, setSel] = useState<number | null>(null)
  const [draft, setDraftMark] = useState<Mark | null>(null)
  const [textAt, setTextAt] = useState<{ x: number; y: number; /** its place in the drawing, once something is typed */ at?: number } | null>(null)
  const [text, setText] = useState('')
  const [gridOpen, setGridOpen] = useState(false)
  const marks = d.marks
  // What the drawing was before each change, per photo, for Undo. One long change (a drag, the slider, typing) is one step.
  const past = useRef<Record<string, Mark[][]>>({}), lastKey = useRef<string>(undefined)
  const [, redraw] = useState(0)
  const setMarks = (m: Mark[], key?: string) => {
    if (!key || key !== lastKey.current) (past.current[photo.id] ??= []).push(marks)
    lastKey.current = key
    setDraft(photo.id, { ...d, marks: m })
  }
  const update = (i: number, m: Mark, key?: string) => setMarks(marks.map((x, k) => (k === i ? m : x)), key && `${key} ${i}`)
  function undo() {
    const was = past.current[photo.id]?.pop()
    lastKey.current = undefined; setSel(null); setTextAt(null)
    if (was) setDraft(photo.id, { ...d, marks: was }); else redraw((n) => n + 1)
  }
  /** A new label stands in the picture while it is typed, so Save or a tap elsewhere never loses it. */
  function typeLabel(typed: string) {
    setText(typed)
    if (!textAt) return
    const words = typed.trim(), { at, x, y } = textAt
    const rest = at == null ? marks : marks.filter((_, k) => k !== at)
    if (!words) { if (at != null) { setMarks(rest, 'new label'); setTextAt({ x, y }) } return }
    setMarks([...rest, keepLabelIn({ kind: 'text', color, thick, x, y, text: words }, w, h)], 'new label')
    setTextAt({ x, y, at: rest.length })
  }
  /** On what is selected as well: that is what they are looking at. */
  const pickColour = (v: string, key?: string) => { setColorRaw(v); remember('colour', v); if (sel != null) update(sel, { ...marks[sel], color: v }, key) }
  const pickThick = (v: number) => { setThickRaw(v); remember('thick', v); if (sel != null) update(sel, { ...marks[sel], thick: v }, 'thick') }
  /** Selecting something shows its own colour and thickness in the bar. */
  const select = (i: number | null) => { setSel(i); if (i != null) { setColorRaw(marks[i].color === OLD_YELLOW ? COLOURS[0].v : marks[i].color); setThickRaw(thickOf(marks[i])) } }
  const w = photo.width ?? 1280, h = photo.height ?? 960
  const sw = strokeOf(w, h), pad = sw * 4
  const around = (m: Mark) => bbox(m, fontOf(w, h, m))
  const g = sketch ? d.grid : undefined
  const url = usePhotoUrl(photo.id)

  // ---- fit the picture into the stage, then zoom/pan on top ----
  const stage = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ z: 1, x: 0, y: 0 })
  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => { const r = el.getBoundingClientRect(); const s = Math.min(r.width / w, r.height / h); setFit({ w: w * s, h: h * s }) }
    measure()
    const ro = new ResizeObserver(measure); ro.observe(el)
    return () => ro.disconnect()
  }, [w, h])
  useEffect(() => { setView({ z: 1, x: 0, y: 0 }); setSel(null); setTextAt(null); setCaptioning(false) }, [photo.id])

  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ dist: number; mx: number; my: number; view: typeof view } | null>(null)
  const dragging = useRef<{ x: number; y: number; orig: Mark } | null>(null)

  const pt = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return { x: Math.round(((e.clientX - r.left) / r.width) * w), y: Math.round(((e.clientY - r.top) / r.height) * h) }
  }
  const hit = (p: { x: number; y: number }) => {
    for (let i = marks.length - 1; i >= 0; i--) {
      const b = around(marks[i])
      if (p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad) return i
    }
    return null
  }
  const two = () => { const [a, b] = [...pointers.current.values()]; return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 } }

  function down(e: PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    setCaptioning(false)
    if (pointers.current.size === 2) { setDraftMark(null); dragging.current = null; pinch.current = { ...two(), view }; return }
    if (pointers.current.size > 2) return
    const p0 = pt(e), p = { x: snap(p0.x, g), y: snap(p0.y, g) }
    if (tool === 'move' || tool === 'text') {
      const i = hit(p0)
      if (i != null && (tool === 'move' || marks[i].kind === 'text')) { select(i); setTextAt(null); lastKey.current = undefined; dragging.current = { x: p0.x, y: p0.y, orig: marks[i] }; return }
      if (tool === 'move') { setSel(null); return }
      lastKey.current = undefined; setSel(null); setTextAt(p0); setText(''); return
    }
    setSel(null)
    const base = { color, thick }
    if (tool === 'arrow') setDraftMark({ ...base, kind: 'arrow', x1: p.x, y1: p.y, x2: p.x, y2: p.y })
    if (tool === 'line') setDraftMark({ ...base, kind: 'line', x1: p.x, y1: p.y, x2: p.x, y2: p.y })
    if (tool === 'measure') setDraftMark({ ...base, kind: 'measure', x1: p.x, y1: p.y, x2: p.x, y2: p.y })
    if (tool === 'circle') setDraftMark({ ...base, kind: 'circle', cx: p.x, cy: p.y, r: 0 })
    if (tool === 'box') setDraftMark({ ...base, kind: 'box', x: p.x, y: p.y, w: 0, h: 0 })
    if (tool === 'pen') setDraftMark({ ...base, kind: 'pen', points: [p0.x, p0.y] })
  }
  function move(e: PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size >= 2) {
      const now = two(), st = pinch.current
      const z = Math.min(5, Math.max(1, st.view.z * (now.dist / st.dist)))
      setView({ z, x: z === 1 ? 0 : st.view.x + (now.mx - st.mx), y: z === 1 ? 0 : st.view.y + (now.my - st.my) })
      return
    }
    const p0 = pt(e), p = { x: snap(p0.x, g), y: snap(p0.y, g) }
    if (dragging.current && sel != null) {
      const dx = snap(p0.x - dragging.current.x, g), dy = snap(p0.y - dragging.current.y, g)
      if (dx || dy || lastKey.current) update(sel, shift(dragging.current.orig, dx, dy), 'drag'); return
    }
    if (!draft) return
    if (draft.kind === 'arrow' || draft.kind === 'line' || draft.kind === 'measure') setDraftMark({ ...draft, x2: p.x, y2: p.y })
    if (draft.kind === 'circle') setDraftMark({ ...draft, r: Math.round(Math.hypot(p.x - draft.cx, p.y - draft.cy)) })
    if (draft.kind === 'box') setDraftMark({ ...draft, w: p.x - draft.x, h: p.y - draft.y })
    if (draft.kind === 'pen') setDraftMark({ ...draft, points: [...draft.points, p0.x, p0.y] })
  }
  function up(e: PointerEvent) {
    pointers.current.delete(e.pointerId)
    if (pinch.current) { if (pointers.current.size < 2) pinch.current = null; return }
    dragging.current = null; lastKey.current = undefined
    if (!draft) return
    const len = (draft.kind === 'arrow' || draft.kind === 'line' || draft.kind === 'measure') ? Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) : 99
    const tiny = len < 10 || (draft.kind === 'circle' && draft.r < 8) || (draft.kind === 'box' && (Math.abs(draft.w) < 8 || Math.abs(draft.h) < 8))
    if (!tiny) {
      // On a sketch the size comes from the grid's scale (you can still change it); on a photo you type it.
      let m = draft
      if (m.kind === 'measure' && g && g.style !== 'plain') m = { ...m, label: sizeLabel(len, g) }
      setMarks([...marks, m])
      if (m.kind === 'measure' && !m.label) { setSel(marks.length); setToolRaw('move') }
    }
    setDraftMark(null)
  }

  // Long-press a dock button to see its name.
  // The last page's message would lie over the menu, and its Undo could take away the photo being drawn on.
  useEffect(() => dismissToast(), [])
  const press = useRef<number>(0)
  const holdName = (name: string) => ({
    onPointerDown: () => { clearTimeout(press.current); press.current = window.setTimeout(() => setHint(name), 450) },
    onPointerUp: () => { clearTimeout(press.current); setTimeout(() => setHint(null), 900) },
    onPointerLeave: () => clearTimeout(press.current),
  })

  const selMark = sel != null ? marks[sel] : undefined
  const zoomed = view.z > 1.01, narrow = innerWidth < 376
  const chip = 'min-h-11 min-w-11 rounded-[10px] flex items-center justify-center'
  const over = `${chip} bg-[#000000B8] text-white`   // readable over any photo
  const counter = photos.length > 1 ? tr('{i} of {n}', { i: index + 1, n: photos.length }) : ''

  return (
    <div className="fixed inset-0 z-30 bg-black text-white flex flex-col select-none" role="dialog" data-editor aria-modal="true" aria-label={sketch ? tr('Sketch') : tr('Photo')}>
      {/* A sketch starts under the bar, on a phone under two: its name has a line of its own there. */}
      <div ref={stage} className={`relative flex-1 min-h-0 overflow-hidden flex items-center justify-center touch-none ${sketch ? 'mt-[calc(60px+env(safe-area-inset-top))] max-[479px]:mt-[calc(108px+env(safe-area-inset-top))]' : ''}`}
        onMouseDown={(e) => e.preventDefault() /* or the box a tap opens loses its cursor again */} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div ref={box} className="relative shrink-0" style={{ width: fit.w, height: fit.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, transformOrigin: 'center' }}>
          {url && <img src={url} alt={d.caption || ''} className="absolute inset-0 w-full h-full" draggable={false} />}
          <PhotoMarks marks={draft ? [...marks, draft] : marks} width={w} height={h} grid={g} />
          {selMark && (() => { const b = around(selMark); return (
            <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
              <rect x={b.x - pad} y={b.y - pad} width={b.w + pad * 2} height={b.h + pad * 2} rx={sw * 2} fill="none" stroke="#fff" strokeWidth={sw * 0.8} strokeDasharray={`${sw * 3} ${sw * 2}`} />
            </svg>) })()}
        </div>
        {zoomed && <span className={`absolute ${sketch ? 'top-2' : 'top-[calc(68px+env(safe-area-inset-top))]'} right-3 rounded-md bg-[#000000B8] px-2 py-1 text-xs font-bold`}>{tr('Zoom {n}×', { n: Math.round(view.z * 10) / 10 })}</span>}
        {g && g.style !== 'plain' && !selMark && !textAt && <button type="button" className="absolute bottom-2 left-3 rounded-[10px] bg-[#000000D0] border border-[#FFFFFF40] px-3 text-sm font-semibold min-h-11 inline-flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()} onClick={() => setGridOpen(true)}><Icon name="grid" size={16} />{tr('1 square = {n} {unit}', { n: g.scale, unit: g.unit })}</button>}
      </div>

      {/* Over the photo: Close, a sketch's name, ⋯, Undo, Save. */}
      <div className="absolute inset-x-0 top-0 z-10 flex flex-wrap items-center gap-2 px-3 pt-[calc(8px+env(safe-area-inset-top))] pointer-events-none [&>*]:pointer-events-auto">
        <button type="button" className={over} aria-label={tr('Close without saving')} onClick={onClose}><Icon name="close" /></button>
        {sketch
          ? <><input className="min-w-0 w-[360px] max-[479px]:order-last max-[479px]:w-full bg-[#1E1C26] border border-[#FFFFFF40] text-base font-semibold px-3 min-h-11 rounded-[10px] placeholder:text-[#B5B0C4] focus:outline focus:outline-1 focus:outline-primary" aria-label={tr('Sketch name')} placeholder={tr('Name')}
              value={d.name} onChange={(e) => setDraft(photo.id, { ...d, name: e.target.value })} /><span className="flex-1 !pointer-events-none" /></>
          : <span className="flex-1 !pointer-events-none text-center">{counter && <span className="max-[399px]:hidden whitespace-nowrap rounded-md bg-[#000000B8] px-2 py-1 text-sm">{counter}</span>}</span>}
        <MenuButton label={tr('More')} className={over} options={[
          ...(!sketch && narrow ? [{ value: 'caption', label: tr('Caption'), icon: 'noteCard' as const }] : []),
          ...(sketch ? [{ value: 'grid', label: tr('Grid and scale'), icon: 'grid' as const }] : []),
          ...(onMove ? [{ value: 'move', label: tr('Move to step'), icon: 'checklist' as const }] : []),
          ...(marks.length ? [{ value: 'clear', label: tr('Clear drawing'), icon: 'close' as const }] : []),
          { value: 'delete', label: sketch ? tr('Delete this sketch') : tr('Delete this photo'), icon: 'trash' as const, tint: 'text-error' },
        ]} onPick={(v) => {
          if (v === 'caption') setCaptioning(true)
          if (v === 'grid') setGridOpen(true)
          if (v === 'move') onMove!(photo)
          if (v === 'clear') { setSel(null); setMarks([]) }
          if (v === 'delete') onDelete(photo)
        }}><Icon name="more" /></MenuButton>
        <button type="button" className={`${over} disabled:text-white/40`} aria-label={tr('Undo')} disabled={!past.current[photo.id]?.length} onClick={undo}><Icon name="undo" /></button>
        <button type="button" className="btn btn-primary !min-h-11 !h-11 px-4 !rounded-[10px]" onClick={onSave}>{photos.length > 1 ? <><span className="max-[399px]:hidden">{tr('Save all {n}', { n: photos.length })}</span><span className="min-[400px]:hidden">{tr('Save')}</span></> : tr('Save')}</button>
      </div>

      <div className="relative w-full max-w-[460px] mx-auto px-2.5 max-[375px]:px-0 pt-2 pb-[calc(10px+env(safe-area-inset-bottom))] max-[375px]:pb-[env(safe-area-inset-bottom)] text-base-content">
        {/* What is being typed or selected floats just above the bar, so the photo doesn't change size. */}
        <div className="absolute inset-x-2.5 bottom-full flex flex-col gap-2 pb-1 empty:hidden">
          {hint && <p className="self-center rounded-md bg-[#000000B8] text-white px-2.5 py-1 text-sm font-semibold" role="status">{hint}</p>}
          {selMark && (
            <div className="rounded-xl bg-base-200 border border-neutral p-2 flex items-center gap-2">
              {selMark.kind === 'text' ? <input className="box-in flex-1" aria-label={tr('Edit label text')} value={selMark.text} onChange={(e) => update(sel!, { ...selMark, text: e.target.value }, 'text')} />
                : selMark.kind === 'measure' ? <input autoFocus className="box-in flex-1" aria-label={tr('How long is it?')} placeholder={tr('How long is it? e.g. 42 mm')} value={selMark.label ?? ''} onChange={(e) => update(sel!, { ...selMark, label: e.target.value || undefined }, 'text')} onKeyDown={(e) => { if (e.key === 'Enter') setSel(null) }} />
                : <span className="flex-1 ps-2 text-[15px] text-muted">{tr('Drag to move it.')}</span>}
              <button type="button" className={`${chip} text-error`} aria-label={tr('Delete this mark')} onClick={() => { setMarks(marks.filter((_, k) => k !== sel)); setSel(null) }}><Icon name="trash" size={20} /></button>
              <button type="button" className={chip} aria-label={tr('Done')} onClick={() => setSel(null)}><Icon name="check" /></button>
            </div>
          )}
          {textAt && (
            <form className="rounded-xl bg-base-200 border border-neutral p-2 flex items-center gap-2" onSubmit={(e) => {
              e.preventDefault()
              setText(''); setTextAt(null)
            }}>
              <input autoFocus className="box-in flex-1" aria-label={tr('Label text')} placeholder={tr('Label, e.g. Snapped stud')} value={text} onChange={(e) => typeLabel(e.target.value)} />
              <button className={`${chip} bg-primary text-primary-content`} aria-label={tr('Add label')}><Icon name="check" /></button>
            </form>
          )}
          {captioning && !selMark && !textAt && (
            <form className="rounded-xl bg-base-200 border border-neutral p-2 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); setCaptioning(false) }}>
              <input autoFocus className="box-in flex-1" aria-label={tr('Caption')} placeholder={tr('Add a caption')} value={d.caption} onChange={(e) => setDraft(photo.id, { ...d, caption: e.target.value })} />
              <button className={chip} aria-label={tr('Done')}><Icon name="check" /></button>
            </form>
          )}
        </div>

        {/* Several photos: thumbnails, a small yellow corner = has marks. */}
        {photos.length > 1 && (
          <div className="flex gap-2.5 overflow-x-auto p-1 pb-2.5 max-[375px]:px-2" role="tablist" aria-label={tr('Photos')}>
            {photos.map((p, i) => <Thumb key={p.id} p={p} on={i === index} marked={!!drafts[p.id]?.marks.length} onClick={() => setIndex(i)} label={tr('{i} of {n}', { i: i + 1, n: photos.length })} />)}
          </div>
        )}

        <div className="rounded-xl max-[375px]:rounded-none max-[375px]:border-x-0 max-[375px]:border-b-0 bg-base-200 border border-neutral px-1.5 max-[375px]:px-1 py-1">
          <div role="group" aria-label={tr('Colour')} className="flex justify-between">
            {COLOURS.map((c) => (
              <button key={c.v} type="button" aria-label={c.label} aria-pressed={color === c.v} className="w-11 min-w-0 h-11 flex items-center justify-center" onClick={() => pickColour(c.v)}>
                <span className={`w-8 h-8 rounded-[9px] border ${color === c.v ? 'border-transparent outline outline-[3px] outline-base-content' : 'border-neutral'}`} style={{ background: c.v }} />
              </button>
            ))}
            <label className="relative w-11 min-w-0 h-11 flex items-center justify-center cursor-pointer">
              <span className={`w-8 h-8 rounded-[9px] ${COLOURS.some((c) => c.v === color) ? '' : 'outline outline-[3px] outline-base-content'}`} style={{ background: 'conic-gradient(#FF5A4D, #FFD166, #6FD08C, #6CB6FF, #B07CFF, #FF7AA8, #FF5A4D)' }} />
              <input type="color" aria-label={tr('Any colour')} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" value={color} onChange={(e) => pickColour(e.target.value.toUpperCase(), 'colour')} />
            </label>
          </div>
          <label className="flex items-center gap-2.5 px-2.5 h-11">
            <span className="shrink-0 w-6 flex justify-center"><span className="rounded-full border border-neutral" style={{ width: 4, height: 4, background: color }} /></span>
            <input type="range" min={1} max={THICKEST} step={1} aria-label={tr('Thickness')} className="flex-1 min-w-0 h-11 accent-primary" value={thick} onChange={(e) => pickThick(Number(e.target.value))} onPointerUp={() => { lastKey.current = undefined }} />
            <span className="shrink-0 w-6 flex justify-center"><span className="rounded-full border border-neutral" style={{ width: Math.max(4, thick), height: Math.max(4, thick), background: color }} /></span>
            <span className="shrink-0 w-6 text-end text-[15px] tabular">{thick}</span>
          </label>
          <div role="toolbar" aria-label={tr('Drawing tools')} className="flex justify-between">
            {dock.map((t) => (
              <button key={t} type="button" aria-label={TOOL[t].label} aria-pressed={tool === t} title={TOOL[t].label} {...holdName(TOOL[t].label)}
                className={`${chip} ${tool === t ? 'bg-primary text-primary-content' : ''}`} onClick={() => setTool(t)}><Icon name={TOOL[t].icon} size={22} /></button>
            ))}
            {!sketch && !narrow && <button type="button" aria-label={tr('Caption')} aria-expanded={captioning} title={tr('Caption')} {...holdName(tr('Caption'))} className={`${chip} ${captioning ? 'bg-base-300 text-primary' : d.caption ? 'text-primary' : ''}`} onClick={() => { setSel(null); setTextAt(null); setCaptioning(!captioning) }}><Icon name="noteCard" size={22} /></button>}
          </div>
        </div>
      </div>

      {gridOpen && g && <GridSheet g={g} onClose={() => setGridOpen(false)} onChange={(ng) => { rememberGrid(ng); setDraft(photo.id, { ...d, grid: ng }) }} />}
    </div>
  )
}

function Thumb({ p, on, marked, onClick, label }: { p: Photo; on: boolean; marked: boolean; onClick: () => void; label: string }) {
  const url = usePhotoUrl(p.id)
  return (
    <button type="button" role="tab" aria-selected={on} aria-label={label} onClick={onClick}
      className={`relative shrink-0 w-[52px] h-11 rounded-md overflow-hidden bg-base-300 ${on ? 'outline outline-2 outline-primary' : ''}`}>
      {url && <img src={url} alt="" className="w-full h-full object-cover" />}
      {marked && <span aria-hidden className="absolute top-0 right-0 w-0 h-0 border-t-[12px] border-l-[12px] border-t-[#FFD166] border-l-transparent" />}
    </button>
  )
}

/** Grid style and scale for a sketch. Remembered for the next sketch. */
function GridSheet({ g, onChange, onClose }: { g: SketchGrid; onChange: (g: SketchGrid) => void; onClose: () => void }) {
  const styles: { v: SketchGrid['style']; label: string }[] = [{ v: 'squares', label: tr('Squares') }, { v: 'dots', label: tr('Dots') }, { v: 'plain', label: tr('Plain') }]
  return (
    <div className="absolute inset-x-3 bottom-3 z-20 max-w-[440px] mx-auto rounded-lg bg-base-200 border border-neutral p-4 text-base-content" role="group" aria-label={tr('Grid and scale')}>
      <p className="font-bold mb-2">{tr('Grid and scale')}</p>
      <div className="flex gap-2 mb-3">
        {styles.map((s) => <button key={s.v} type="button" aria-pressed={g.style === s.v} className="choice" onClick={() => onChange({ ...g, style: s.v })}>{s.label}</button>)}
      </div>
      <label className="flex items-center gap-2 mb-3">
        <span className="shrink-0">{tr('1 square =')}</span>
        <input className="input input-sm w-20 min-h-11" type="number" inputMode="decimal" min="0.1" step="any" value={g.scale} onChange={(e) => { const n = Number(e.target.value); if (n > 0) onChange({ ...g, scale: n }) }} />
        <select className="select select-sm min-h-11 w-auto" value={g.unit} onChange={(e) => onChange({ ...g, unit: e.target.value })}>
          {['mm', 'cm', 'm', 'in', 'ft'].map((u) => <option key={u}>{u}</option>)}
        </select>
      </label>
      <button type="button" className="btn btn-primary w-full" onClick={onClose}>{tr('Done')}</button>
    </div>
  )
}
