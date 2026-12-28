import { createContext, useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Flag, Photo } from '../db'
import { useBack } from '../lib/backStack'
import { usePhotoUrl } from '../lib/usePhoto'
import { Icon, type IconName } from './Icon'
import { MenuButton, type MenuOption } from './MenuButton'
import { drawnArea } from '../lib/marks'
import { PhotoMarks } from './PhotoMarks'
import { Pencil, Tap } from './Tap'
import { tr } from '../i18n'

/*
 * Picture garage (26 Dec, design/BUILD-SPEC.md): the shared pieces of the note-style pages.
 * Page = PageHead + NoteBody (NoteHeading, NoteRow …) + one AddRow. Forms = FormField, Choices, SaveBar.
 * Classes (.note-row, .box, .choice, .link-btn, .plate, .tick) are at the end of index.css.
 */

/** Where AddRow puts the page's buttons: inside the bottom bar, above the two tabs. */
export const DockSlot = createContext<HTMLElement | null>(null)

export function PageHead({ title, sub, back, close, action }: { title: ReactNode; sub?: ReactNode; /** parent page; leave out on Vehicles and My stuff */ back?: string; /** a cross instead of the arrow, for a page that is one form */ close?: boolean; action?: ReactNode }) {
  const goBack = useBack(back ?? '/')
  return (
    <header className="flex items-start gap-1 px-4 pt-[calc(14px+env(safe-area-inset-top))] pb-3 min-h-16">
      {back && <a href={`#${back}`} onClick={(e) => { e.preventDefault(); goBack() }} aria-label={close ? tr('Close') : tr('Back')} className="w-11 h-11 -ms-2 shrink-0 flex items-center justify-center"><Icon name={close ? 'close' : 'arrowBack'} /></a>}
      {/* The arrow and the button stay level with the first line of a long title. */}
      <div className="flex-1 min-w-0 pt-1.5">
        <h1 className="text-[26px] max-[359px]:text-[22px] leading-tight break-words">{title}</h1>
        {sub && <p className="text-sm text-muted">{sub}</p>}
      </div>
      {action}
    </header>
  )
}

export const NoteBody = ({ children }: { children: ReactNode }) => <div className="px-4">{children}</div>
export const NoteHeading = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="flex items-end gap-2"><h2 className="note-h flex-1">{children}</h2>{action}</div>
)

/** One line of a note: name (and a muted line under it), a value on the right, then a pencil or an arrow. */
export function NoteRow({ title, sub, value, tone, bold, end, lead, line = true, to, onClick, label }: {
  title: ReactNode; sub?: ReactNode; value?: ReactNode; /** amber = needs you soon. Never red. */ tone?: 'soon'
  bold?: boolean; end?: 'edit' | 'chevron'; lead?: ReactNode; line?: boolean; to?: string; onClick?: () => void; label?: string
}) {
  const cls = `note-row ${line ? 'note-line' : ''}`
  const body = <>
    {lead}
    {/* No room for both: the value goes under the title instead of breaking its words. */}
    <span className={`flex-1 min-w-0 flex flex-wrap items-center gap-x-3 ${sub ? 'py-1.5' : 'py-1'}`}>
      <span className="grow shrink basis-32 min-w-0">
        <span className={`block leading-snug break-words ${bold ? 'font-semibold' : ''}`}>{title}</span>
        {sub && <span className="block mt-0.5 text-sm leading-snug text-muted">{sub}</span>}
      </span>
      {value && <span className={`text-[15px] tabular max-w-full ${tone === 'soon' ? 'text-warning' : 'text-muted'}`}>{value}</span>}
    </span>
  </>
  // A pencil is the only part that edits: the words stay words.
  if (end === 'edit' && onClick) return <div className={`${cls} !gap-1`}>{body}<Pencil label={label ?? (typeof title === 'string' ? title : '')} onClick={onClick} /></div>
  const inside = <>{body}{end && <Icon name={end} size={20} className="text-muted" />}</>
  if (to || onClick) return <Tap to={to} onClick={onClick} className={cls} label={label}>{inside}</Tap>
  return <div className={cls}>{inside}</div>
}

/** A plus and one word, no fill: the add button of a heading, a page or a tab. */
export const AddButton = ({ children, label, onClick }: { children: ReactNode; /** when the word alone says too little */ label?: string; onClick: () => void }) => (
  <button type="button" className="add-btn" aria-label={label} onClick={onClick}><Icon name="add" size={20} />{children}</button>
)
/** A part of a page with a line across the full width above it. Its add button sits at the right of the heading. */
export const Section = ({ title, action, first, children }: { title: ReactNode; action?: ReactNode; first?: boolean; children?: ReactNode }) => (
  <section className={`-mx-4 px-4 ${first ? '' : 'mt-3.5 pt-1 border-t border-neutral'}`}>
    <div className="flex items-center gap-3 min-h-11"><h2 className="flex-1 min-w-0 text-[19px] leading-tight">{title}</h2>{action}</div>
    {children}
  </section>
)

export interface AddAction { icon: IconName; label: string; onClick: () => void }
/** One slim line of add buttons just above the bottom bar, for long pages. */
export function AddRow({ label, actions }: { label?: string; actions: AddAction[] }) {
  const slot = useContext(DockSlot)
  if (!slot) return null
  return createPortal(
    <div role="group" aria-label={label ?? tr('Add')} className="flex flex-wrap justify-around gap-x-2 -my-1">
      {actions.map((a) => <AddButton key={a.label} onClick={a.onClick}>{a.label}</AddButton>)}
    </div>, slot)
}

