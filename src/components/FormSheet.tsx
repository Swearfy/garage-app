import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Sheet } from './inplace'
import { DiscardDialog } from './Discard'
import { openReminder } from './ReminderSheet'
import { CostForm } from './CostForm'
import { ReminderForm } from './ReminderForm'
import { tr } from '../i18n'

/**
 * Mark (Anya's edit-in-place plan, step 4): the old full-screen edit pages are sheets now.
 * One host in Layout shows the open form (cost, reminder) over whatever page you're on,
 * so saving or closing leaves you where you were. Old URLs (/reminders/:id …) still work:
 * they go back to the list and open the sheet.
 */
export type FormKind = 'cost' | 'reminder'
export interface FormOpen { kind: FormKind; id?: string; q?: Record<string, string> }
export interface FormProps { id?: string; q: Record<string, string>; done: () => void; guard: { touch: () => void; release: () => void } }

function store<T>(init: T) {
  let value = init
  const subs = new Set<() => void>()
  return {
    set(v: T) { value = v; subs.forEach((f) => f()) },
    use: () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => value),
  }
}
const form = store<FormOpen | null>(null)

// A sheet that closes pops its history entry; give it a moment before the next one pushes its own.
const later = (f: () => void) => setTimeout(f, 150)
export function openForm(f: FormOpen | null, afterClose = false) { if (afterClose) later(() => form.set(f)); else form.set(f) }

/** Opens the sheet an old page link pointed at. Returns false for links that are real pages. */
export function openByLink(to: string): boolean {
  let m = to.match(/^\/spending\/cost\/([^/?]+)$/)
  if (m) { openForm(m[1] === 'new' ? { kind: 'cost' } : { kind: 'cost', id: m[1] }); return true }
  m = to.match(/^\/reminders\/([^/?]+)$/)
  if (m && m[1] !== 'later') { if (m[1] === 'new') openForm({ kind: 'reminder' }); else openReminder(m[1]); return true }
  return false
}

/** A link that opens a sheet instead when it points at one of the old edit pages. */
export function OpenLink({ to, onClick, ...rest }: ComponentProps<typeof Link> & { to: string }) {
  return <Link to={to} {...rest} onClick={(e) => { onClick?.(e); if (openByLink(to)) e.preventDefault() }} />
}

/** Route element for an old edit-page URL: go to its list, then open the sheet there. */
export function OpenRoute({ to, open }: { to: string; open: (q: Record<string, string>, id?: string) => void }) {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { id } = useParams()
  useEffect(() => {
    const q = Object.fromEntries(params)
    nav(to, { replace: true })
    later(() => open(q, id))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

const titles: Record<FormKind, [string, string]> = {
  cost: [tr('Add a cost'), tr('Edit cost')],
  reminder: [tr('Add a date'), tr('Edit date')],
}

export function FormSheetHost() {
  const f = form.use()
  const dirty = useRef(false)
  const [ask, setAsk] = useState(false)
  const [n, setN] = useState(0)
  useEffect(() => { dirty.current = false; setN((x) => x + 1) }, [f])
  const close = () => { dirty.current = false; setAsk(false); form.set(null) }
  const tryClose = () => { if (dirty.current) setAsk(true); else close() }
  const guard = { touch: () => { dirty.current = true }, release: () => { dirty.current = false } }
  const props: FormProps | null = f ? { id: f.id, q: f.q ?? {}, done: close, guard } : null
  return (
    <>
      <Sheet ask={false} open={!!f} title={f ? titles[f.kind][f.id ? 1 : 0] : ''} onClose={tryClose}>
        {props && f?.kind === 'cost' && <CostForm key={n} {...props} />}
        {props && f?.kind === 'reminder' && <ReminderForm key={n} {...props} />}
      </Sheet>
      <DiscardDialog open={ask} onKeep={() => setAsk(false)} onDiscard={close} />
    </>
  )
}
