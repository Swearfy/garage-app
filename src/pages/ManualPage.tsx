import { useEffect, useRef, useState, type FormEvent, type TouchEvent } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { Icon } from '../components/Icon'
import { showToast } from '../components/inplace'
import { useBack } from '../lib/backStack'
import { saveFigure } from '../lib/cardFigures'
import { openPdf, type OpenPdf } from '../lib/pdf'
import { tr } from '../i18n'

const MAX = 4
/** Shorter than a line: a figure, not a paragraph. */
const FIGURE = 60

/**
 * A manual inside the app (X4): one page at a time, full width, two fingers to zoom. Came from a specification without a value (`?for=`):
 * the words you select, or what you type when the page is a scan, become its value with this page as the source.
 */
/** "Sump drain plug: 30 Nm" is 30 Nm: with exactly one amount and its unit in the words, that is the figure. */
const AMOUNT = /\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:Nm|N·m|lbf?[ ·-]?ft|kgf?[ ·-]?m|psi|bar|kPa|mm|cm|ml|cc|cm³|litres?|liters?|L|kg|V|A|Ah|W|rpm|°C)(?![\p{L}\d])/giu
const figureIn = (text: string) => { const all = text.match(AMOUNT) ?? []; return all.length === 1 ? all[0].trim() : undefined }

