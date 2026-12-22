import { runBatch, type StrategyId, type Terms } from '@open-co-audit/engine'

onmessage = ({ data }: MessageEvent<{ strategies: StrategyId[]; terms: Terms; runs: number }>) => {
  for (const strategy of data.strategies) postMessage(runBatch(strategy, data.terms, data.runs))
}
