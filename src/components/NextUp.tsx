import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { loadDue } from '../lib/reminders'
import { counts, needsOf, stockPlan } from '../lib/stuff'
import { Icon, type IconName } from './Icon'
import { IconTile, type Tint } from './IconTile'
import { tr } from '../i18n'

type Item = { key: string; to: string; icon: IconName; tint: Tint; title: string; detail: string; rank: number }
const MAX = 5

/**
 * Garage's one "Next up" list (3 to 5 rows): reminders overdue or due soon, jobs in progress with their
 * next step, and parts still to get for open jobs. Laid-up vehicles are skipped. Most urgent first.
 */
export function NextUp() {
  const items = useLiveQuery(async () => {
    const [due, jobs, vehicles, tools] = await Promise.all([loadDue(), db.jobs.toArray(), db.vehicles.toArray(), db.tools.toArray()])
    const byId = new Map(vehicles.map((v) => [v.id, v]))
    const resting = (id?: string) => { const v = id ? byId.get(id) : undefined; return !!v && (v.archived || !!(v as { laidUp?: boolean }).laidUp) }
    const name = (id?: string) => (id ? byId.get(id)?.nickname : undefined)
    const out: Item[] = []
    const stock = stockPlan(jobs, tools, vehicles)
    const shop = new Map<string, { things: number; jobs: number; busy: boolean }>()

    for (const { r, v, due: d } of due) {
      if (d.state !== 'overdue' && d.state !== 'soon') continue
      if (resting(r.vehicleId)) continue
      out.push({ key: `r-${r.id}`, to: '/reminders', icon: 'event', tint: 'amber', rank: d.state === 'overdue' ? 0 : 2,
        title: `${v ? `${v.nickname}: ` : ''}${r.title}`, detail: d.text })
    }
    for (const j of jobs) {
      if (resting(j.vehicleId)) continue
      const label = `${name(j.vehicleId) ? `${name(j.vehicleId)}: ` : ''}${j.title}`
      if (j.status === 'In progress') {
        const next = j.steps.find((s) => !s.done)
        out.push({ key: `j-${j.id}`, to: `/jobs/${j.id}`, icon: 'build', tint: 'blue', rank: 1, title: label,
          detail: next ? tr('Next step: {x}', { x: next.text }) : j.steps.length ? tr('All steps done. Finish the job?') : tr('In progress') })
      }
      // Kit 22:12: no per-job "Get N things" rows; shopping is summed per vehicle below.
      if (counts(j, vehicles)) {
        const left = needsOf(j, tools, stock).filter((n) => !n.have).length
        if (left) { const k = j.vehicleId ?? 'general'; const s = shop.get(k) ?? { things: 0, jobs: 0, busy: false }; s.things += left; s.jobs++; s.busy ||= j.status === 'In progress' || j.status === 'Waiting for tools or parts'; shop.set(k, s) }
      }
    }
    for (const [k, s] of shop) {
      out.push({ key: `s-${k}`, to: `/stuff?tab=buy&v=${k}`, icon: 'cart', tint: 'amber', rank: s.busy ? 3 : 4,
        title: tr('Shopping for {x}', { x: k === 'general' ? tr('General') : name(k) ?? tr('a vehicle') }), detail: `${tr('{n} thing', { n: s.things })} · ${tr('{n} job', { n: s.jobs })}` })
    }
    return out.sort((a, b) => a.rank - b.rank).slice(0, MAX)
  }, [])

  if (!items) return null
  return (
    <section aria-labelledby="nextup-h" className="mx-4 mb-3">
      <h2 id="nextup-h" className="section-label mb-1 flex items-center gap-2"><Icon name="event" size={18} />{tr('Next up')}</h2>
      {items.length === 0 ? <p className="card bg-base-200 p-4 text-muted">{tr('Nothing urgent. Nice.')}</p> : (
        <ul className="card bg-base-200 px-4 divide-y divide-neutral">
          {items.map((x) => (
            <li key={x.key}>
              <Link to={x.to} className="flex items-center gap-3 min-h-16 py-2">
                <IconTile name={x.icon} tint={x.tint} />
                <span className="flex-1 min-w-0">
                  <span className="block font-bold">{x.title}</span>
                  <span className="block text-sm text-muted">{x.detail}</span>
                </span>
                <Icon name="chevron" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
