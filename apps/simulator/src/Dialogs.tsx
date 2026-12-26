import { useEffect, useRef, useState } from 'react'
import {
  ASSUMPTIONS, type BatchResult, breakingShare, DATASET, DEFAULT_TERMS, median, PARTIES, type Party, type ShareResult, SHARES, STRATEGIES, type StrategyId, SWEEP_RUNS, TASKS,
} from '@open-co-audit/engine'
import { TermsForm } from './Briefing.tsx'
import { Dialog } from './Dialog.tsx'

const IDS = Object.keys(STRATEGIES) as StrategyId[]
const HIDING = IDS.filter((id) => id !== 'honest')
const RUNS = 60
const SEATS: Party[] = ['us', 'cn']
const TOTAL = RUNS * IDS.length + SWEEP_RUNS * SHARES.length * SEATS.length
const REPO = 'https://github.com/OpenLabAIVerification/open-co-audit'

/** Batches of scripted exercises: what each strategy does under chosen terms. */
export function Lab({ close }: { close: () => void }) {
  const [terms, setTerms] = useState(DEFAULT_TERMS)
  const [results, setResults] = useState<BatchResult[]>([])
  const [sweep, setSweep] = useState<ShareResult[]>([])
  const [busy, setBusy] = useState(false)
  const worker = useRef<Worker | null>(null)
  useEffect(() => () => worker.current?.terminate(), [])

  // Ends a batch still running, so no result ever stands next to terms it was not run with.
  const clear = () => {
    worker.current?.terminate()
    setBusy(false)
    setResults([])
    setSweep([])
  }
  const run = () => {
    clear()
    const next = new Worker(new URL('./lab.worker.ts', import.meta.url), { type: 'module' })
    worker.current = next
    setBusy(true)
    let seen = 0
    next.onmessage = ({ data }: MessageEvent<BatchResult | ShareResult>) => {
      if ('share' in data) setSweep((all) => [...all, data])
      else setResults((all) => [...all, data])
      if (++seen === IDS.length + SHARES.length * SEATS.length) setBusy(false)
    }
    next.onerror = () => setBusy(false)
    next.postMessage({ strategies: IDS, terms, runs: RUNS })
  }

  const honest = results.find((r) => r.strategy === 'honest')
  return (
    <Dialog title="Strategy lab" close={close}>
      <p className="lead">Set the treaty terms, then run {RUNS} exercises per strategy with scripted players on both sides, auditors from {PARTIES.us.name} and the operator seated as {PARTIES.cn.name}. The result tells you how this model behaves. It does not measure any real facility.</p>
      <TermsForm terms={terms} set={(t) => { setTerms(t); clear() }} />
      <button className="button primary" onClick={run} disabled={busy}>{busy ? 'Running' : `Run ${TOTAL} exercises`}</button>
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
      <Shares sweep={sweep} />
    </Dialog>
  )
}

/** The paper argues that a small exempted share does little harm. This looks for the share where that stops being true here. */
function Shares({ sweep }: { sweep: ShareResult[] }) {
  return (
    <>
      <h3>How small must the exempted share be?</h3>
      <p>The paper argues that a small share closed to auditors, 1% for example, would not substantially weaken the design in most cases. Here the operator, in either seat, trains only inside that share, at every size from {SHARES[0]}% to {SHARES.at(-1)}%. We say the argument stops holding, in this model, where the run finishes within the {DEFAULT_TERMS.days} days of the exercise. Simulated.</p>
      <ul className="bars">
        {SEATS.map((party) => {
          const results = sweep.filter((r) => r.operator === party)
          const least = breakingShare(results, party)
          const day = median(results.find((r) => r.share === least)?.batch.daysToFinish ?? [])
          return (
            <li key={party}>
              <div><b>Operator seated as {PARTIES[party].name}</b><span>Exempted share, in percent</span></div>
              <div className="track shares" role="img" aria-label={results.map((r) => `${r.share}%: ${outcomeOf(r)}`).join('. ') || 'Not run yet'}>
                {results.map((r) => <i key={r.share} className={finishes(r) ? 'lost' : 'open'} title={`${r.share}%: ${outcomeOf(r)}`}>{r.share}</i>)}
              </div>
              <span className="note">{results.length < SHARES.length ? 'Not run yet' : least === null ? 'No run finishes, at any share' : `Runs finish from ${least}% up, by day ${day} at ${least}%`}</span>
            </li>
          )
        })}
      </ul>
      <p className="hint">Auditors cannot look into these racks, so the other terms do not move the line. The size of a covert run does: {ASSUMPTIONS.racksForRun.value} racks for {ASSUMPTIONS.daysForRun.value} days, both judgement. The parties differ because their invented floor plans hold different numbers of racks. Past the line, size alone no longer prevents a run. The paper gives two other reasons, which this model leaves out: the operator would give up private work it needs, and could not use the trained model on audited compute.</p>
    </>
  )
}

const finishes = ({ batch }: ShareResult) => batch.outcomes['run-completed'] > batch.runs / 2
const outcomeOf = (r: ShareResult) => finishes(r) ? `finished by day ${median(r.batch.daysToFinish)}` : `${Math.round(r.batch.meanProgress * 100)}% done when the exercise closed`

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
