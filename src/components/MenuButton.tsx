import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBackCloses } from '../lib/backCloses'
import { Icon, type IconName } from './Icon'

export interface MenuOption<T extends string> { value: T; label: string; /** a grey line under it */ hint?: string; icon?: IconName; /** colour class of the icon, such as text-success */ tint?: string }

/**
 * Three or more choices (PAGE-RULES 1.5): a button that shows the current one, and a small menu under it with that one ticked.
 * `children` replaces the look of the button (a status tag in a list); then `label` is all a screen reader gets, so say the current one in it.
 * With `value` left out it is a menu of actions: nothing is ticked.
 */
export function MenuButton<T extends string>({ label, value, options, onPick, className, children, disabled }: { label: string; value?: T; options: MenuOption<T>[]; onPick: (v: T) => void; className?: string; children?: ReactNode; disabled?: boolean }) {
  const [open, setOpen] = useState(false), [at, setAt] = useState<CSSProperties>({ opacity: 0 })
  const button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null)
  const now = options.find((o) => o.value === value)
  const close = (focus = true) => { setOpen(false); if (focus) button.current?.focus({ preventScroll: true }) }
  useBackCloses(open, () => close())
  // Under the button, or above it when there is no room; never past the edge of the screen.
  useLayoutEffect(() => {
    if (!open) return
    const b = button.current!.getBoundingClientRect(), m = menu.current!.getBoundingClientRect(), dock = document.querySelector('.main-nav')?.getBoundingClientRect().top ?? innerHeight
    const below = b.bottom + 6 + m.height <= Math.max(dock, innerHeight - 80), top = below || b.top - 6 - m.height < 8 ? b.bottom + 6 : b.top - 6 - m.height
    setAt({ top: Math.max(8, Math.min(top, innerHeight - m.height - 8)), left: Math.max(16, Math.min(b.left, document.documentElement.clientWidth - m.width - 16)) })
    ;(menu.current!.querySelector<HTMLElement>('[aria-checked="true"]') ?? menu.current!.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
  }, [open])
  useEffect(() => {
    if (!open) return
    const out = (e: Event) => { if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false) }
    // Only when the button really moved: the last bit of an earlier scroll, or the keyboard going away, may still arrive after opening.
    const top = button.current!.getBoundingClientRect().top
    const away = () => { if (Math.abs((button.current?.getBoundingClientRect().top ?? 1e6) - top) > 4) setOpen(false) }
    addEventListener('pointerdown', out, true); addEventListener('scroll', away, true); addEventListener('resize', away)
    return () => { removeEventListener('pointerdown', out, true); removeEventListener('scroll', away, true); removeEventListener('resize', away) }
  }, [open])
  function keys(e: KeyboardEvent) {
    const all = [...menu.current!.querySelectorAll<HTMLElement>('button')], i = all.indexOf(document.activeElement as HTMLElement)
    const to = e.key === 'ArrowDown' ? (i + 1) % all.length : e.key === 'ArrowUp' ? (i - 1 + all.length) % all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1
    if (to >= 0) { e.preventDefault(); all[to].focus() }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
    if (e.key === 'Tab') close(false)
  }
  return <>
    <button ref={button} type="button" disabled={disabled} aria-haspopup="menu" aria-expanded={open} aria-label={children || !now ? label : `${label}: ${now.label}`} className={className ?? 'pick-btn'} onClick={(e) => { e.stopPropagation(); setAt({ opacity: 0 }); setOpen(!open) }}>
      {children ?? <>{now?.icon && <Icon name={now.icon} size={18} className={now.tint} />}<span className="min-w-0 break-words text-start">{now?.label ?? label}</span><Icon name="expand" size={18} className="text-muted" /></>}
    </button>
    {/* In the page itself, not in the row: a list row would take the tap. The stops keep it from the row it belongs to. */}
    {open && createPortal(
      <div ref={menu} role="menu" aria-label={label} data-menu className="menu" style={at} onKeyDown={keys} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        {options.map((o) => (
          <button key={o.value} type="button" role={value === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={value === undefined ? undefined : o.value === value} className="menu-item" onClick={() => { close(); if (o.value !== value) onPick(o.value) }}>
            {o.icon && <Icon name={o.icon} size={19} className={o.tint ?? 'text-muted'} />}
            <span className="flex-1 min-w-0"><span className={`block ${o.value === value ? 'font-semibold' : ''}`}>{o.label}</span>{o.hint && <span className="block text-sm text-muted leading-snug">{o.hint}</span>}</span>
            {o.value === value && <Icon name="check" size={19} />}
          </button>
        ))}
      </div>, document.body)}
  </>
}

/** Two choices: one button that shows the current one and switches when tapped. `inside` = the small one within a box, such as miles in the mileage box. */
export function ToggleButton<T extends string>({ label, value, options, onChange, icon, inside, className = '' }: { label: string; value: T; options: [{ value: T; label: string }, { value: T; label: string }]; onChange: (v: T) => void; icon?: IconName; inside?: boolean; className?: string }) {
  const now = options.find((o) => o.value === value) ?? options[0], other = options.find((o) => o !== now)!
  return (
    <button type="button" className={`${inside ? 'pick-in' : 'pick-btn'} ${className}`} aria-label={`${label}: ${now.label}`} onClick={() => onChange(other.value)}>
      {icon && <Icon name={icon} size={18} className="text-primary" />}<span className="whitespace-nowrap">{now.label}</span><Icon name="swap" size={16} className="text-muted" />
    </button>
  )
}
