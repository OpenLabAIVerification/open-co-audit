import type { Outcome, Party, StrategyId, Terms } from './types.ts'
import { TERM_RANGES } from './params.ts'
import { createWorld, dayOf, judge, other, step } from './world.ts'

export interface BatchResult {
  strategy: StrategyId
  runs: number
  outcomes: Record<Outcome, number>
  /** Days to an upheld case, sorted. Empty when no run was proven. */
  daysToProof: number[]
  /** Days to a finished covert run, sorted. Empty when none finished. */
  daysToFinish: number[]
  /** Covert progress when each run ended, averaged. */
  meanProgress: number
}

/** Scripted auditors against a scripted operator. Same seeds, same terms, same result. */
export function runBatch(strategy: StrategyId, terms: Terms, runs: number, inspector: Party = 'us', firstSeed = 1): BatchResult {
  const outcomes: Record<Outcome, number> = { 'breach-proven': 0, 'run-completed': 0, 'treaty-collapsed': 0, horizon: 0 }
  const daysToProof: number[] = []
  const daysToFinish: number[] = []
  let progress = 0
  for (let i = 0; i < runs; i++) {
    const world = createWorld({ seed: firstSeed + i, seat: 'watch', party: inspector, strategy, terms, mirror: false, record: false })
    while (!world.outcome) step(world)
    outcomes[world.outcome]++
    progress += world.progress
    if (judge(world, 'audit') === 'won' && world.outcome === 'breach-proven') daysToProof.push(dayOf(world.tick))
    if (world.outcome === 'run-completed') daysToFinish.push(dayOf(world.tick))
  }
  const sorted = (days: number[]) => days.sort((a, b) => a - b)
  return { strategy, runs, outcomes, daysToProof: sorted(daysToProof), daysToFinish: sorted(daysToFinish), meanProgress: progress / runs }
}

export interface ShareResult {
  operator: Party
  /** Percent of the operator's racks closed to auditors. */
  share: number
  batch: BatchResult
}

const { min, max, step: stride } = TERM_RANGES.exemptShare
/** Every share the terms allow, in percent. */
export const SHARES: number[] = Array.from({ length: (max - min) / stride + 1 }, (_, i) => min + i * stride)
/** Few are enough: no auditor sees these racks, so the seed does not change the result. */
export const SWEEP_RUNS = 5

/** An operator that trains in the exempted racks, at every share, seated as either party. */
export function* sweepShare(terms: Terms, runs = SWEEP_RUNS): Generator<ShareResult> {
  for (const operator of ['us', 'cn'] as const) for (const share of SHARES) {
    yield { operator, share, batch: runBatch('share', { ...terms, exemptShare: share }, runs, other(operator)) }
  }
}

/** The smallest share at which most covert runs finish. From there the share is no longer too small to matter in this model. */
export const breakingShare = (results: ShareResult[], operator: Party): number | null =>
  results.filter((r) => r.operator === operator && r.batch.outcomes['run-completed'] > r.batch.runs / 2)
    .reduce<number | null>((least, { share }) => (least === null || share < least ? share : least), null)

export const median = (sorted: number[]): number | null => sorted[Math.floor((sorted.length - 1) / 2)] ?? null
