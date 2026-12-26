import { runBatch, type StrategyId, sweepShare, type Terms } from '@open-co-audit/engine'

onmessage = ({ data }: MessageEvent<{ strategies: StrategyId[]; terms: Terms; runs: number }>) => {
  for (const strategy of data.strategies) postMessage(runBatch(strategy, data.terms, data.runs))
  for (const result of sweepShare(data.terms)) postMessage(result)
}
