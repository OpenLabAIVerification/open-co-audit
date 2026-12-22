import { useEffect, useRef, useState } from 'react'
import { ASSUMPTIONS, type BatchResult, DATASET, DEFAULT_TERMS, median, STRATEGIES, type StrategyId, TASKS } from '@open-co-audit/engine'
import { TermsForm } from './Briefing.tsx'
import { Dialog } from './Dialog.tsx'

const IDS = Object.keys(STRATEGIES) as StrategyId[]
const HIDING = IDS.filter((id) => id !== 'honest')
const RUNS = 60
const REPO = 'https://github.com/OpenLabAIVerification/open-co-audit'

/** Batches of scripted exercises: what each strategy does under chosen terms. */
export function Lab({ close }: { close: () => void }) {
  const [terms, setTerms] = useState(DEFAULT_TERMS)
  const [results, setResults] = useState<BatchResult[]>([])
  const [busy, setBusy] = useState(false)
  const worker = useRef<Worker | null>(null)
  useEffect(() => () => worker.current?.terminate(), [])

  const run = () => {
    worker.current?.terminate()
    const next = new Worker(new URL('./lab.worker.ts', import.meta.url), { type: 'module' })
    worker.current = next
    setResults([])
    setBusy(true)
    let seen = 0
    next.onmessage = ({ data }: MessageEvent<BatchResult>) => {
      setResults((all) => [...all, data])
      if (++seen === IDS.length) setBusy(false)
    }
    next.onerror = () => setBusy(false)
    next.postMessage({ strategies: IDS, terms, runs: RUNS })
  }

  const honest = results.find((r) => r.strategy === 'honest')
  return (
    <Dialog title="Strategy lab" close={close}>
      <p className="lead">Set the treaty terms, then run {RUNS} exercises per strategy with scripted players on both sides. The result tells you how this model behaves. It does not measure any real facility.</p>
      <TermsForm terms={terms} set={(t) => { setTerms(t); setResults([]) }} />
      <button className="button primary" onClick={run} disabled={busy}>{busy ? 'Running' : `Run ${RUNS * IDS.length} exercises`}</button>
      <ul className="key"><li><i className="won" />Breach proven</li><li><i className="open" />Unresolved, or treaty ended</li><li><i className="lost" />Covert run finished</li></ul>
      <ul className="bars">
        {HIDING.map((id) => {
          const r = results.find((x) => x.strategy === id)
          const won = r?.outcomes['breach-proven'] ?? 0
          const lost = r?.outcomes['run-completed'] ?? 0
          const day = r && median(r.daysToProof)
          return (
            <li key={id}>
              <div><b>{STRATEGIES[id].name}</b><span>{STRATEGIES[id].how}</span></div>
              <div className="track" role="img" aria-label={r ? `${won} of ${RUNS} proven, ${lost} finished` : 'Not run yet'}>
                {r && <><i className="won" style={{ flexGrow: won }}>{won > 5 && won}</i><i className="open" style={{ flexGrow: RUNS - won - lost }}>{RUNS - won - lost > 5 && RUNS - won - lost}</i><i className="lost" style={{ flexGrow: lost }}>{lost > 5 && lost}</i></>}
              </div>
              <span className="note">{r ? (day === null ? 'Never proven' : `Proven by day ${day} (median)`) : STRATEGIES[id].counter}</span>
            </li>
          )
        })}
      </ul>
      {honest && <p className="hint">Honest operator: {honest.outcomes['breach-proven']} of {RUNS} wrongly convicted.</p>}
    </Dialog>
  )
}

export function Method({ close }: { close: () => void }) {
  return (
    <Dialog title="Method" close={close}>
      <p className="lead">The simulator turns the <a href={`${REPO}/blob/main/PAPER.md`}>Open Co-Audit proposal</a> by Andrew Dickson into rules you can play against. It is built and maintained by <a href="https://github.com/AbdelStark">Abdel</a>. Outcomes are simulated and say nothing about what a real facility would show.</p>
      <h3>What is real</h3>
      <p>The {DATASET.name} dataset (<a href={DATASET.url}>source</a>, {DATASET.licence}, retrieved {DATASET.retrieved}) gives names, owners, power, compute and building counts. Positions are the nearest town.</p>
      <h3>What is invented</h3>
      <p>Floor plans, rack counts, auditors, operators and every event. No strategy in the simulator describes the conduct of a company or a state.</p>
      <h3>Numbers the model runs on</h3>
      <table>
        <thead><tr><th>Assumption</th><th>Value</th><th>Basis</th></tr></thead>
        <tbody>{Object.values(ASSUMPTIONS).map((a) => <tr key={a.label}><td>{a.label}</td><td>{a.value} {a.unit}</td><td>{a.basis}</td></tr>)}</tbody>
      </table>
      <h3>Chance that a check finds a covert rack</h3>
      <table>
        <thead><tr><th>Strategy</th><th>{TASKS.process.label}</th><th>{TASKS.inspect.label}</th><th>{TASKS.teardown.label}</th></tr></thead>
        <tbody>{HIDING.map((id) => {
          const { process, inspect, teardown } = STRATEGIES[id].detect
          return <tr key={id}><td>{STRATEGIES[id].name}</td>{[process, inspect, teardown].map((p, i) => <td key={i}>{Math.round(p * 100)}%</td>)}</tr>
        })}</tbody>
      </table>
      <p className="hint">A rested auditor. All judgement, none measured. Argue with them: <a href={`${REPO}/issues`}>open an issue</a>.</p>
      <h3>Keys</h3>
      <p>Space runs and pauses. 1, 2 and 3 set the speed. Escape leaves a facility.</p>
    </Dialog>
  )
}
