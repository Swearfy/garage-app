import { useEffect, useRef, useState } from 'react'
import { DiscardDialog, useLeaveGuard } from './Discard'
import { Icon } from './Icon'
import { useBackCloses } from '../lib/backCloses'
import { tr } from '../i18n'

/**
 * A note with its own pencil (PAGE-RULES 1.4): the pencil turns it into a text box where it stands, with Cancel and Save.
 * Empty, the whole box says "Add a note". `onSave` gets the trimmed text, empty when it was cleared; saving with Undo is up to it.
 */
export function NoteBox({ value, onSave, label = tr('Note') }: { value?: string; onSave: (text: string) => void | Promise<unknown>; label?: string }) {
  const [on, setOn] = useState(false), [text, setText] = useState(''), [asking, setAsking] = useState<'back' | 'cancel' | null>(null)
  const guard = useLeaveGuard(), box = useRef<HTMLTextAreaElement>(null)
  const old = value?.trim() ?? '', changed = text.trim() !== old
  const start = () => { setText(old); setOn(true) }
  const stop = () => { guard.release(); setAsking(null); setOn(false) }
  const leave = (by: 'back' | 'cancel') => { if (changed) setAsking(by); else stop() }
  useBackCloses(on && asking !== 'back', () => leave('back'))
  // As tall as its text.
  useEffect(() => { const el = box.current; if (on && el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` } }, [on, text])
  useEffect(() => { const el = box.current; if (on && el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) } }, [on])
  if (on) return (
    <form className="note-box note-box-on" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); stop(); if (t !== old) void onSave(t) }}>
      <textarea ref={box} rows={2} aria-label={label} className="w-full bg-transparent outline-none resize-none leading-snug" value={text} onChange={(e) => { guard.touch(); setText(e.target.value) }} />
      <div className="flex justify-end gap-6 -mb-2">
        <button type="button" className="link-btn !text-muted" onClick={() => leave('cancel')}>{tr('Cancel')}</button>
        <button type="submit" className="link-btn">{tr('Save')}</button>
      </div>
      <DiscardDialog open={!!asking} onKeep={() => setAsking(null)} onDiscard={stop} />
    </form>
  )
  if (!old) return <button type="button" className="note-box flex items-center gap-2 w-full text-start text-muted" onClick={start}><Icon name="noteCard" size={18} />{tr('Add a note')}</button>
  return (
    <div className="note-box flex gap-2">
      <Icon name="noteCard" size={18} className="text-muted mt-[13px]" />
      <p className="flex-1 min-w-0 py-[11px] leading-snug whitespace-pre-wrap break-words">{old}</p>
      <button type="button" className="shrink-0 w-11 h-11 -me-2 mt-px flex items-center justify-center text-muted" aria-label={tr('Edit {x}', { x: label })} onClick={start}><Icon name="edit" size={18} /></button>
    </div>
  )
}
