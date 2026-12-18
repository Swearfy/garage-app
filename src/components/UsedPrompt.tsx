import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, now, type Job } from '../db'
import { amountText, tracked } from '../lib/stuff'
import { tr } from '../i18n'

/**
 * Asked once when a job is Done (rule 3): "Used 4 L of Oil 0W-20? Yes / Change / Skip".
 * Yes or Change takes it off the amount on hand; Skip leaves stock alone. Leftovers stay in Have.
 */
export function UsedPrompt({ job }: { job: Job }) {
  const tools = useLiveQuery(() => db.tools.toArray(), [])
  const [changing, setChanging] = useState<{ id: string; v: string } | null>(null)
  if (!tools || job.status !== 'Done') return null
  const ask = job.parts.flatMap((p) => {
    const t = tools.find((x) => x.id === p.itemId)
    return p.used === undefined && tracked(t) ? [{ p, t: t! }] : []
  })
  if (!ask.length) return null
  const { p, t } = ask[0]
  const qty = p.qty ?? 1
  async function answer(used: number | false) {
    await db.jobs.update(job.id, { parts: job.parts.map((x) => (x.id === p.id ? { ...x, used } : x)), updatedAt: now() })
    if (used !== false) await db.tools.update(t.id, { amount: Math.max(0, (t.amount ?? 0) - used), updatedAt: now() })
    setChanging(null)
  }
  return (
    <section aria-labelledby="used-h" className="card bg-base-200 mx-4 mb-3 p-4">
      <h2 id="used-h" className="font-bold mb-1">{tr('Used')}{' '}{amountText(qty, t.unit)} of {t.name}?</h2>
      <p className="text-sm text-muted mb-3">{tr('You have')}{' '}{amountText(t.amount ?? 0, t.unit)}. {ask.length > 1 ? `${ask.length - 1} more after this.` : ''}</p>
      {changing ? (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void answer(Number(changing.v) || 0) }}>
          <label className="flex items-center gap-2">{tr('Used')}{t.unit ? ` (${t.unit})` : ''}
            <input className="input w-24 tabular" type="number" step="any" min="0" inputMode="decimal" autoFocus value={changing.v} onChange={(e) => setChanging({ ...changing, v: e.target.value })} />
          </label>
          <button className="btn btn-primary">{tr('Save')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setChanging(null)}>{tr('Cancel')}</button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={() => answer(qty)}>{tr('Yes')}</button>
          <button type="button" className="btn btn-tonal" onClick={() => setChanging({ id: p.id, v: String(qty) })}>{tr('Change')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => answer(false)}>{tr('Skip')}</button>
        </div>
      )}
    </section>
  )
}
