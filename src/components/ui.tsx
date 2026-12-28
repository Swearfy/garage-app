import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon, type IconName } from './Icon'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent } from './shadcn/dialog'
import { useBack } from '../lib/backStack'
import { tr } from '../i18n'

/**
 * Top bar (Calm workshop). Tab pages: big left title, optional "+ Add" text action top right.
 * Sub-pages (back set): back arrow and a smaller title. Search button unless search={false} (Mao).
 */
/* Anya S5: one global search, on Garage only (pass search there). Long lists have their own filter field. */
export function TopBar({ title, back, action, search = false, add, sub, parent }: {
  title: string; back?: string; action?: ReactNode; search?: boolean
  /** Anya 22:45: the bar shows the parent's name (a back link), the page puts its own H1 below. */
  parent?: boolean
  /** The page's main "add", shown as a text action top right (replaces the floating button). */
  add?: { to?: string; onClick?: () => void; label: string }
  /** Optional muted line under a tab title, e.g. "3 vehicles · 1 thing due". */
  sub?: string
}) {
  const goBack = useBack(back ?? '/')
  return (
    <header className="sticky top-0 z-10 bg-base-100 pt-[env(safe-area-inset-top)]">
      <div className="flex items-center gap-2 min-h-16 px-1">
        {back ? (
          <a href={`#${back}`} onClick={(e) => { e.preventDefault(); goBack() }} className="btn btn-ghost btn-icon" aria-label={tr('Back')}><Icon name="arrowBack" /></a>
        ) : <span className="w-3" />}
        {parent ? <span className="flex-1 truncate text-muted font-bold">{title}</span>
          : <h1 className={`flex-1 truncate ${back ? 'text-xl font-bold' : 'page-title'}`}>{title}</h1>}
        {search && <Link to="/search" className="btn btn-ghost btn-icon print:hidden" aria-label={tr('Search')}><Icon name="search" /></Link>}
        {action}
        {add && (add.to
          ? <Link to={add.to} className="btn btn-text px-3"><Icon name="add" />{add.label}</Link>
          : <button type="button" onClick={add.onClick} className="btn btn-text px-3"><Icon name="add" />{add.label}</button>)}
      </div>
      {sub && !back && <p className="text-muted px-4 -mt-1 pb-2">{sub}</p>}
    </header>
  )
}

/** Retired in the Calm workshop design: use TopBar add={{ to, label }}. Kept so older pages still work, now a calm tonal button. */
export function Fab({ to, label, icon = 'add' }: { to: string; label: string; icon?: IconName }) {
  return <Link to={to} className="fab-ext"><Icon name={icon} />{label}</Link>
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="px-6 py-12 text-center">
      <h2 className="text-xl font-bold mb-2">{title}</h2>
      <p className="opacity-80 max-w-prose mx-auto">{text}</p>
    </div>
  )
}

/** Labelled field wrapper: label above, optional hint below. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block mb-5">
      <span className="block text-sm font-bold mb-1">{label}</span>
      {children}
      {hint && <span className="block text-sm opacity-80 mt-1">{hint}</span>}
    </label>
  )
}

/** Modal "are you sure" for anything that deletes. */
export function ConfirmDialog({ open, title, text, confirm, cancel, onConfirm, onCancel, onDismiss }: {
  open: boolean; title: string; text: string; confirm: string; onConfirm: () => void; onCancel: () => void
  /** Optional: a named second choice (e.g. "Only from the board"); closing the dialog any other way calls onDismiss. */
  cancel?: string; onDismiss?: () => void
}) {
  // shadcn/ui AlertDialog (18 Dec). Anya: kept for deleting a vehicle; other confirms move to Undo over time.
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) (onDismiss ?? onCancel)() }}>
      <AlertDialogContent title={title} description={text}>
        <div className="flex justify-end gap-2 mt-6">
          {cancel ? <button type="button" className="btn btn-ghost" onClick={onCancel}>{cancel}</button> : <AlertDialogCancel className="btn btn-ghost">{tr('Cancel')}</AlertDialogCancel>}
          <AlertDialogAction className="btn btn-error" onClick={onConfirm}>{confirm}</AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Segmented control: filled track, raised thumb for the selected option. */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void
}) {
  return (
    <div className="px-4 mb-3">
      <div role="group" aria-label={label} className="flex gap-1 p-1 rounded-2xl bg-base-200">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value}
            className={`flex-1 min-h-11 rounded-xl font-bold ${value === o.value ? 'bg-base-300 text-base-content' : 'text-muted'}`}
            onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * Tabs for detail pages (shadcn-style, our tokens, no shadows). Each tab should fit about one phone screen.
 * The chosen tab is remembered per page when `remember` is given.
 */
export function Tabs<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string; count?: number }[]; onChange: (v: T) => void
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 mx-4 mb-4 p-1 rounded-2xl bg-base-200 overflow-x-auto">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value}
          className={`flex-1 shrink-0 min-h-11 px-3 rounded-xl font-bold whitespace-nowrap ${value === o.value ? 'bg-base-300 text-base-content' : 'text-muted'}`}
          onClick={() => onChange(o.value)}>
          {o.label}{o.count != null ? <span className="text-muted font-normal"> {o.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

/** Remembered choice (tabs, chips) per screen, in localStorage. */
export function useRemembered<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (localStorage.getItem(`garage.ui.${key}`) as T) || initial)
  return [v, (n: T) => { localStorage.setItem(`garage.ui.${key}`, n); setV(n) }]
}

