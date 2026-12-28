import { useRef, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router'

/**
 * The tabs of a page (PAGE-RULES 1.9). Which one is open is in the address (?tab=), so Back, links and reload keep it.
 * Changing tab replaces the address: it never adds a step to Back. Other things in the address stay, unless `drop` names them.
 */
export function usePageTab<T extends string>(tabs: readonly T[], first: T = tabs[0], drop: string[] = []): [T, (t: T) => void] {
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab') as T | null
  return [asked && tabs.includes(asked) ? asked : first, (t) => {
    const next = new URLSearchParams(params)
    next.set('tab', t)
    for (const k of drop) next.delete(k)
    setParams(next, { replace: true })
  }]
}

export function PageTabs<T extends string>({ label, value, tabs, onChange, disabled }: { label: string; value: T; tabs: { value: T; label: string; /** "3/9" or 4, small and grey after the word */ count?: string | number }[]; onChange: (t: T) => void; /** while the top of the page is being edited */ disabled?: boolean }) {
  const list = useRef<HTMLDivElement>(null)
  function move(e: KeyboardEvent, i: number) {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!by) return
    e.preventDefault()
    const to = (i + by + tabs.length) % tabs.length
    onChange(tabs[to].value)
    ;(list.current?.children[to] as HTMLElement | undefined)?.focus()
  }
  return (
    <div ref={list} role="tablist" aria-label={label} className="page-tabs">
      {tabs.map((t, i) => (
        <button key={t.value} id={`tab-${t.value}`} type="button" role="tab" aria-selected={value === t.value} tabIndex={value === t.value ? 0 : -1} disabled={disabled} className="page-tab" onKeyDown={(e) => move(e, i)} onClick={() => onChange(t.value)}>
          {t.label}{t.count != null && t.count !== '' && <span className="page-tab-n tabular">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}
