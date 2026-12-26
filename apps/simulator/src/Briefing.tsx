import { useState } from 'react'
import {
  DEFAULT_TERMS, PARTIES, type Party, type Seat, STRATEGIES, type StrategyId, TERM_RANGES, type Terms,
} from '@open-co-audit/engine'
import { sim } from './store.ts'

const SEATS: Record<Seat, { name: string; line: string }> = {
  audit: { name: 'Inspect', line: 'Send auditors into the other party\u2019s sites. Find a covert training run before it finishes, or clear an honest operator.' },
  evade: { name: 'Evade', line: 'Hide a training run in your own sites while the other party\u2019s auditors walk the floor.' },
  watch: { name: 'Observe', line: 'Let scripted auditors and a scripted operator play it out.' },
}
const IDS = Object.keys(STRATEGIES) as StrategyId[]

export function TermsForm({ terms, set }: { terms: Terms; set: (terms: Terms) => void }) {
  const row = (key: keyof typeof TERM_RANGES, label: string, unit: string) => (
    <label className="slider">
      <span>{label}</span><output>{terms[key]} {unit}</output>
      <input type="range" {...TERM_RANGES[key]} value={terms[key]} onChange={(e) => set({ ...terms, [key]: Number(e.target.value) })} />
    </label>
  )
  return (
    <fieldset className="terms">
      <legend>Treaty terms</legend>
      {row('auditors', 'Auditors per party', '')}
      {row('reimageDays', 'Re-image each rack every', 'days')}
      {row('teardowns', 'Destructive teardowns allowed', '')}
    </fieldset>
  )
}

export function Briefing() {
  const [seat, setSeat] = useState<Seat>('audit')
  const [party, setParty] = useState<Party>('us')
  const [strategy, setStrategy] = useState<StrategyId | 'unknown'>('unknown')
  const [terms, setTerms] = useState(DEFAULT_TERMS)

  const evading = seat === 'evade'
  const begin = () => {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!
    const chosen = strategy === 'unknown' || (evading && strategy === 'honest') ? (evading ? 'mask' : IDS[seed % IDS.length]!) : strategy
    sim.start({ seed, seat, party, strategy: chosen, terms })
  }

  return (
    <form className="briefing" aria-label="New exercise" onSubmit={(e) => { e.preventDefault(); begin() }}>
      <h1>Two parties. One stack. Inspectors in both.</h1>
      <p className="lead">
        An agreement to pace frontier AI needs a way to check what runs in the other side’s data centers.
        {' '}<a href="https://github.com/OpenLabAIVerification/open-co-audit/blob/main/PAPER.md">Open Co-Audit</a>, proposed by Andrew Dickson, answers with a shared open stack and auditors on site. Try to make it work. Then try to break it.
      </p>

      <fieldset className="seats">
        <legend>Your seat</legend>
        {(Object.keys(SEATS) as Seat[]).map((id) => (
          <label key={id}>
            <input type="radio" name="seat" checked={seat === id} onChange={() => setSeat(id)} />
            <b>{SEATS[id].name}</b><span>{SEATS[id].line}</span>
          </label>
        ))}
      </fieldset>

      <div className="pair">
        <fieldset className="segmented">
          <legend>{seat === 'watch' ? 'Auditing party' : 'Your party'}</legend>
          <div>
            {(['us', 'cn'] as const).map((id) => (
              <label key={id} data-party={id}><input type="radio" name="party" checked={party === id} onChange={() => setParty(id)} />{PARTIES[id].name}</label>
            ))}
          </div>
        </fieldset>
        <label className="field">
          <span>{evading ? 'How you hide it' : 'What the operator does'}</span>
          <select value={evading && (strategy === 'unknown' || strategy === 'honest') ? 'mask' : strategy} onChange={(e) => setStrategy(e.target.value as StrategyId)}>
            {!evading && <option value="unknown">Unknown to you</option>}
            {IDS.filter((id) => !evading || id !== 'honest').map((id) => <option key={id} value={id}>{STRATEGIES[id].name}</option>)}
          </select>
        </label>
      </div>
      {evading && <p className="hint">{STRATEGIES[strategy === 'unknown' || strategy === 'honest' ? 'mask' : strategy].how}</p>}

      <TermsForm terms={terms} set={setTerms} />
      <button className="button primary big">Begin the exercise</button>
      <p className="fine">A simulation. The sites are real and their figures are public estimates from <a href="https://epoch.ai/data/data-centers">Epoch AI</a>. Every person, floor plan and event is invented, and nothing here describes the conduct of any company or state. Built by <a href="https://github.com/AbdelStark">Abdel</a> at the <a href="https://github.com/OpenLabAIVerification">Open Lab for AI Verification</a>.</p>
    </form>
  )
}
