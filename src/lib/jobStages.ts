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

/** Current = first group with an unticked step (else the last). */
export function currentGroupKey(j: Job) {
  const gs = stageGroups(j)
  return (gs.find((g) => g.steps.some((s) => !s.done)) ?? gs[gs.length - 1])?.key ?? LOOSE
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
