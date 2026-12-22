import { useMemo, useState } from 'react'
import { type Entry, verify } from '@open-co-audit/evidence'
import type { World } from '@open-co-audit/engine'
import { describe, weight } from './rules.ts'
import { Seal } from './seal.tsx'
import { sim } from './store.ts'

const SHOWN = 28

/** The evidence log as a row of seals, newest on the right. */
export function Ribbon({ world }: { world: World }) {
  const { log } = world
  const { altered } = sim.ui
  const [open, setOpen] = useState<number | null>(null)
  // The tampering demo edits a copy. The exercise keeps the true log.
  const forged = useMemo(() => {
    if (altered === null) return null
    const copy: Entry[] = structuredClone(log)
    copy[altered]!.body.note = 'altered'
    return copy
  }, [altered, log.length])
  const verdict = useMemo(() => (forged ? verify(forged) : null), [forged])
  const brokenFrom = verdict && !verdict.ok ? verdict.seq : Infinity
  const shown = (forged ?? log).slice(-SHOWN)
  const entry = open === null ? undefined : (forged ?? log)[open]

  const check = () => {
    const result = verify(forged ?? log)
    sim.say(result.ok
      ? { text: `All ${log.length} records check out. Head ${result.head.slice(0, 12)}.`, tone: 'info' }
      : { text: `Record ${result.seq} fails: ${result.reason}. Nothing after it can be trusted.`, tone: 'error' })
  }
  const save = () => {
    const file = { format: 'open-co-audit/evidence', simulated: true, seed: world.setup.seed, terms: { ...world.setup.terms }, log: forged ?? log }
    const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: `co-audit-evidence-day-${Math.floor(world.tick / 24)}.json` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <footer className="ribbon" data-broken={altered !== null || undefined}>
      <div className="ribbon-head">
        <h2>Evidence log</h2>
        <p>{log.length} record{log.length === 1 ? '' : 's'}, each sealed to the one before</p>
        <div className="row">
          <button className="link" onClick={check}>Verify</button>
          <button className="link" onClick={save}>Export</button>
          {altered !== null && <button className="link" onClick={() => sim.set({ altered: null })}>Restore</button>}
        </div>
      </div>
      <ol className="seals">
        {shown.map((e) => (
          <li key={e.seq}>
            <button className={weight(e.body)} aria-pressed={open === e.seq} onClick={() => setOpen(open === e.seq ? null : e.seq)}
              aria-label={`Record ${e.seq}: ${describe(e.body)}`} title={describe(e.body)}>
              <Seal hash={e.hash} size={46} broken={e.seq >= brokenFrom} />
            </button>
          </li>
        ))}
      </ol>
      {entry && (
        <div className="record" role="dialog" aria-label={`Record ${entry.seq}`}>
          <Seal hash={entry.hash} size={132} broken={entry.seq >= brokenFrom} />
          <div>
            <h3>{describe(entry.body)}</h3>
            <p>Record {entry.seq}, day {Math.floor(entry.at / 24)}, {String(entry.at % 24).padStart(2, '0')}:00. The seal is drawn from its SHA-256.</p>
            <code>{entry.hash}</code>
            <div className="row">
              {altered === null && <button className="button" onClick={() => sim.set({ altered: entry.seq })}>Alter this record</button>}
              <button className="link" onClick={() => setOpen(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </footer>
  )
}
