import { useRef, useState } from 'react'
import { dayOf, saveExercise, type World, writeLink } from '@open-co-audit/engine'
import { Dialog } from './Dialog.tsx'
import { saveFile } from './kept.ts'
import { sim } from './store.ts'

export function Share({ world, close }: { world: World; close: () => void }) {
  const field = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)
  const { setup, moves, tick } = world
  const link = `${location.origin}${location.pathname}#${writeLink(setup)}`
  const copy = async () => {
    field.current!.select()
    // Without permission the link stays selected, ready to copy by hand.
    await navigator.clipboard.writeText(link).then(() => setCopied(true), () => {})
  }
  return (
    <Dialog title="Save and share" close={close}>
      <p className="lead">{sim.keeps
        ? 'This browser keeps the exercise as you play. Close the tab, and the start page offers to continue it. It keeps one exercise, and sends it nowhere.'
        : 'This browser does not let the page keep the exercise. Save it as a file before you close the tab.'}</p>
      <h3>The exercise, as a file</h3>
      <p>Holds the deal{moves.length > 0 && ` and your ${moves.length === 1 ? 'one order' : `${moves.length} orders`}`}. Whoever opens it on the start page stands where you stand now, on day {dayOf(tick)}.</p>
      <button className="button primary" onClick={() => saveFile(saveExercise(world))}>Save as a file</button>
      <h3>The deal, as a link</h3>
      <p>Opens the same seat, party, terms and seed, from day 0 and without your orders.{setup.seat === 'evade' && ' It says how the run is hidden.'}</p>
      <div className="copy">
        <input ref={field} readOnly value={link} aria-label="Link to this deal" onFocus={(e) => e.target.select()} />
        <button className="button" onClick={copy}>Copy link</button>
        <span role="status">{copied && 'Copied'}</span>
      </div>
    </Dialog>
  )
}
