export type BarTone = 'main' | 'ok' | 'warn' | 'late'
const fill: Record<BarTone, string> = { main: 'bg-primary', ok: 'bg-success', warn: 'bg-warning', late: 'bg-error' }

/** One bar: progress, a share of Spending, a budget. The words beside it always say the same, so pass them as `label`. */
export const Bar = ({ part, tone = 'main', label, thin }: { /** 0 to 1; more than 1 is a full bar */ part: number; tone?: BarTone; label: string; thin?: boolean }) => (
  <div role="img" aria-label={label} className={`bar ${thin ? 'bar-thin' : ''}`}><span className={fill[tone]} style={{ width: `${Math.max(part > 0 ? 2 : 0, Math.min(100, part * 100))}%` }} /></div>
)
/** A budget: green up to 80%, amber up to 100%, red over it. */
export const budgetTone = (spent: number, budget: number): BarTone => (spent > budget ? 'late' : spent >= budget * 0.8 ? 'warn' : 'ok')
