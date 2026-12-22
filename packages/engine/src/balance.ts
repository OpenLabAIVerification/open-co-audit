// Prints how scripted auditors fare against each strategy. Usage: pnpm balance [runs]
import { DEFAULT_TERMS, median, runBatch, STRATEGIES, type StrategyId } from './index.ts'

const runs = Number(process.argv[2] ?? 40)
const start = performance.now()
for (const reimageDays of [7, 14, 28]) {
  console.log(`\nRe-image every ${reimageDays} days, ${runs} simulated runs per strategy`)
  console.table(Object.fromEntries((Object.keys(STRATEGIES) as StrategyId[]).map((id) => {
    const r = runBatch(id, { ...DEFAULT_TERMS, reimageDays }, runs)
    return [id, { proven: r.outcomes['breach-proven'], completed: r.outcomes['run-completed'], collapsed: r.outcomes['treaty-collapsed'], open: r.outcomes.horizon, medianDay: median(r.daysToProof), progress: r.meanProgress.toFixed(2) }]
  })))
}
console.log(`${((performance.now() - start) / 1000).toFixed(1)} s`)
