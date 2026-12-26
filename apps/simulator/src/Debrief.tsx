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

export function Debrief({ world, share }: { world: World; share: () => void }) {
  const { setup, history, truth } = world
  const strategy = STRATEGIES[setup.strategy]
  const side = setup.seat === 'evade' ? 'evade' : 'audit'
  // Daily values, then the hour the exercise closed.
  const curve = [...history.map((p, day) => [day * 24, p] as const), [world.tick, world.progress] as const]
  const progressAt = (tick: number) => {
    const i = Math.max(1, curve.findIndex(([t]) => t >= tick))
    const [t0, p0] = curve[i - 1]!, [t1, p1] = curve[i]!
    return t1 === t0 ? p1 : p0 + ((p1 - p0) * (tick - t0)) / (t1 - t0)
  }
  const line = () => curve.map(([t, p]) => `${x(t)},${y(p)}`).join(' ')
  const top = Math.max(0.1, ...curve.map(([, p]) => p))
  const width = 640, height = 150
  const lastDay = Math.max(14, dayOf(world.tick) + 1)
  const x = (tick: number) => (tick / (lastDay * 24)) * width
  const y = (p: number) => height - (p / top) * (height - 16)
  const places = [...new Set(covertRacks(world).map((r) => siteOf(r.facility).place))]
  return (
    <Dialog title={headline(world)} close={() => sim.set({ debrief: false })}>
      <p className="lead">
        The operator, seated as {PARTIES[world.operator].name}, was dealt <b>{strategy.name.toLowerCase()}</b>. {strategy.how} The proposal’s answer: {strategy.counter.charAt(0).toLowerCase() + strategy.counter.slice(1)}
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
            <polygon points={`0,${height} ${line()} ${x(world.tick)},${height}`} />
            <polyline points={line()} />
            {world.findings.map((f) => <circle key={f.id} cx={x(f.at)} cy={y(progressAt(f.at))} r="4.5"><title>{f.text}</title></circle>)}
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
        <button className="link" onClick={share}>Save or share</button>
      </div>
      <p className="hint">Simulated. Seed {setup.seed}.</p>
    </Dialog>
  )
}
