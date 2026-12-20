import { useRef, useState, type PointerEvent } from 'react'
import type { Mark } from '../db'
import { PhotoMarks } from './PhotoMarks'
import { tr } from '../i18n'

type Tool = 'move' | 'arrow' | 'circle' | 'text' | 'pen' | 'measure'
const tools: { v: Tool; label: string }[] = [
  { v: 'move', label: tr('Move or edit') },
  { v: 'arrow', label: tr('Arrow') }, { v: 'circle', label: tr('Circle') }, { v: 'text', label: tr('Text') }, { v: 'pen', label: tr('Pen') }, { v: 'measure', label: tr('Measure') },
]
/** Rough box around a mark, in photo pixels, for tapping and dragging it. */
function bbox(m: Mark, fs: number) {
  if (m.kind === 'arrow' || m.kind === 'measure') return { x: Math.min(m.x1, m.x2), y: Math.min(m.y1, m.y2), w: Math.abs(m.x2 - m.x1), h: Math.abs(m.y2 - m.y1) }
  if (m.kind === 'circle') return { x: m.cx - m.r, y: m.cy - m.r, w: m.r * 2, h: m.r * 2 }
  if (m.kind === 'text') return { x: m.x, y: m.y - fs, w: m.text.length * fs * 0.6, h: fs * 1.2 }
  const xs = m.points.filter((_, i) => i % 2 === 0), ys = m.points.filter((_, i) => i % 2 === 1)
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
}
function shift(m: Mark, dx: number, dy: number): Mark {
  if (m.kind === 'arrow' || m.kind === 'measure') return { ...m, x1: m.x1 + dx, y1: m.y1 + dy, x2: m.x2 + dx, y2: m.y2 + dy }
  if (m.kind === 'circle') return { ...m, cx: m.cx + dx, cy: m.cy + dy }
  if (m.kind === 'text') return { ...m, x: m.x + dx, y: m.y + dy }
  return { ...m, points: m.points.map((v, i) => v + (i % 2 ? dy : dx)) }
}

const colors = [{ v: '#ffd400', label: tr('Yellow') }, { v: '#ff3b30', label: tr('Red') }, { v: '#ffffff', label: tr('White') }]

