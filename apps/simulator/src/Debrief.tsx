import { covertRacks, dayOf, judge, PARTIES, siteOf, STRATEGIES, type World } from '@open-co-audit/engine'
import { Dialog } from './Dialog.tsx'
import { sim } from './store.ts'

function headline(world: World): string {
  const { seat, strategy } = world.setup
  const honest = strategy === 'honest'
  switch (world.outcome) {
    case 'breach-proven': return seat === 'evade' ? 'They proved it' : 'The breach is proven'
    case 'run-completed': return seat === 'evade' ? 'Your run finished unseen' : 'The covert run finished first'
    case 'treaty-collapsed': return 'The treaty is over'
    default: return honest ? 'Nothing was hidden, and you did not cry wolf' : 'Time ran out with the run still hidden'
  }
}

export function Debrief({ world }: { world: World }) {
  const { setup, history, truth } = world
  const strategy = STRATEGIES[setup.strategy]
  const side = setup.seat === 'evade' ? 'evade' : 'audit'
  const top = Math.max(0.1, ...history)
  const width = 640, height = 150
  const lastDay = Math.max(14, dayOf(world.tick) + 1)
  const x = (tick: number) => (tick / (lastDay * 24)) * width
  const y = (p: number) => height - (p / top) * (height - 16)
  const places = [...new Set(covertRacks(world).map((r) => siteOf(r.facility).place))]
  return (
    <Dialog title={headline(world)} close={() => sim.set({ debrief: false })}>
      <p className="lead">
        {PARTIES[world.operator].name} played <b>{strategy.name.toLowerCase()}</b>. {strategy.how} The proposal’s answer: {strategy.counter.charAt(0).toLowerCase() + strategy.counter.slice(1)}
      </p>
      <dl className="meters">
        <div><dt>Result</dt><dd>{{ won: 'Won', lost: 'Lost', open: 'Unresolved' }[judge(world, side)]}</dd></div>
        <div><dt>Closed on</dt><dd>Day {dayOf(world.tick)}</dd></div>
        <div><dt>Covert run</dt><dd>{(world.progress * 100).toFixed(0)}%</dd></div>
        <div><dt>Findings</dt><dd>{world.findings.length}</dd></div>
        <div><dt>Alerts</dt><dd>{world.alerts.length}</dd></div>
      </dl>
      {setup.strategy !== 'honest' && (
        <figure className="progress-chart">
          <svg viewBox={`0 0 ${width} ${height + 20}`} role="img" aria-label={`Covert progress by day, ending at ${(world.progress * 100).toFixed(0)}%`}>
            <polygon points={`0,${height} ${history.map((p, d) => `${x(d * 24)},${y(p)}`).join(' ')} ${x((history.length - 1) * 24)},${height}`} />
            <polyline points={history.map((p, d) => `${x(d * 24)},${y(p)}`).join(' ')} />
            {world.findings.map((f) => <circle key={f.id} cx={x(f.at)} cy={y(history[dayOf(f.at)] ?? world.progress)} r="4.5"><title>{f.text}</title></circle>)}
            <line x1="0" x2={width} y1={height} y2={height} />
            <text x="0" y={height + 15}>Day 0</text><text x={width} y={height + 15} textAnchor="end">Day {lastDay}</text>
          </svg>
          <figcaption>What you could not see: covert progress, peak {(top * 100).toFixed(0)}%. Dots are findings.{places.length > 0 && ` Racks still hidden at ${places.join(' and ')}.`}</figcaption>
        </figure>
      )}
      <h3>What happened</h3>
      <ol className="truth">{truth.map((t, i) => <li key={i}><span>Day {dayOf(t.at)}</span>{t.text}</li>)}</ol>
      <div className="row">
        <button className="button primary" onClick={() => sim.start(setup)}>Replay this deal</button>
        <button className="button" onClick={() => sim.leave()}>New exercise</button>
      </div>
      <p className="hint">Simulated. Seed {setup.seed}.</p>
    </Dialog>
  )
}
