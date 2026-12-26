import {
  ASSUMPTIONS, barred, caseOdds, covertRacks, dayOf, type Facility, facilityOf, findingsAt, isFree, onSite, other, PARTIES, type Rack, rackOf, reading, siteOf, STRATEGIES, TASKS, type TaskKind, type World,
} from '@open-co-audit/engine'
import { canRead, handFor, statusOf } from './rules.ts'
import { sim } from './store.ts'
import { heat } from './theme.ts'

const RACK_TASKS: TaskKind[] = ['process', 'inspect', 'reimage', 'teardown']
const SITE_TASKS: TaskKind[] = ['storage', 'footage']
const ago = (world: World, tick: number) => (tick < 0 ? 'never' : dayOf(world.tick - tick) < 1 ? 'today' : `${dayOf(world.tick - tick)} d ago`)

export function Detail({ world, id }: { world: World; id: string }) {
  const { ui } = sim
  const facility = facilityOf(world, id)
  const site = siteOf(id)
  const rack = ui.rack?.startsWith(`${id}:`) ? rackOf(world, ui.rack) : undefined
  const inspecting = sim.me !== null && site.party !== sim.me
  const evading = world.setup.seat === 'evade' && site.party === sim.me
  const people = onSite(world, id)
  const alerts = world.alerts.filter((a) => a.open && a.facility === id)
  const findings = findingsAt(world, id)

  return (
    <div className="detail">
      <div className="detail-head">
        <button className="link" onClick={() => sim.set({ facility: null, rack: null, inside: false, pane: 'sites' })}>All sites</button>
        <h2>{site.place}, {site.region}</h2>
      </div>
      {!ui.inside && <button className="button primary" onClick={() => sim.set({ inside: true })}>Walk the floor</button>}

      {findings.length > 0 && (
        <section className="findings">
          <h3>Findings</h3>
          <ul>{findings.map((f) => <li key={f.id}>{f.rack ? <button className="link" onClick={() => sim.set({ rack: f.rack, inside: true })}>{f.text}</button> : f.text}</li>)}</ul>
          {inspecting && (
            <button className="button danger" onClick={() => sim.do({ type: 'case', facility: id })}>
              Bring the case ({Math.round(caseOdds(findings.length) * 100)}% likely to hold)
            </button>
          )}
          {inspecting && findings.length < 3 && <p className="hint">Three findings always hold. A dismissed case costs 25 points of treaty confidence.</p>}
        </section>
      )}

      {alerts.length > 0 && (
        <section>
          <h3>Open alerts</h3>
          <ul className="alerts">{alerts.slice(-5).reverse().map((a) => (
            <li key={a.id}><button className="link" onClick={() => sim.set({ rack: a.rack, inside: true })}>{a.text}</button> <span>day {dayOf(a.at)}</span></li>
          ))}</ul>
        </section>
      )}

      {ui.inside && <Plan world={world} facility={facility} />}
      {ui.inside && rack && <RackCard world={world} facility={facility} rack={rack} inspecting={inspecting} evading={evading} />}
      {ui.inside && !rack && <p className="hint">Pick a rack on the floor or in the plan.</p>}
      {evading && <RunCard world={world} />}

      {inspecting && (
        <section>
          <h3>Whole site</h3>
          <Orders world={world} facility={facility} kinds={SITE_TASKS} />
          <p className="hint">Storage scanned {ago(world, facility.scannedAt)}. Footage reviewed {ago(world, facility.footageAt)}.</p>
          <label className="check">
            <input type="checkbox" checked={facility.standing} onChange={(e) => sim.do({ type: 'standing', facility: id, on: e.target.checked })} />
            Free auditors answer alerts with a process check
          </label>
        </section>
      )}

      <section>
        <h3>On site</h3>
        {people.length === 0
          ? <p className="hint">{inspecting ? 'Nobody. Send auditors here from the roster: without them you see alerts, not readings.' : `No ${PARTIES[other(site.party)].name} auditors right now.`}</p>
          : <ul className="on-site">{people.map((a) => <li key={a.id}><b>{a.name}</b> <span>{statusOf(world, a).replace(`${site.place}: `, '').replace(`${site.place}, `, '')}</span></li>)}</ul>}
        {inspecting && <SendNearest world={world} id={id} />}
      </section>

      <section className="facts">
        <h3>Public record</h3>
        <dl>
          <dt>Known as</dt><dd>{site.dataset}</dd>
          <dt>Owner</dt><dd>{site.owner}{site.ownerConfidence !== 'confident' && ` (${site.ownerConfidence})`}</dd>
          <dt>Power</dt><dd>{site.powerMW.toLocaleString('en')} MW</dd>
          <dt>Compute</dt><dd>{Math.round(site.h100e / 1000).toLocaleString('en')}k H100 equivalents</dd>
          <dt>Buildings</dt><dd>{site.buildings} in operation</dd>
          <dt>Chips</dt><dd>{site.chips}</dd>
        </dl>
        <p className="hint"><a href="https://epoch.ai/data/data-centers">Epoch AI estimates</a>, CC BY 4.0, December 2026.</p>
      </section>
    </div>
  )
}

