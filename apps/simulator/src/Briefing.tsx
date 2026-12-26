import { useEffect, useRef, useState } from 'react'
import {
  dayOf, type Deal, dealt, DEFAULT_TERMS, type Exercise, PARTIES, type Party, readExercise, type Seat, seedDealing, setupOf, STRATEGIES, type StrategyId,
  TERM_RANGES, type Terms,
} from '@open-co-audit/engine'
import { forget, kept, saveFile } from './kept.ts'
import { sim, UNREADABLE, useSim } from './store.ts'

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

function DealLine({ deal: { seat, party, terms, strategy } }: { deal: Deal }) {
  return (
    <p>
      {SEATS[seat].name}, seated as {PARTIES[party].name}. {terms.auditors} auditors per party, a re-image every {terms.reimageDays} days, {terms.teardowns} teardowns, {terms.days} days.
      {seat === 'evade' && strategy && ` You hide the run this way: ${STRATEGIES[strategy].name.toLowerCase()}.`}
    </p>
  )
}

/** What waits for the player: a deal from a link, the exercise this browser keeps, or a file. */
function Waiting() {
  const [{ last, wrong: spoilt }, setKept] = useState(kept)
  useEffect(() => {
    // Another tab kept or dropped an exercise.
    const refresh = () => setKept(kept)
    addEventListener('storage', refresh)
    return () => removeEventListener('storage', refresh)
  }, [])
  const { offer } = useSim()
  const picker = useRef<HTMLInputElement>(null)
  const opening = useRef<File>(null)
  const [wrong, setWrong] = useState('')
  const deal = offer === 'unreadable' ? null : offer
  const resume = (exercise: Exercise) => {
    try {
      sim.resume(exercise)
    } catch (error) {
      setWrong((error as Error).message)
    }
  }
  const open = async (file: File) => {
    opening.current = file
    const text = await file.text().catch(() => null)
    // The player may have picked another file or begun an exercise while this one was read.
    if (opening.current !== file || !picker.current) return
    if (text === null) return setWrong('This file cannot be read.')
    try {
      const exercise = readExercise(text)
      if (mayReplace()) sim.resume(exercise)
    } catch (error) {
      setWrong((error as Error).message)
    }
  }
  const day = last && dayOf(last.reached.tick)
  return (
    <>
      {offer === 'unreadable' && <p className="wrong" role="alert">{UNREADABLE}</p>}
      {deal && (
        <section className="waiting">
          <h2>A deal from a link</h2>
          <DealLine deal={deal} />
          <button type="button" className="button primary" onClick={() => mayReplace() && sim.start(setupOf(deal))}>Take this deal</button>
        </section>
      )}
      {last && (
        <section className="waiting">
          <h2>{last.reached.outcome ? `Your last exercise closed on day ${day}` : `Your exercise stands at day ${day}`}</h2>
          <DealLine deal={last.deal} />
          <div className="row">
            <button type="button" className={deal ? 'button' : 'button primary'} onClick={() => resume(kept().last ?? last)}>{last.reached.outcome ? 'Open the debrief' : 'Continue'}</button>
            <button type="button" className="link" onClick={() => saveFile(last)}>Save as a file</button>
            <button type="button" className="link" onClick={() => {
              if (!confirm('Discard this exercise? This browser will no longer have it.')) return
              forget(last)
              setKept(kept)
            }}>Discard</button>
          </div>
        </section>
      )}
      {spoilt && <p className="wrong" role="alert">The exercise kept in this browser cannot be opened. {spoilt}</p>}
      {wrong && <p className="wrong" role="alert">{wrong}</p>}
      <input ref={picker} type="file" accept=".json,application/json" hidden onChange={({ target }) => {
        const file = target.files?.[0]
        target.value = ''
        if (file) void open(file)
      }} />
      <button type="button" className="link" onClick={() => picker.current!.click()}>Open a saved exercise</button>
    </>
  )
}

/** This browser keeps one exercise. Asks before an unfinished one gives way. */
function mayReplace(): boolean {
  const { last } = kept()
  return !last || last.reached.outcome !== null
    || confirm(`This replaces your exercise at day ${dayOf(last.reached.tick)}. Save it as a file first if you want to keep it. Go on?`)
}

export function Briefing() {
  const [seat, setSeat] = useState<Seat>('audit')
  const [party, setParty] = useState<Party>('us')
  const [strategy, setStrategy] = useState<StrategyId | 'unknown'>('unknown')
  const [terms, setTerms] = useState(DEFAULT_TERMS)

  const evading = seat === 'evade'
  const begin = () => {
    if (!mayReplace()) return
    const random = crypto.getRandomValues(new Uint32Array(1))[0]!
    const chosen = strategy === 'unknown' || (evading && strategy === 'honest') ? (evading ? 'mask' : dealt(random)) : strategy
    // The seed deals the strategy, so that a link to this deal need not give it away.
    sim.start({ seed: seedDealing(chosen, random), seat, party, strategy: chosen, terms })
  }

  return (
    <form className="briefing" onSubmit={(e) => { e.preventDefault(); begin() }}>
      <h1>Two parties. One stack. Inspectors in both.</h1>
      <p className="lead">
        An agreement to pace frontier AI needs a way to check what runs in the other side’s data centers.
        {' '}<a href="https://github.com/OpenLabAIVerification/open-co-audit/blob/main/PAPER.md">Open Co-Audit</a>, proposed by Andrew Dickson, answers with a shared open stack and auditors on site. Try to make it work. Then try to break it.
      </p>
      <Waiting />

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
