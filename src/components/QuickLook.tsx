import { quickLookKeys, type Vehicle } from '../db'

/** Quick look figures. ❓ marks anything not confirmed from the maker. Empty ones are left out. */
export function QuickLook({ v, onPhoto = false }: { v: Vehicle; onPhoto?: boolean }) {
  const rows = quickLookKeys.filter(([k]) => v.specs?.[k]?.value)
  if (!rows.length) return null
  return (
    <dl className={`grid grid-cols-2 gap-x-4 gap-y-1 ${onPhoto ? 'text-white' : ''}`}>
      {rows.map(([k, label]) => {
        const f = v.specs![k]!
        return (
          <div key={k} className="min-w-0">
            <dt className="text-sm opacity-90">{label}</dt>
            <dd className="font-bold">
              {f.value}
              {!f.confirmed && <span title="Not confirmed. Check before you rely on it."> ❓<span className="sr-only"> not confirmed</span></span>}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