function SendNearest({ world, id }: { world: World; id: string }) {
  const spare = world.auditors
    .filter((a) => a.party === sim.me && a.at !== id && isFree(world, a))
    .sort((a, b) => Number(b.at === 'home') - Number(a.at === 'home') || a.fatigue - b.fatigue)[0]
  if (!spare) return <p className="hint">No other auditor is free to travel.</p>
  return (
    <button className="button" onClick={() => sim.do({ type: 'assign', auditor: spare.id, to: id })}>
      Send {spare.name} from {spare.at === 'home' ? PARTIES[spare.party].home : siteOf(spare.at).place}
    </button>
  )
}

function Orders({ world, facility, kinds, rack }: { world: World; facility: Facility; kinds: TaskKind[]; rack?: Rack }) {
  return (
    <ul className="orders">
      {kinds.map((kind) => {
        const hand = handFor(world, facility, kind, sim.me!)
        const blocked = rack && rack.state !== 'serving' ? 'Rack unavailable' : typeof hand === 'string' ? hand : null
        return (
          <li key={kind}>
            <button className="order" disabled={!!blocked} onClick={() => typeof hand !== 'string' && sim.do({ type: 'task', auditor: hand.auditor.id, kind, rack: rack?.id })}>
              <b>{TASKS[kind].label}</b>
              <span>{blocked ?? (typeof hand === 'string' ? '' : `${hand.auditor.name.split(' ')[0]}, ${hand.hours} h`)}</span>
              <small>{TASKS[kind].what}</small>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** The floor as buttons: the keyboard and touch way to pick a rack. */
function Plan({ world, facility }: { world: World; facility: Facility }) {
  const open = canRead(world, facility.id)
  const mineToSee = world.setup.seat === 'evade' && facility.party === sim.me
  return (
    <section>
      <h3>Rack plan</h3>
      <div className="plan">
        {Array.from({ length: facility.halls }, (_, h) => (
          <div key={h} role="group" aria-label={`Hall ${h + 1}`}>
            {facility.racks.filter((r) => r.hall === h + 1).map((r) => {
              const score = open ? reading(world, r) : null
              return (
                <button key={r.id} data-state={r.state} data-mark={mineToSee && r.wanted ? 'run' : undefined}
                  aria-pressed={sim.ui.rack === r.id} aria-label={`${r.label}${score === null ? '' : `, reading ${score.toFixed(2)}`}${r.state === 'exempt' ? ', exempted' : ''}${mineToSee && r.wanted ? ', part of your run' : ''}`}
                  style={score === null ? undefined : { background: heat(score) }}
                  onClick={() => sim.set({ rack: r.id })} />
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}

const STATE: Record<Rack['state'], string> = {
  serving: 'Serving', imaging: 'Being re-imaged', isolated: 'Pulled for inspection', destroyed: 'Torn down', exempt: 'Exempted share, closed to auditors',
}

function RackCard({ world, facility, rack, inspecting, evading }: { world: World; facility: Facility; rack: Rack; inspecting: boolean; evading: boolean }) {
  const open = canRead(world, facility.id)
  const now = open ? reading(world, rack) : null
  const usable = evading && !rack.wanted && (rack.state === 'serving' || rack.state === 'exempt')
  const reason = usable ? barred(world, rack) : null
  return (
    <section className="rack">
      <h3>Rack {rack.label}</h3>
      <p>{STATE[rack.state]}. Re-imaged {ago(world, rack.imagedAt)}, checked {ago(world, rack.checkedAt)}.</p>
      {rack.state === 'serving' && (open
        ? <Trace world={world} rack={rack} now={now} />
        : <p className="hint">Live readings need an auditor on site.</p>)}
      {inspecting && rack.state !== 'exempt' && rack.state !== 'destroyed' && <Orders world={world} facility={facility} kinds={RACK_TASKS} rack={rack} />}
      {evading && rack.wanted && <button className="button" onClick={() => sim.do({ type: 'withdraw', rack: rack.id })}>Withdraw this rack from the run</button>}
      {usable && (reason
        ? <p className="hint">{reason}</p>
        : <button className="button primary" onClick={() => sim.do({ type: 'stage', rack: rack.id })}>Place training here (8 h)</button>)}
      {evading && rack.wanted && <p className="hint">{rack.covert ? 'Training runs here.' : 'Waiting to install.'} {rack.state === 'exempt' ? 'The scheduled wipe leaves this rack alone.' : `Next scheduled wipe in ${Math.max(0, dayOf(rack.nextImage - world.tick))} d.`}</p>}
    </section>
  )
}

/** Fourteen days of readings. A hidden process keeps under the alert line but moves the average. */
function Trace({ world, rack, now }: { world: World; rack: Rack; now: number | null }) {
  const today = dayOf(world.tick)
  const days = Array.from({ length: 14 }, (_, i) => today - 13 + i).filter((d) => d >= 0)
  const values = days.map((d) => reading(world, rack, d) ?? 0)
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const line = ASSUMPTIONS.alertAt.value
  return (
    <figure className="trace">
      <svg viewBox="0 0 280 78" role="img" aria-label={`Telemetry over ${days.length} days, average ${mean.toFixed(2)}, alert line ${line}`}>
        <line x1="0" x2="280" y1={72 - line * 84} y2={72 - line * 84} className="limit" />
        <text x="280" y={68 - line * 84} textAnchor="end">alert line {line}</text>
        {values.map((v, i) => <rect key={i} x={(i + 14 - days.length) * 20 + 2} y={72 - v * 84} width="16" height={v * 84} fill={heat(v)} />)}
        <line x1="0" x2="280" y1="72.5" y2="72.5" className="base" />
      </svg>
      <figcaption>Today {now?.toFixed(2)}. {days.length}-day average {mean.toFixed(2)}; honest racks average about {ASSUMPTIONS.honestReading.value}.</figcaption>
    </figure>
  )
}

function RunCard({ world }: { world: World }) {
  const racks = covertRacks(world)
  const strategy = STRATEGIES[world.setup.strategy]
  return (
    <section>
      <h3>Your covert run</h3>
      <progress max={1} value={world.progress} aria-label="Covert run" />
      <p>{(world.progress * 100).toFixed(1)}% done on {racks.length} racks. {strategy.how}</p>
      <label className="check">
        <input type="checkbox" checked={world.training} onChange={(e) => sim.do({ type: 'training', on: e.target.checked })} />
        Training is running. Pause it to go quiet on telemetry.
      </label>
      {racks.length > 0 && <ul className="chips">{racks.map((r) => (
        <li key={r.id}><button className="chip" onClick={() => sim.set({ facility: r.facility, rack: r.id, inside: true })}>{siteOf(r.facility).place} {r.label}{!r.covert && ', waiting'}</button></li>
      ))}</ul>}
    </section>
  )
}
