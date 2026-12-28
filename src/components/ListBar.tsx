import { useState, type ReactNode } from 'react'
import { useRemembered } from './ui'
import { Icon, type IconName } from './Icon'
import { Sheet } from './inplace'
import { tr } from '../i18n'

/*
 * Search, Filter, Sort and Select in one row, the same on Owned, the Wishlist and Service history (PAGE-RULES 6 and 7).
 */

/** An icon in a box, 44 by 48, with a number on its corner while something is on. */
const IconBox = ({ icon, label, count = 0, onClick }: { icon: IconName; label: string; count?: number; onClick: () => void }) => (
  <button type="button" aria-label={label} onClick={onClick} className={`relative w-11 h-12 shrink-0 rounded-[10px] border flex items-center justify-center ${count ? 'border-primary bg-base-300 text-primary' : 'border-neutral'}`}>
    <Icon name={icon} size={21} />
    {count > 0 && <span className="absolute -top-2 -end-2 min-w-5 h-5 px-1.5 rounded-full bg-primary text-primary-content text-xs font-bold flex items-center justify-center tabular">{count}</span>}
  </button>
)
export const SearchBox = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <label className="box flex items-center gap-2.5 !py-0 @max-[17rem]:!px-2 flex-1 min-w-0 focus-within:!border-primary">
    <Icon name="search" size={20} className="text-muted shrink-0 @max-[17rem]:!hidden" />
    <input type="search" aria-label={tr('Search')} placeholder={tr('Search')} value={value} onChange={(e) => onChange(e.target.value)} className="flex-1 min-w-0 h-[46px] bg-transparent !outline-none text-base @max-[17rem]:placeholder:text-[15px] placeholder:text-muted placeholder:opacity-100" />
    {value && <button type="button" aria-label={tr('Clear')} className="w-11 h-11 -me-3 shrink-0 flex items-center justify-center text-muted" onClick={() => onChange('')}><Icon name="close" size={20} /></button>}
  </label>
)
export function ListBar({ q, onSearch, filters, onFilter, sort, onSort, onSelect }: { q: string; onSearch: (v: string) => void; /** how many are on */ filters: number; onFilter: () => void; /** the one in use, for screen readers */ sort: string; onSort: () => void; onSelect?: () => void }) {
  return (
    <div className="@container flex gap-2">
      <SearchBox value={q} onChange={onSearch} />
      <IconBox icon="filter" label={filters ? tr('Filter, {n} on', { n: filters }) : tr('Filter')} count={filters} onClick={onFilter} />
      <IconBox icon="swapVert" label={tr('Sort by {x}', { x: sort })} onClick={onSort} />
      {onSelect && <IconBox icon="checklist" label={tr('Select several')} onClick={onSelect} />}
    </div>
  )
}

/** The filters that are on, each with a cross, then Clear and how many are left. */
export const FilterChips = ({ chips, onClear, left }: { chips: { key: string; label: string; off: () => void }[]; onClear: () => void; left: string }) => !chips.length ? null : (
  <div className="flex flex-wrap items-center gap-x-2 mt-1.5">
    {chips.map((c) => <button key={c.key} type="button" className="min-h-11 flex items-center max-w-full" aria-label={tr('Remove filter {x}', { x: c.label })} onClick={c.off}>
      <span className="min-w-0 min-h-9 rounded-[9px] bg-base-300 px-2.5 py-1 flex items-center gap-1.5 text-sm font-medium"><span className="min-w-0 break-words text-start">{c.label}</span><Icon name="close" size={16} className="text-muted" /></span></button>)}
    <button type="button" className="link-btn !text-sm !px-1.5" onClick={onClear}>{tr('Clear')}</button>
    <span className="ms-auto text-sm text-muted tabular">{left}</span>
  </div>
)

/** A few choices side by side in one frame: the parts of a filter, and Vehicle, Project, Type on Spending. */
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-[10px] border border-neutral bg-base-200 p-0.5">
      {options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
        className={`flex-auto min-w-0 min-h-11 px-1 rounded-lg text-[15px] font-semibold ${value === o.value ? 'bg-primary text-primary-content' : ''}`}>{o.label}</button>)}
    </div>
  )
}

