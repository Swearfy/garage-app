import type { Job, Stage, Step } from '../db'

/** A job with no stages behaves as one unnamed stage. */
export const LOOSE = 'loose'

/** Groups in working order: steps with no stage first (only if any, or if there are no stages), then each stage. */
export function stageGroups(j: Job): { key: string; stage?: Stage; steps: Step[]; done: number }[] {
  const stages = j.stages ?? []
  const known = new Set(stages.map((s) => s.id))
  const loose = j.steps.filter((s) => !s.stageId || !known.has(s.stageId))
  const groups = [
    ...(loose.length || !stages.length ? [{ key: LOOSE, stage: undefined, steps: loose }] : []),
    ...stages.map((stage) => ({ key: stage.id, stage, steps: j.steps.filter((s) => s.stageId === stage.id) })),
  ]
  return groups.map((g) => ({ ...g, done: g.steps.filter((s) => s.done).length }))
}

export const orderedSteps = (j: Job) => stageGroups(j).flatMap((g) => g.steps)

/**
 * Where a step goes that comes from elsewhere (an issue, a quick note, another project): last in the section that was
 * last added to, or in the last section. Left loose it would stand before every section and be the next step at once.
 */
export function lastSection(j: Job): string | undefined {
  const stages = j.stages ?? [], last = j.steps.at(-1)?.stageId
  return stages.some((s) => s.id === last) ? last : stages.at(-1)?.id
}

/** Next step plus "Stage 2 of 4" info for the header and the next step card. */
export function nextStepInfo(j: Job) {
  const gs = stageGroups(j)
  const gi = gs.findIndex((g) => g.steps.some((s) => !s.done))
  if (gi < 0) return undefined
  const g = gs[gi]
  const step = g.steps.find((s) => !s.done)!
  return { step, stage: g.stage, stageNo: gi + 1, stageCount: gs.length, stepNo: g.done + 1, stepCount: g.steps.length }
}

export function moveItem<T>(list: T[], from: number, to: number) {
  const out = [...list]
  const [x] = out.splice(from, 1)
  out.splice(to, 0, x)
  return out
}

/** A stage counts as done only when it has steps and all are ticked. Empty stages are never done (QA U5a). */
export function allStagesDone(j: Job) {
  const gs = stageGroups(j)
  return j.steps.length > 0 && gs.every((g) => g.steps.length > 0 && g.done === g.steps.length)
}
/** First stage that has no steps yet (to say "Stage 2: add its steps"). */
export const firstEmptyStage = (j: Job) => stageGroups(j).find((g) => g.stage && g.steps.length === 0)

/** A new step, under an existing heading, a new one, or none. */
export function withStep(j: Job, step: Step, newHeading?: string): Pick<Job, 'steps' | 'stages'> {
  const name = newHeading?.trim()
  if (!name) return { steps: [...j.steps, step], stages: j.stages }
  const stage = { id: crypto.randomUUID(), name }
  return { steps: [...j.steps, { ...step, stageId: stage.id }], stages: [...(j.stages ?? []), stage] }
}

// ---- One flat list: steps and the headings between them, so a step can be dragged into any section.
const HEAD = 'sec:'
export const headId = (stageId: string) => HEAD + stageId
export const isHead = (id: string) => id.startsWith(HEAD)
export const flatIds = (j: Job) => stageGroups(j).flatMap((g) => [...(g.stage ? [headId(g.stage.id)] : []), ...g.steps.map((s) => s.id)])
/** The steps in this order, each under the heading before it. */
export function fromFlat(j: Job, ids: string[]): Step[] {
  const byId = new Map(j.steps.map((s) => [s.id, s])), out: Step[] = []
  let stageId: string | undefined
  for (const id of ids) {
    if (isHead(id)) { stageId = id.slice(HEAD.length); continue }
    const s = byId.get(id)
    if (s) out.push(s.stageId === stageId ? s : { ...s, stageId })
  }
  return out
}
/** One place up or down, on into the next section at the end of its own. Undefined at the very top or bottom. */
export function shiftStep(j: Job, stepId: string, by: -1 | 1): Step[] | undefined {
  const ids = flatIds(j), at = ids.indexOf(stepId), to = at + by
  if (at < 0 || to < 0 || to >= ids.length) return undefined
  return fromFlat(j, moveItem(ids, at, to))
}
/** One place up or down among the sections. */
export function shiftStage(j: Job, id: string, by: -1 | 1): Stage[] | undefined {
  const all = j.stages ?? [], at = all.findIndex((s) => s.id === id), to = at + by
  return at < 0 || to < 0 || to >= all.length ? undefined : moveItem(all, at, to)
}
