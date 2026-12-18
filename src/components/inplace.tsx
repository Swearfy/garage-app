import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Table } from 'dexie'
import { now } from '../db'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import { Sheet as ShSheet, SheetContent } from './shadcn/sheet'
import { tr } from '../i18n'

/*
 * Mark: edit-in-place building blocks (Anya, DESIGN-SYSTEM "Update 22:45" + "Agreed with Mark, 22:43").
 * Every change saves at once and shows one "Saved · Undo" toast for 6 s. Undo is the only way back.
 */

// ---------- Toast with Undo ----------
type Toast = { id: number; text: string; undo?: () => Promise<unknown> | void }
let toast: Toast | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export function showToast(text: string, undo?: Toast['undo']) {
  toast = { id: Date.now(), text, undo }
  clearTimeout(timer)
  timer = setTimeout(() => { toast = null; emit() }, 6000)
  emit()
}

export function ToastHost() {
  const t = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => toast)
  if (!t) return null
  // A sheet (Radix) hides everything outside it from screen readers, so the toast goes inside the open sheet.
  const host = document.querySelector<HTMLElement>('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]') ?? document.body
  return createPortal(
    <div role="status" aria-live="polite" data-toast className="fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 pointer-events-none">
      <div className="pointer-events-auto flex items-center gap-3 rounded-[14px] bg-base-300 border border-neutral px-4 min-h-12 max-w-md w-full">
        <span className="flex-1">{t.text}</span>
        {t.undo && (
          <button type="button" className="btn btn-text min-h-11 h-11 px-2" onClick={async () => { const u = t.undo!; toast = null; clearTimeout(timer); emit(); await u() }}>
            {tr('Undo')}
          </button>
        )}
      </div>
    </div>,
    host,
  )
}

/** Update one row, with Undo putting the old row back exactly as it was. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyTable<T> = Pick<Table<T, string, any>, 'get' | 'put'> & { update(id: string, changes: any): Promise<number> }
export async function saveWithUndo<T>(table: AnyTable<T>, id: string, patch: Partial<T>, text = 'Saved') {
  const before = await table.get(id)
  if (!before) return
  await table.update(id, { ...patch, updatedAt: now() })
  showToast(text, () => table.put(before))
}

// ---------- Text in place ----------
/**
 * Rest: the text with a faint pencil. Tap: a field of the same size, 1 px accent outline.
 * Enter (single line), blur and Escape all keep what you typed; Undo in the toast is the way back.
 */
export function InlineText({ value, onSave, label, placeholder, multiline, className = '', inputClass = '', format, type = 'text', quiet }: {
  value?: string; onSave: (v: string) => void | Promise<void>; label: string; placeholder?: string
  multiline?: boolean; className?: string; inputClass?: string; format?: (v: string) => ReactNode
  /** number and date fields edit in place too (date: YYYY-MM-DD). */
  type?: 'text' | 'number' | 'date'
  /** Anya AN7: page titles show the pencil only on hover or keyboard focus. */
  quiet?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(value ?? '')
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  useEffect(() => { if (!editing) setText(value ?? '') }, [value, editing])
  useEffect(() => { if (editing) ref.current?.focus() }, [editing])
  const commit = async () => {
    setEditing(false)
    const v = text.trim()
    if (v !== (value ?? '').trim()) await onSave(v)
  }
  if (editing) {
    const common = {
      ref, value: text, 'aria-label': label, placeholder,
      onChange: (e: { target: { value: string } }) => setText(e.target.value),
      onBlur: commit,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && !multiline)) { e.preventDefault(); void commit() }
      },
      className: `w-full bg-transparent rounded-[10px] outline outline-1 outline-primary px-2 py-1 ${inputClass}`,
    }
    return multiline ? <textarea rows={Math.max(3, text.split('\n').length)} {...common} /> : <input {...common} type={type} inputMode={type === 'number' ? 'decimal' : undefined} />
  }
  const empty = !(value ?? '').trim()
  return (
    <button type="button" onClick={() => setEditing(true)} aria-label={`${label}: ${empty ? 'empty' : value}. Tap to change`}
      className={`group text-left w-full min-h-11 rounded-[10px] px-2 -mx-2 hover:bg-base-200 focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary ${className}`}>
      {empty ? <span className="text-muted">{placeholder ?? `Add ${label.toLowerCase()}`}</span>
        : <span className={multiline ? 'whitespace-pre-wrap' : ''}>{format ? format(value!) : value}</span>}
      <Icon name="edit" size={16} className={`inline-block ms-2 align-[-2px] text-muted ${quiet ? 'opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60' : 'opacity-60'}`} />
    </button>
  )
}

// ---------- Bottom sheet ----------
/**
 * Every sheet in the app (pickers, ⋯ menus, Kit item, Reminder, Finish job…). Since 18 Dec it is shadcn/ui's Sheet
 * (Radix Dialog): focus is trapped and returns to the button that opened it. Same props as before.
 */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <ShSheet open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <SheetContent title={title}
        // Escape in a field only finishes the edit (it keeps the text); it doesn't close the sheet.
        onEscapeKeyDown={(e) => { if ((e.target as HTMLElement).closest?.('input, textarea, select')) e.preventDefault() }}
        // The Undo toast sits outside the sheet; pressing it must not close the sheet.
        onPointerDownOutside={(e) => { if ((e.target as HTMLElement).closest?.('[data-toast]')) e.preventDefault() }}
        onInteractOutside={(e) => { if ((e.target as HTMLElement).closest?.('[data-toast]')) e.preventDefault() }}>
        {children}
      </SheetContent>
    </ShSheet>
  )
}

/** One list of options with the current one ticked. Saves on pick. */
export function PickerList<T extends string>({ options, value, onPick }: { options: { value: T; label: string; hint?: string }[]; value?: T; onPick: (v: T) => void }) {
  return (
    <ul className="divide-y divide-neutral">
      {options.map((o) => (
        <li key={o.value}>
          <button type="button" className="w-full min-h-12 flex items-center gap-3 text-left py-2" aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
            <span className="flex-1"><span className="block font-bold">{o.label}</span>{o.hint && <span className="block text-sm text-muted">{o.hint}</span>}</span>
            {o.value === value && <Icon name="check" />}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** "⋯" button for the top bar, opening a sheet of actions. */
export function MoreMenu({ title, actions }: { title: string; actions: { label: string; onClick: () => void; danger?: boolean }[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn btn-ghost btn-circle" aria-label={tr('More')} onClick={() => setOpen(true)}><Icon name="more" /></button>
      <Sheet open={open} title={title} onClose={() => setOpen(false)}>
        <ul className="divide-y divide-neutral">
          {actions.map((a) => (
            <li key={a.label}>
              <button type="button" className="w-full min-h-12 text-left font-bold" onClick={() => { setOpen(false); a.onClick() }}>{a.label}</button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}
