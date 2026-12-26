import { lazy, Suspense, useEffect, useState } from 'react'
import { covertRacks, dayOf, PARTIES, siteOf, type World } from '@open-co-audit/engine'
import { Briefing } from './Briefing.tsx'
import { Debrief } from './Debrief.tsx'
import { Detail } from './Detail.tsx'
import { Globe } from './Globe.tsx'
import { Lab, Method } from './Dialogs.tsx'
import { Pause, Play } from './icons.tsx'
import { Ribbon } from './Ribbon.tsx'
import { Roster, Sites } from './Roster.tsx'
import { Mark } from './seal.tsx'
import { Share } from './Share.tsx'
import { SPEEDS, sim, useSim } from './store.ts'

const Hall = lazy(() => import('./Hall.tsx'))

export function App() {
  const { world, ui } = useSim()
  const [dialog, setDialog] = useState<'lab' | 'method' | 'share' | null>(null)

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!sim.world || event.metaKey || event.ctrlKey || event.altKey) return
      if ((event.target as HTMLElement).closest('input, select, button, a, dialog')) return
      if (event.key === ' ') {
        event.preventDefault()
        sim.toggle()
      } else if (['1', '2', '3'].includes(event.key)) sim.setSpeed(SPEEDS[Number(event.key) - 1]!)
      else if (event.key === 'Escape' && sim.ui.inside) sim.set({ inside: false, rack: null })
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  useEffect(() => {
    // The last event a page can count on, on a phone too.
    const hidden = () => { if (document.visibilityState === 'hidden') sim.keep() }
    sim.readAddress()
    addEventListener('hashchange', sim.readAddress)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      removeEventListener('hashchange', sim.readAddress)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])

  const inside = world && ui.inside && ui.facility
  return (
    <div className="shell" data-pane={ui.pane} data-stage={world ? 'play' : 'briefing'}>
      <header className="bar">
        <button className="brand" onClick={() => world && sim.leave()} aria-label="Open Co-Audit, back to the start">
          <Mark size={24} /><span>Open Co-Audit</span>
        </button>
        {world && <Clock world={world} />}
        {world && <Meters world={world} />}
        <nav>
          {world && <button className="link" onClick={() => setDialog('share')}>Save</button>}
          <button className="link" onClick={() => setDialog('lab')}>Strategy lab</button>
          <button className="link" onClick={() => setDialog('method')}>Method</button>
          <a className="link" href="https://github.com/OpenLabAIVerification/open-co-audit">Source</a>
        </nav>
      </header>

      {world ? <Roster world={world} /> : <Briefing />}

      <main className="stage">
        {inside
          ? <Suspense fallback={<p className="loading">Opening {siteOf(ui.facility!).place}</p>}><Hall key={ui.facility} facility={ui.facility!} /></Suspense>
          : <Globe />}
        {inside && (
          <div className="stage-head">
            <button className="button" onClick={() => sim.set({ inside: false, rack: null })}>Back to the map</button>
            <h1>{siteOf(ui.facility!).place}</h1>
            <p>Synthetic floor plan</p>
          </div>
        )}
        {inside && <Legend />}
        {world && <News />}
      </main>

      {world && (
        <aside className="side">
          {ui.facility ? <Detail world={world} id={ui.facility} /> : <Sites world={world} />}
        </aside>
      )}
      {world && (
        <div className="tabs" role="group" aria-label="Panel">
          {(['auditors', 'sites', 'detail'] as const).map((pane) => (
            <button key={pane} aria-pressed={ui.pane === pane} disabled={pane === 'detail' && !ui.facility}
              onClick={() => sim.set(pane === 'sites' ? { pane, facility: null, rack: null, inside: false } : { pane })}>
              {{ auditors: 'Auditors', sites: 'Sites', detail: ui.facility ? siteOf(ui.facility).place : 'Site' }[pane]}
            </button>
          ))}
        </div>
      )}
      {world && <Ribbon world={world} />}

      {dialog === 'lab' && <Lab close={() => setDialog(null)} />}
      {dialog === 'method' && <Method close={() => setDialog(null)} />}
      {world?.outcome && ui.debrief && <Debrief world={world} share={() => setDialog('share')} />}
      {dialog === 'share' && world && <Share world={world} close={() => setDialog(null)} />}
    </div>
  )
}

function Clock({ world }: { world: World }) {
  const { speed } = sim
  const { days } = world.setup.terms
  return (
    <div className="clock">
      <button className="round" onClick={sim.toggle} disabled={!!world.outcome} aria-label={speed ? 'Pause' : 'Run'}>{speed ? <Pause /> : <Play />}</button>
      <div className="speeds" role="group" aria-label="Speed">
        {SPEEDS.map((s) => <button key={s} aria-pressed={speed === s} disabled={!!world.outcome} onClick={() => sim.setSpeed(s)}>{s}×</button>)}
      </div>
      <div className="day">
        <span><b>Day {dayOf(world.tick)}</b> of {days}, {String(world.tick % 24).padStart(2, '0')}:00</span>
        <progress max={days * 24} value={world.tick} aria-label="Exercise time" />
      </div>
      {world.outcome && <button className="button primary" onClick={() => sim.set({ debrief: true })}>Debrief</button>}
    </div>
  )
}

function Meters({ world }: { world: World }) {
  const own = world.facilities.filter((f) => f.party === world.operator).flatMap((f) => f.racks)
  const serving = own.filter((r) => r.state === 'serving' || r.state === 'exempt').length / own.length
  const evading = world.setup.seat === 'evade'
  return (
    <dl className="meters">
      {evading && <div><dt>Covert run</dt><dd>{(world.progress * 100).toFixed(1)}%<small>{covertRacks(world).length} racks</small></dd></div>}
      <div className={world.confidence < 35 ? 'low' : undefined} title="Falls with dismissed cases, teardowns and inspections. At zero the treaty ends.">
        <dt>Treaty confidence</dt><dd>{Math.round(world.confidence)}<small>of 100</small></dd>
      </div>
      <div title={`Racks in service across ${PARTIES[world.operator].name}`}><dt>In service</dt><dd>{(serving * 100).toFixed(1)}%</dd></div>
      {!evading && <div><dt>Teardowns left</dt><dd>{world.teardownsLeft}</dd></div>}
    </dl>
  )
}

function News() {
  const { notice } = sim
  return (
    <div className="news" aria-live="polite">
      {notice && (
        <div className={`notice ${notice.tone}`}>
          <p>{notice.text}</p>
          {notice.facility && <button className="link" onClick={() => {
            sim.set({ facility: notice.facility!, rack: notice.rack ?? null, inside: true, pane: 'detail' })
            sim.say(null)
          }}>Go there</button>}
          <button className="link" onClick={() => sim.say(null)}>Dismiss</button>
        </div>
      )}
    </div>
  )
}

function Legend() {
  return (
    <ul className="legend">
      <li><i className="ramp" />Telemetry, quiet to training-like</li>
      <li><i style={{ background: '#9fc3ea' }} />Re-imaging</li>
      <li><i style={{ background: '#9a86d6' }} />Pulled for inspection</li>
      <li><i style={{ background: '#33493f' }} />Exempted or torn down</li>
      <li><i style={{ background: '#e3e9e3' }} />No live reading</li>
    </ul>
  )
}