/** "Next" card: the one thing to do now, on top of a screen. */
export function NextCard({ label, title, detail, to, action }: { label: string; title: ReactNode; detail?: ReactNode; to?: string; action?: ReactNode }) {
  const body = (
    <span className="flex items-center gap-3">
      <span className="flex-1">
        {/* Anya (Impeccable pass): sentence case, 14 px bold accent; no all-caps eyebrows. */}
        <span className="block text-sm font-bold text-primary">{label}</span>
        <span className="block text-lg font-bold">{title}</span>
        {detail && <span className="block text-muted">{detail}</span>}
      </span>
      {to && <Icon name="chevron" />}
    </span>
  )
  return (
    <div className="card bg-base-200 mx-4 mb-3 p-4">
      {to ? <Link to={to}>{body}</Link> : body}
      {action && <div className="flex flex-wrap gap-2 mt-3">{action}</div>}
    </div>
  )
}

/** Link row at the end of a short list ("Show 4 to 7 rows, then a link row"). */
export function LinkRow({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="flex items-center gap-3 min-h-14 px-4 text-accent font-bold">{<span className="flex-1">{children}</span>}<Icon name="chevron" /></Link>
}

/** Folding section: 56 px summary row with title, muted summary on the right, chevron. Only open the most useful one. */
export function FoldSection({ title, summary, open, children, className = '' }: {
  title: ReactNode; summary?: ReactNode; open?: boolean; children: ReactNode; className?: string
}) {
  return (
    <details className={`fold bg-base-200 rounded-lg mx-4 mb-3 ${className}`} open={open}>
      <summary>
        <span className="flex-1 font-bold">{title}</span>
        {summary != null && <span className="text-muted text-right">{summary}</span>}
        <Icon name="chevron" className="fold-chevron" />
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  )
}

/** Label and value row ("properties"). Shows the source link, or a "Not confirmed" chip. */
export function PropRow({ label, value, source, confirmed = true }: { label: string; value: ReactNode; source?: string; confirmed?: boolean }) {
  return (
    <div className="flex items-center gap-3 min-h-12 py-1 border-b border-neutral last:border-b-0">
      <span className="text-muted w-[120px] shrink-0">{label}</span>
      <b className="flex-1">{value}</b>
      {!confirmed ? <span className="rounded-md bg-base-300 px-2 py-0.5 text-sm">{tr('Not confirmed')}</span>
        : source ? (/^https?:/.test(source) ? <a href={source} target="_blank" rel="noreferrer" className="link text-accent min-h-12 inline-flex items-center">{tr('Source')}</a> : <span className="text-muted text-sm">{source}</span>) : null}
    </div>
  )
}

/** One split bar for a breakdown, always followed by its labelled list. */
export function SplitBar({ parts, label }: { parts: { name: string; value: number; color: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0)
  if (total <= 0) return null
  return (
    <div role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${Math.round((p.value / total) * 100)}%`).join(', ')}`} className="flex gap-1 h-3.5 my-3">
      {parts.filter((p) => p.value > 0).map((p) => (
        <span key={p.name} className="rounded-[3px]" style={{ flexGrow: p.value, background: p.color }} />
      ))}
    </div>
  )
}

/** Small stat tile: label and a 20 px figure. */
export function StatTile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex-1 rounded-2xl bg-base-300 p-3">
      <span className="block text-sm text-muted">{label}</span>
      <span className="block text-xl font-bold tabular">{value}</span>
    </div>
  )
}

/** Filter chips (44 px). Selected = filled with the text colour. */
export function FilterChips<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-2 overflow-x-auto px-4 mb-3">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value}
          className={`shrink-0 min-h-11 px-4 rounded-xl border border-neutral font-bold ${value === o.value ? 'bg-base-content text-base-100' : ''}`}
          onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

/** QA CH10: the muted "Not confirmed" chip. ❓ stays in the notes vault only; never red. */
export function NotConfirmed() {
  return <span className="inline-block rounded-md bg-base-300 px-2 py-0.5 text-sm font-normal text-muted align-middle">{tr('Not confirmed')}</span>
}

/**
 * QA CH17: actions at the foot of a sheet. Full-width rows with an icon and a word each; Delete last, set apart.
 */
export function SheetActions({ actions, onDelete }: { actions: { label: string; icon: IconName; onClick?: () => void; to?: string }[]; onDelete?: () => void }) {
  const row = 'w-full min-h-12 flex items-center gap-3 text-left font-bold'
  return (
    <div className="border-t border-neutral pt-1">
      <ul className="divide-y divide-neutral">
        {actions.map((a) => (
          <li key={a.label}>{a.to
            ? <Link to={a.to} onClick={a.onClick} className={row}><Icon name={a.icon} />{a.label}</Link>
            : <button type="button" onClick={a.onClick} className={row}><Icon name={a.icon} />{a.label}</button>}</li>
        ))}
      </ul>
      {onDelete && <button type="button" onClick={onDelete} className={`${row} mt-4 pt-1 border-t-4 border-base-300`}><Icon name="trash" />{tr('Delete')}</button>}
    </div>
  )
}