export interface CheckOption { value: string; label: string; count: number }
/** Ticks in two columns with counts; long lists show the first ones, and always those that are on. */
export function CheckGrid({ title, action, options, on, onToggle, show = 6 }: { title: string; action?: ReactNode; options: CheckOption[]; on: string[]; onToggle: (v: string) => void; show?: number }) {
  const [all, setAll] = useState(false)
  if (!options.length && !action) return null
  const shown = all || options.length <= show + 1 ? options : options.filter((o, i) => i < show || on.includes(o.value))
  return (
    <section role="group" aria-label={title}>
      <div className="flex items-center gap-3 min-h-11"><h3 className="flex-1 text-[15px]">{title}</h3>{action}</div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(9.6rem,1fr))] gap-x-[18px]">{shown.map((o) => (
        <button key={o.value} type="button" role="checkbox" aria-checked={on.includes(o.value)} className="flex items-center gap-3 min-h-11 py-1 text-start" onClick={() => onToggle(o.value)}>
          <span className="tick">{on.includes(o.value) && <Icon name="check" size={18} />}</span><span className="flex-1 min-w-0 break-words leading-snug">{o.label}</span><span className="text-sm text-muted tabular">{o.count}</span>
        </button>))}</div>
      {shown.length < options.length && <button type="button" className="link-btn" onClick={() => setAll(true)}>{tr('Show {n} more', { n: options.length - shown.length })}</button>}
    </section>
  )
}
/** Clear all and "Show 6 items", always in sight at the bottom of a filter. */
export const FilterEnd = ({ text, onClear, onShow }: { text: string; onClear: () => void; onShow: () => void }) => (
  <div className="sticky -bottom-4 -mx-4 px-4 pt-3 mt-3 -mb-4 pb-4 z-10 bg-base-200 flex gap-2.5">
    <button type="button" className="btn choice !flex-none !px-4" onClick={onClear}>{tr('Clear all')}</button>
    <button type="button" className="btn btn-primary flex-1 !rounded-[10px]" onClick={onShow}>{text}</button>
  </div>
)

// ---------- Sort and group ----------
/** What a sort is called, and what the two ways round are called: as it starts, and turned round. */
export interface SortOption<S extends string> { value: S; label: string; ways: [string, string] }
/** Sort, direction and group of one list, remembered. */
export function useSort<S extends string, G extends string>(key: string, sort: S, group: G) {
  const [raw, setRaw] = useRemembered<string>(`${key}.sort`, sort), [g, setG] = useRemembered<G>(`${key}.group`, group)
  const by = raw.replace('-', '') as S, turned = raw.startsWith('-')
  return { by, turned, group: g, setGroup: setG, /** the same one again turns it round */ pick: (s: S) => setRaw(s === by && !turned ? `-${s}` : s) }
}
export function SortSheet<S extends string, G extends string>({ open, onClose, sort, options, groups }: { open: boolean; onClose: () => void; sort: ReturnType<typeof useSort<S, G>>; options: SortOption<S>[]; groups: { value: G; label: string }[] }) {
  return (
    <Sheet open={open} title={tr('Sort and group')} onClose={onClose}>
      <h3 className="text-[15px]">{tr('Sort by')}</h3>
      <div role="radiogroup" aria-label={tr('Sort by')}>{options.map((o) => {
        const on = o.value === sort.by
        return <button key={o.value} type="button" role="radio" aria-checked={on} className="w-full min-h-12 flex items-center gap-3 text-start" onClick={() => sort.pick(o.value)}>
          <span className={`w-[22px] h-[22px] shrink-0 rounded-full ${on ? 'border-[7px] border-primary' : 'border-2 border-muted'}`} />
          <span className={`flex-1 ${on ? 'font-semibold' : ''}`}>{o.label}</span>
          {on && <span className="flex items-center gap-1.5 text-[15px] font-semibold text-primary"><Icon name="swapVert" size={18} />{o.ways[sort.turned ? 1 : 0]}</span>}
        </button>
      })}</div>
      <h3 className="text-[15px] mt-3 mb-2">{tr('Group by')}</h3>
      <Segments label={tr('Group by')} value={sort.group} options={groups} onChange={sort.setGroup} />
    </Sheet>
  )
}