// ---------- Forms ----------
export const FormField = ({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) => (
  <label className="block min-w-0"><span className="block text-sm text-muted mb-1">{label}</span>{children}{hint && <span className="block text-sm text-muted mt-1">{hint}</span>}</label>
)
/** Two or three outlined choices side by side; the picked one has a thicker accent edge. */
export function Choices<T extends string>({ label, value, options, onChange }: { label?: string; value?: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label}>
      {label && <span className="block text-sm text-muted mb-1">{label}</span>}
      <div className="flex gap-2">
        {options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} className="choice" onClick={() => onChange(o.value)}>{o.label}</button>)}
      </div>
    </div>
  )
}
/** One of several choices that wrap onto more lines. */
export const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={on} className="choice !flex-none !px-4" onClick={onClick}>{children}</button>
)
/** A choice from a list in a form (V11): the dark box with an arrow. Buttons on a page use MenuButton. */
export const PickField = <T extends string>({ label, value, options, onPick, disabled }: { label: string; value?: T; options: MenuOption<T>[]; onPick: (v: T) => void; disabled?: boolean }) => (
  <div className="min-w-0">
    <span className="block text-sm text-muted mb-1" aria-hidden="true">{label}</span>
    <MenuButton<T> label={label} value={value} options={options} onPick={onPick} disabled={disabled} className="box pick-box" />
  </div>
)
/** Looks like a field, opens something (a calendar). */
export const FormButton = ({ label, muted, onClick, children }: { label: string; muted?: boolean; onClick: () => void; children: ReactNode }) => (
  <div className="min-w-0">
    <span className="block text-sm text-muted mb-1" aria-hidden="true">{label}</span>
    <button type="button" className="box flex items-center gap-2" onClick={onClick}>
      <span className="sr-only">{label}: </span><span className={`flex-1 min-w-0 ${muted ? 'text-muted' : ''}`}>{children}</span><Icon name="event" size={20} className="text-muted max-[359px]:!hidden" />
    </button>
  </div>
)
export const SaveButton = ({ children, disabled }: { children?: ReactNode; disabled?: boolean }) => (
  <button type="submit" disabled={disabled} className="btn btn-primary w-full !rounded-[10px]">{children ?? tr('Save')}</button>
)
/** A full page that adds something: Cancel and Save in the bottom bar's place, the same bar as EditBar. Cancel does what the page's back arrow does. */
export function SaveBar({ form, disabled, back, label }: { /** instead of Save */ label?: string; /** the form's id */ form: string; /** grey until what is required is filled in */ disabled?: boolean; /** the same as PageHead's `back` */ back: string }) {
  const slot = useContext(DockSlot), leave = useBack(back)
  if (!slot) return null
  return createPortal(
    <div className="flex gap-2.5 py-1">
      <button type="button" data-savebar className="btn choice !flex-none !px-4 !font-semibold" onClick={leave}>{tr('Cancel')}</button>
      <button type="submit" form={form} disabled={disabled} className="btn btn-primary flex-1 !rounded-[10px]">{label ?? tr('Save')}</button>
    </div>, slot)
}
/** "Save and add another": after the last box of such a page. */
export const SaveMore = ({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) => (
  <button type="button" disabled={disabled} className={`link-btn self-start ${disabled ? '!text-muted' : ''}`} onClick={onClick}>{tr('Save and add another')}</button>
)

// ---------- Pictures ----------
/** A photo with its drawing on it. `fit`: cover fills the box (marks stay in place), whole keeps its shape. */
export function MarkedPhoto({ p, fit = 'cover', className = '', alt = '' }: { p: Photo; fit?: 'cover' | 'whole'; className?: string; alt?: string }) {
  const url = usePhotoUrl(p.id)
  const w = p.width ?? 1280, h = p.height ?? 960
  // A photo fills the box. Of a sketch the part that is drawn on shows whole, on its own background.
  const a = p.sketch ? drawnArea(p.marks ?? [], w, h, p.grid) : { x: 0, y: 0, w, h }
  const scale = `${p.sketch ? 'min' : 'max'}(100cqw / ${a.w}, 100cqh / ${a.h})`
  const pic = <span className="relative block" style={fit === 'whole' ? { aspectRatio: `${w} / ${h}` } : { width: `calc(${w} * ${scale})`, height: `calc(${h} * ${scale})`, position: 'absolute', left: '50%', top: '50%', transform: `translate(${(-100 * (a.x + a.w / 2)) / w}%, ${(-100 * (a.y + a.h / 2)) / h}%)` }}>
    {url && <img src={url} alt={alt} className="absolute inset-0 w-full h-full" />}
    <PhotoMarks marks={p.marks ?? []} width={w} height={h} grid={p.grid} />
  </span>
  return <span className={`relative block overflow-hidden rounded-[10px] ${p.sketch ? 'bg-[#1E1C26]' : 'bg-base-300'} ${className}`} style={fit === 'cover' ? { containerType: 'size' } : undefined}>{pic}</span>
}

export const flagWhen: Record<Flag['when'], string> = { soon: tr('Change soon'), next: tr('Next job'), someday: tr('Some day') }
