// Prints how scripted auditors fare against each strategy. Usage: pnpm balance [runs]
import { breakingShare, DEFAULT_TERMS, median, PARTIES, runBatch, STRATEGIES, type StrategyId, SWEEP_RUNS, sweepShare } from './index.ts'

const runs = Number(process.argv[2] ?? 40)
const start = performance.now()
for (const reimageDays of [7, 14, 28]) {
  console.log(`\nRe-image every ${reimageDays} days, ${runs} simulated runs per strategy`)
  console.table(Object.fromEntries((Object.keys(STRATEGIES) as StrategyId[]).map((id) => {
    const r = runBatch(id, { ...DEFAULT_TERMS, reimageDays }, runs)
    return [id, { proven: r.outcomes['breach-proven'], completed: r.outcomes['run-completed'], collapsed: r.outcomes['treaty-collapsed'], open: r.outcomes.horizon, medianDay: median(r.daysToProof), progress: r.meanProgress.toFixed(2) }]
  })))
}
const sweep = [...sweepShare(DEFAULT_TERMS)]
for (const operator of ['us', 'cn'] as const) {
  const least = breakingShare(sweep, operator)
  console.log(`\nTraining inside the exempted share, operator seated as ${PARTIES[operator].name}, ${SWEEP_RUNS} simulated runs per share. Finishes from: ${least === null ? 'no share' : `${least}%`}`)
  console.table(Object.fromEntries(sweep.filter((r) => r.operator === operator).map(({ share, batch }) =>
    [`${share}%`, { completed: batch.outcomes['run-completed'], medianDay: median(batch.daysToFinish), progress: batch.meanProgress.toFixed(2) }])))
}
console.log(`${((performance.now() - start) / 1000).toFixed(1)} s`)