/** Draw on a photo with a finger or mouse. Nothing changes the photo itself; marks are saved separately. */
export function PhotoAnnotator({ url, width, height, initial, onSave, onCancel }: {
  url: string; width: number; height: number; initial: Mark[]; onSave: (m: Mark[]) => void; onCancel: () => void
}) {
  const [marks, setMarks] = useState<Mark[]>(initial)
  const [draft, setDraft] = useState<Mark | null>(null)
  const [tool, setTool] = useState<Tool>('arrow')
  const [color, setColor] = useState(colors[0].v)
  const [textAt, setTextAt] = useState<{ x: number; y: number } | null>(null)
  const [text, setText] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const [sel, setSel] = useState<number | null>(null)
  const drag = useRef<{ x: number; y: number; orig: Mark } | null>(null)
  const sw = Math.max(width, height) / 160, fs = sw * 7, pad = sw * 4
  const hit = (p: { x: number; y: number }) => {
    for (let i = marks.length - 1; i >= 0; i--) {
      const b = bbox(marks[i], fs)
      if (p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad) return i
    }
    return null
  }
  const update = (i: number, m: Mark) => setMarks(marks.map((x, k) => (k === i ? m : x)))

  const pt = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return { x: Math.round(((e.clientX - r.left) / r.width) * width), y: Math.round(((e.clientY - r.top) / r.height) * height) }
  }
  function down(e: PointerEvent) {
    const p = pt(e)
    if (tool === 'move' || tool === 'text') {
      const i = hit(p)
      if (i != null && (tool === 'move' || marks[i].kind === 'text')) {
        setSel(i); setTool('move'); setTextAt(null)
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: p.x, y: p.y, orig: marks[i] }
        return
      }
      if (tool === 'move') { setSel(null); return }
      setTextAt(p); return
    }
    setSel(null)
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'arrow') setDraft({ kind: 'arrow', color, x1: p.x, y1: p.y, x2: p.x, y2: p.y })
    if (tool === 'circle') setDraft({ kind: 'circle', color, cx: p.x, cy: p.y, r: 0 })
    if (tool === 'pen') setDraft({ kind: 'pen', color, points: [p.x, p.y] })
    if (tool === 'measure') setDraft({ kind: 'measure', color, x1: p.x, y1: p.y, x2: p.x, y2: p.y })
  }
  function move(e: PointerEvent) {
    if (drag.current && sel != null) {
      const p = pt(e)
      update(sel, shift(drag.current.orig, p.x - drag.current.x, p.y - drag.current.y))
      return
    }
    if (!draft) return
    const p = pt(e)
    if (draft.kind === 'arrow' || draft.kind === 'measure') setDraft({ ...draft, x2: p.x, y2: p.y })
    if (draft.kind === 'circle') setDraft({ ...draft, r: Math.round(Math.hypot(p.x - draft.cx, p.y - draft.cy)) })
    if (draft.kind === 'pen') setDraft({ ...draft, points: [...draft.points, p.x, p.y] })
  }
  function up() {
    drag.current = null
    if (!draft) return
    const tiny = ((draft.kind === 'arrow' || draft.kind === 'measure') && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) < 10) || (draft.kind === 'circle' && draft.r < 8)
    if (!tiny) {
      setMarks([...marks, draft])
      // A measuring line asks for its length straight away (the app never guesses it).
      if (draft.kind === 'measure') { setSel(marks.length); setTool('move') }
    }
    setDraft(null)
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 px-4 mb-2" role="group" aria-label={tr('Drawing tool')}>
        {tools.map((t) => (
          <button key={t.v} type="button" aria-pressed={tool === t.v} className={`btn ${tool === t.v ? 'btn-secondary' : 'btn-outline'}`} onClick={() => { setTool(t.v); setTextAt(null); if (t.v !== 'move') setSel(null) }}>{t.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 px-4 mb-3" role="group" aria-label={tr('Colour')}>
        {colors.map((c) => (
          <button key={c.v} type="button" aria-pressed={color === c.v} className={`btn ${color === c.v ? 'btn-secondary' : 'btn-outline'}`} onClick={() => { setColor(c.v); if (sel != null) update(sel, { ...marks[sel], color: c.v }) }}>
            <span className="inline-block w-5 h-5 rounded-xl border border-neutral" style={{ background: c.v }} />{c.label}
          </button>
        ))}
      </div>

      <div ref={box} className="relative mx-4 touch-none select-none" style={{ aspectRatio: `${width} / ${height}` }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <img src={url} alt="" className="absolute inset-0 w-full h-full" draggable={false} />
        <PhotoMarks marks={draft ? [...marks, draft] : marks} width={width} height={height} />
        {sel != null && marks[sel] && (() => { const b = bbox(marks[sel], fs); return (
          <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
            <rect x={b.x - pad} y={b.y - pad} width={b.w + pad * 2} height={b.h + pad * 2} rx={sw * 2} fill="none" stroke="#fff" strokeWidth={sw * 0.8} strokeDasharray={`${sw * 3} ${sw * 2}`} />
          </svg>) })()}
      </div>

      {sel != null && marks[sel] && (
        <div className="card bg-base-200 mx-4 mt-3 p-3">
          <p className="text-sm text-muted mb-2">{tr('Selected')}{' '}{marks[sel].kind === 'text' ? tr('label') : marks[sel].kind === 'measure' ? tr('measuring line') : marks[sel].kind}{tr('. Drag it on the photo to move it, or pick a colour above.')}</p>
          {marks[sel].kind === 'text' && (
            <input className="input w-full mb-2" aria-label={tr('Edit label text')} value={(marks[sel] as Extract<Mark, { kind: 'text' }>).text}
              onChange={(e) => update(sel, { ...(marks[sel] as Extract<Mark, { kind: 'text' }>), text: e.target.value })} />
          )}
          {marks[sel].kind === 'measure' && (
            <input autoFocus className="input w-full mb-2" aria-label={tr('How long is it?')} placeholder={tr('How long is it? e.g. 42 mm')}
              value={(marks[sel] as Extract<Mark, { kind: 'measure' }>).label ?? ''}
              onChange={(e) => update(sel, { ...(marks[sel] as Extract<Mark, { kind: 'measure' }>), label: e.target.value || undefined })} />
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-ghost text-error" onClick={() => { setMarks(marks.filter((_, k) => k !== sel)); setSel(null) }}>{tr('Delete this mark')}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setSel(null)}>{tr('Done')}</button>
          </div>
        </div>
      )}

      {textAt && (
        <form className="flex gap-2 px-4 mt-3" onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) { setMarks([...marks, { kind: 'text', color, x: textAt.x, y: textAt.y, text: text.trim() }]); setSel(marks.length); setTool('move') }
          setText(''); setTextAt(null)
        }}>
          <input autoFocus className="input flex-1" aria-label={tr('Label text')} placeholder={tr('Label, e.g. Snapped stud')} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn btn-secondary">{tr('Add label')}</button>
        </form>
      )}
      <p className="px-4 mt-2 text-sm opacity-80">{tool === 'move' ? tr("Tap a mark to select it, then drag to move it.") : tool === 'text' ? tr("Tap where the label should go, or tap a label to edit it.") : tr("Drag on the photo to draw.")} {marks.length} marks.</p>

      <div className="flex flex-wrap gap-2 px-4 mt-3 mb-6">
        <button type="button" className="btn btn-primary" onClick={() => onSave(marks)}>{tr('Save drawing')}</button>
        <button type="button" className="btn btn-outline" disabled={!marks.length} onClick={() => { setMarks(marks.slice(0, -1)); setSel(null) }}>{tr('Undo')}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{tr('Cancel')}</button>
      </div>
    </div>
  )
}
