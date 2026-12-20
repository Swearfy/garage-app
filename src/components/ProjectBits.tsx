import { Link } from 'react-router'
import type { Job, JobStatus, Tool } from '../db'
import { Icon, type IconName } from './Icon'
import { IconTile, type Tint } from './IconTile'
import { needsOf } from '../lib/stuff'
import { isOpenLane } from '../lib/board'
import { tr, trv } from '../i18n'

/** Progress bar with words beside it ("3 of 10 jobs"). Colour is never the only signal. */
/** Steps progress (the label prop is kept for callers; the text is always steps). */
export function ProgressBar({ done, total }: { done: number; total: number; label?: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="flex items-center gap-3">
      <span className="flex-1 h-2.5 rounded-[3px] bg-base-300 overflow-hidden" role="img" aria-label={tr('{done} of {n} steps', { done, n: total })}>
        <span className="block h-full rounded-[3px] bg-primary" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-sm text-muted tabular whitespace-nowrap">{tr('{done} of {n} steps', { done, n: total })}</span>
    </div>
  )
}

/** Small label chip. Filled for a vehicle, outlined for a project. */
export function Chip({ children, outline }: { children: React.ReactNode; outline?: boolean }) {
  return <span className={`inline-block rounded-md px-2 py-0.5 text-sm font-bold ${outline ? 'border border-neutral' : 'bg-base-300'}`}>{children}</span>
}

/** Jobs in a project, in the user's order (then oldest first). */
export const inOrder = (jobs: Job[]) =>
  [...jobs].sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.createdAt.localeCompare(b.createdAt))

/** The one next job: something in progress first, otherwise the first open job in order. */
export const nextJob = (jobs: Job[]) => {
  const open = inOrder(jobs).filter((j) => isOpenLane(j.status))
  return open.find((j) => j.status === 'In progress') ?? open[0]
}

/** What a job still needs: tools not owned and parts not bought. */
export function missing(j: Job, tools: Tool[]) {
  // Mao v9: anything already owned (linked to Stuff) isn't "to get".
  const left = needsOf(j, tools).filter((n) => !n.have)
  const t = left.filter((n) => n.kind === 'tool').length
  const p = left.length - t
  const words = [t && `${t} tool${t === 1 ? '' : 's'}`, p && `${p} part${p === 1 ? '' : 's'}`].filter(Boolean)
  return { tools: t, parts: p, text: words.join(', ') }
}

/** One icon and tint per job status, the same everywhere. */
export const statusLook: Record<JobStatus, [IconName, Tint]> = {
  'In progress': ['build', 'blue'], 'Waiting for tools or parts': ['pause', 'amber'], Planned: ['schedule', 'grey'],
  Done: ['taskAlt', 'green'], 'Sent to a shop': ['storefront', 'grey'], Idea: ['add', 'grey'], Paused: ['pause', 'violet'], Dropped: ['close', 'grey'],
}

/** Job row: title, vehicle and project chips, then a steps bar or what it's waiting for. */
export function JobCardRow({ j, vehicle, project, tools, number }: { j: Job; vehicle?: string; project?: string; tools?: Tool[]; number?: number }) {
  const done = j.steps.filter((s) => s.done).length
  const waiting = j.status === 'Waiting for tools or parts' && tools ? missing(j, tools).text : ''
  return (
    <Link to={`/jobs/${j.id}`} className={`list-row-link px-0 ${j.status === 'Done' ? 'text-muted' : ''}`}>
      {number != null
        ? <span className="w-10 h-10 shrink-0 rounded-xl bg-base-300 flex items-center justify-center font-bold tabular" aria-label={`Number ${number}`}>{number}</span>
        : <IconTile name={statusLook[j.status][0]} tint={statusLook[j.status][1]} />}
      <span className="flex-1 min-w-0">
        <span className="block font-bold">{j.title}</span>
        {(vehicle || project) && <span className="flex flex-wrap gap-1 my-1">{vehicle && <Chip>{vehicle}</Chip>}{project && <Chip outline>{project}</Chip>}</span>}
        {waiting ? <span className="block text-sm">{tr('Waiting for:')}{' '}{waiting}</span>
          : j.steps.length > 0 && j.status !== 'Done' ? <ProgressBar done={done} total={j.steps.length} label="steps" />
          : <span className="block text-sm text-muted">{trv(j.status)}</span>}
      </span>
      <Icon name="chevron" />
    </Link>
  )
}

/** Money for a set of jobs (and a project's own tools). Never guesses: unpriced items are counted. */
export function money(jobs: Job[], tools: Tool[], extraToolIds: string[] = []) {
  const parts = jobs.flatMap((j) => j.parts)
  const spent = parts.filter((x) => x.bought).reduce((s, x) => s + (x.price ?? 0), 0) + jobs.reduce((s, j) => s + (j.shopCost ?? 0), 0)
  const toolIds = [...new Set([...extraToolIds, ...jobs.flatMap((j) => j.toolIds)])]
  const linked = toolIds.map((id) => tools.find((t) => t.id === id)).filter((t): t is Tool => !!t)
  const wish = linked.filter((t) => t.state === 'wishlist')
  const toBuyParts = parts.filter((x) => !x.bought)
  const price = (t: Tool) => t.deal?.price ?? t.price
  const toBuy = toBuyParts.reduce((s, x) => s + (x.price ?? 0), 0) + wish.reduce((s, t) => s + (price(t) ?? 0), 0)
  const unpriced = toBuyParts.filter((x) => x.price == null).length + wish.filter((t) => price(t) == null).length
  return { spent, toBuy, unpriced, linked, wish, toBuyParts, ready: linked.length - wish.length }
}
