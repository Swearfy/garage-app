import type { Budgets, Setting, Tool } from '../db'

/**
 * The two conversions of 28 Dec (db.version(13)). Plain functions, so an older backup, a row from Recently deleted
 * and the database itself all go through the same ones. Running them twice changes nothing.
 */

/** "Maybe later" is gone: it becomes nothing at all. `later: false` stays, it says "asked for" in buyLines. */
export function withoutLater<T extends Partial<Tool>>(t: T): T {
  if (t.later !== true) return t
  const { later: _gone, ...rest } = t
  return rest as T
}

/** The one monthly budget becomes the budget for all vehicles. */
export function budgetSettings<T extends Setting>(rows: T[]): T[] {
  const old = rows.find((r) => r.key === 'monthlyBudget')
  if (!old) return rows
  const rest = rows.filter((r) => r !== old), amount = Number(old.value)
  if (!(amount > 0) || rest.some((r) => r.key === 'budgets')) return rest
  return [...rest, { ...old, key: 'budgets', value: { all: { amount, per: 'month' }, vehicles: {} } satisfies Budgets }]
}
