import { useRef, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Icon } from './Icon'
import { tr } from '../i18n'

/** Is some of this element's text selected? */
function selectedIn(el: Element) {
  const s = getSelection()
  return !!s && !s.isCollapsed && !!s.toString().trim() && s.containsNode(el, true)
}

/**
 * A row that opens something, with text you can still select and copy. Words inside a real <button> or <a> can't be
 * selected (and a phone shows its link menu instead), so this is a plain box that acts like one.
 * The tap that ends or drops a selection doesn't open anything.
 */
export function Tap({ to, onClick, label, children, className = '', ...rest }: { to?: string; onClick?: () => void; label?: string; children: ReactNode; className?: string } & Omit<HTMLAttributes<HTMLDivElement>, 'onClick'>) {
  const nav = useNavigate(), had = useRef(false)
  const go = () => { if (to) nav(to); else onClick?.() }
  return (
    <div {...rest} role={to ? 'link' : 'button'} tabIndex={0} aria-label={label} className={`tap ${className}`}
      onPointerDown={(e) => { had.current = selectedIn(e.currentTarget) }}
      onClick={(e: MouseEvent<HTMLDivElement>) => {
        if (had.current || selectedIn(e.currentTarget)) { had.current = false; return }
        if (to && (e.ctrlKey || e.metaKey)) window.open(`#${to}`, '_blank', 'noopener')
        else go()
      }}
      onKeyDown={(e: KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || (!to && e.key === ' '))) { e.preventDefault(); go() } }}>
      {children}
    </div>
  )
}

/** The one way into editing: a pencil at the right edge of a line, 44 px to tap. */
export const Pencil = ({ label, onClick, className = '' }: { label: string; onClick: () => void; className?: string }) => (
  <button type="button" className={`shrink-0 w-11 h-11 -me-2 flex items-center justify-center text-muted ${className}`} aria-label={tr('Edit {x}', { x: label })} onClick={onClick}><Icon name="edit" size={18} /></button>
)