export function ManualPage() {
  const { id = '', manualId = '' } = useParams(), [q, setQ] = useSearchParams()
  const goBack = useBack(`/garage/${id}/specs`)
  const manual = useLiveQuery(async () => (await db.manuals.get(manualId)) ?? null, [manualId])
  const row = useLiveQuery(async () => (q.get('for') ? (await db.specRows.get(q.get('for')!)) ?? null : null), [q.get('for')])
  const [pdf, setPdf] = useState<OpenPdf | null>(null), [failed, setFailed] = useState(false)
  const [zoom, setZoom] = useState(1), [picked, setPicked] = useState(''), [scan, setScan] = useState(false), [typed, setTyped] = useState(''), [unsure, setUnsure] = useState(false)
  const [searching, setSearching] = useState(false), [words, setWords] = useState(''), [found, setFound] = useState<string | null>(null)
  const frame = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), layer = useRef<HTMLDivElement>(null)
  const pinch = useRef<{ from: number; zoom: number } | null>(null), live = useRef(1)
  const pages = pdf?.doc.numPages ?? 0, page = Math.max(1, Math.min(pages || 1e6, Number(q.get('page')) || 1))
  const go = (n: number) => { setPicked(''); setQ((p) => { p.set('page', String(n)); return p }, { replace: true }); frame.current?.scrollTo(0, 0) }

  const blob = manual?.blob
  useEffect(() => {
    if (!blob) return
    let on = true, opened: OpenPdf | undefined
    openPdf(blob).then((x) => { opened = x; if (on) setPdf(x); else x.close() }, () => { if (on) setFailed(true) })
    return () => { on = false; opened?.close(); setPdf(null) }
  }, [manualId, !blob]) // eslint-disable-line react-hooks/exhaustive-deps

  // Draws the page at the width of the screen times the zoom, sharp on any phone.
  const [width, setWidth] = useState(0)
  useEffect(() => { const el = frame.current; if (!el) return; const o = new ResizeObserver(() => setWidth(el.clientWidth)); o.observe(el); return () => o.disconnect() }, [failed, !manual]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pdf || !width) return
    let on = true, stop = () => {}
    void (async () => {
      const p = await pdf.doc.getPage(page)
      if (!on) return
      const one = p.getViewport({ scale: 1 }), fit = Math.min(width - 24, 900) / one.width, view = p.getViewport({ scale: fit * zoom })
      // A phone gives up on very large canvases.
      const sharp = Math.min(devicePixelRatio || 1, Math.sqrt(12e6 / (view.width * view.height)))
      const c = document.createElement('canvas')
      c.width = Math.round(view.width * sharp); c.height = Math.round(view.height * sharp)
      const task = p.render({ canvas: c, viewport: view, transform: [sharp, 0, 0, sharp, 0, 0] })
      stop = () => task.cancel()
      try { await task.promise } catch { return }
      if (!on || !canvas.current || !layer.current || !sheet.current) return
      // Swapped in one go, so turning or zooming never shows an empty page.
      sheet.current.style.width = `${view.width}px`; sheet.current.style.height = `${view.height}px`; sheet.current.style.transform = ''
      canvas.current.width = c.width; canvas.current.height = c.height; canvas.current.getContext('2d')!.drawImage(c, 0, 0)
      layer.current.replaceChildren(); layer.current.style.setProperty('--total-scale-factor', String(fit * zoom)); layer.current.style.setProperty('--scale-factor', String(fit * zoom))
      const text = await p.getTextContent()
      if (!on) return
      setScan(!text.items.some((i) => 'str' in i && i.str.trim()))
      const t = new pdf.TextLayer({ textContentSource: text, container: layer.current, viewport: view })
      await t.render().catch(() => {})
    })().catch(() => { if (on) setFailed(true) })
    return () => { on = false; stop() }
  }, [pdf, page, zoom, width])

  useEffect(() => {
    const read = () => {
      if (foot.current?.contains(document.activeElement)) return   // correcting it in the box below
      const s = getSelection(), text = s && !s.isCollapsed && layer.current?.contains(s.anchorNode) ? s.toString().replace(/\s+/g, ' ').trim() : ''
      const one = figureIn(text), short = text.length <= FIGURE ? text : ''
      setPicked(one ?? short); setUnsure(!one && !!short); if (!one && short) setTyped(short)
    }
    document.addEventListener('selectionchange', read)
    return () => document.removeEventListener('selectionchange', read)
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName === 'INPUT') return; if (e.key === 'ArrowRight' && page < pages) go(page + 1); if (e.key === 'ArrowLeft' && page > 1) go(page - 1) }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  // Messages keep clear of the row at the bottom, as they do of the dock elsewhere.
  const foot = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = foot.current
    if (!el) return
    const o = new ResizeObserver(() => document.documentElement.style.setProperty('--dock', `${el.offsetHeight}px`)); o.observe(el)
    return () => o.disconnect()
  }, [pages, failed])

  const apart = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
  const setLive = (z: number) => { live.current = Math.max(1, Math.min(MAX, z)); if (sheet.current) sheet.current.style.transform = `scale(${live.current / zoom})` }
  function drop() { if (!pinch.current) return; pinch.current = null; setZoom(Math.round(live.current * 100) / 100) }

  async function find(e: FormEvent) {
    e.preventDefault()
    const w = words.trim().toLowerCase()
    if (!pdf || !w) return
    if (/^\d+$/.test(w)) { const n = Number(w); if (n >= 1 && n <= pages) { setFound(null); go(n) } else setFound(tr('This manual has {n} pages', { n: pages })); return }
    setFound(tr('Searching…'))
    // From the next page on, round to this one.
    for (let i = 1; i <= pages; i++) {
      const n = ((page - 1 + i) % pages) + 1
      const t = (await (await pdf.doc.getPage(n)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' ').toLowerCase()
      if (t.includes(w)) { setFound(tr('Found on page {n}', { n })); go(n); return }
    }
    setFound(tr('Not found. A scanned manual has no words to search.'))
  }
  async function use(value: string) {
    if (!row || !value.trim() || !manual) return
    const undo = await saveFigure(id, { group: row.group, item: row.item, value: value.trim(), source: `${manual.name}, ${tr('page {n}', { n: page })}`, url: row.url, manualId, page, confirmed: true }, row, row.order)
    showToast(tr('{x} saved', { x: row.item }), undo)
    goBack()
  }
  const outside = () => { const url = URL.createObjectURL(blob!); window.open(`${url}#page=${page}`, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000) }

  if (manual === undefined) return null
  const button = 'w-11 h-11 shrink-0 flex items-center justify-center disabled:opacity-30'
  return (
    <div className="manual fixed inset-0 z-20 bg-base-100 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <header className="flex items-center gap-2 px-3 min-h-16">
        <div className="flex-1 min-w-0 ps-1"><h1 className="text-[22px] leading-tight truncate">{manual?.name ?? tr('Manual')}</h1>
          <p className="text-sm text-muted tabular">{pages ? tr('Page {a} of {b}', { a: page, b: pages }) : manual && !failed ? tr('Loading…') : ''}</p></div>
        {pages > 1 && <button type="button" className={button} aria-label={tr('Search')} aria-expanded={searching} onClick={() => { setSearching(!searching); setFound(null) }}><Icon name="search" size={22} /></button>}
        <button type="button" className={button} aria-label={tr('Close')} onClick={goBack}><Icon name="close" size={24} /></button>
      </header>
      {searching && <form onSubmit={(e) => void find(e)} className="px-3 pb-2">
        <div className="flex gap-2"><input autoFocus aria-label={tr('A word or a page number')} className="box flex-1 min-w-0" placeholder={tr('A word or a page number')} value={words} onChange={(e) => { setWords(e.target.value); setFound(null) }} />
          <button type="submit" className="btn btn-primary !rounded-[10px] min-h-12" disabled={!words.trim()}>{tr('Find')}</button></div>
        {found && <p role="status" className="text-[15px] text-muted pt-1.5">{found}</p>}
      </form>}
      {failed || manual === null ? <div className="flex-1 px-4 flex flex-col items-start gap-3">
        <p>{manual ? tr("This manual can't be shown here.") : tr('This manual was deleted.')}</p>
        {manual && <button type="button" className="btn btn-primary !rounded-[10px]" onClick={outside}>{tr('Open outside the app')}</button>}
      </div> : <div ref={frame} className="flex-1 min-h-0 overflow-auto px-3" onTouchStart={(e) => { if (e.touches.length === 2) pinch.current = { from: apart(e), zoom } }}
        onTouchMove={(e) => { if (pinch.current && e.touches.length === 2) setLive(pinch.current.zoom * apart(e) / pinch.current.from) }} onTouchEnd={drop} onTouchCancel={drop}
        onWheel={(e) => { if (e.ctrlKey) setZoom((z) => Math.max(1, Math.min(MAX, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))) }}>
        <div ref={sheet} className="relative mx-auto rounded-md overflow-hidden bg-white origin-top-left">
          <canvas ref={canvas} className="block w-full h-full" role="img" aria-label={tr('Page {a} of {b}', { a: page, b: pages })} />
          <div ref={layer} className="textLayer" />
        </div>
      </div>}
      {pages > 0 && !failed && <footer ref={foot} className="flex items-end gap-2 px-3 pt-2.5 pb-3 min-h-[68px]">
        {row && (scan || (unsure && picked)) ? <form className="flex-1 min-w-0 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void use(typed) }}>
          <label className="flex-1 min-w-0"><span className="block text-sm text-muted mb-1 truncate">{row.item}</span><input className="box" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
          <button type="submit" className="btn btn-primary !rounded-[10px] min-h-12 shrink-0" disabled={!typed.trim()}>{tr('Save')}</button>
        </form>
          : row && picked ? <button type="button" className="btn btn-primary !rounded-[10px] flex-1 min-w-0 min-h-12 h-auto py-2 leading-snug" onPointerDown={(e) => e.preventDefault()} onClick={() => void use(picked)}>{tr('Use {value} for {name}', { value: picked, name: row.item })}</button>
          : <span className="flex-1 min-w-0 self-center text-[15px] text-muted">{row ? tr('Select the figure for {x}', { x: row.item }) : ''}</span>}
        {pages > 1 && <>
          <button type="button" className={button + ' !h-12'} aria-label={tr('Previous page')} disabled={page <= 1} onClick={() => go(page - 1)}><Icon name="chevron" size={26} className="rotate-180" /></button>
          <button type="button" className={button + ' !h-12'} aria-label={tr('Next page')} disabled={page >= pages} onClick={() => go(page + 1)}><Icon name="chevron" size={26} /></button>
        </>}
      </footer>}
    </div>
  )
}
