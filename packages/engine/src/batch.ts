import type { Outcome, Party, StrategyId, Terms } from './types.ts'
import { createWorld, dayOf, judge, step } from './world.ts'

export interface BatchResult {
  strategy: StrategyId
  runs: number
  outcomes: Record<Outcome, number>
  /** Days to an upheld case, sorted. Empty when no run was proven. */
  daysToProof: number[]
  /** Covert progress when each run ended, averaged. */
  meanProgress: number
}

/** Scripted auditors against a scripted operator. Same seeds, same terms, same result. */
export function runBatch(strategy: StrategyId, terms: Terms, runs: number, inspector: Party = 'us', firstSeed = 1): BatchResult {
  const outcomes: Record<Outcome, number> = { 'breach-proven': 0, 'run-completed': 0, 'treaty-collapsed': 0, horizon: 0 }
  const daysToProof: number[] = []
  let progress = 0
  for (let i = 0; i < runs; i++) {
    const world = createWorld({ seed: firstSeed + i, seat: 'watch', party: inspector, strategy, terms, mirror: false, record: false })
    while (!world.outcome) step(world)
    outcomes[world.outcome]++
    progress += world.progress
    if (judge(world, 'audit') === 'won' && world.outcome === 'breach-proven') daysToProof.push(dayOf(world.tick))
  }
  return { strategy, runs, outcomes, daysToProof: daysToProof.sort((a, b) => a - b), meanProgress: progress / runs }
}

export const median = (sorted: number[]): number | null => sorted[Math.floor((sorted.length - 1) / 2)] ?? null
