import { act, type Auditor, findingsAt, onSite, PARTIES, type Party, SITES, type World } from '@open-co-audit/engine'
import { statusOf } from './rules.ts'
import { sim } from './store.ts'

const initials = (name: string) => name.split(' ').map((w) => w[0]).join('').slice(0, 2)

function Row({ world, auditor, mine }: { world: World; auditor: Auditor; mine: boolean }) {
  const still = !auditor.task && auditor.arrives <= world.tick && !auditor.removed
  return (
    <li className={auditor.removed ? 'person gone' : 'person'}>
      <i className="badge" data-party={auditor.party}>{initials(auditor.name)}</i>
      <div>
        <b>{auditor.name}</b>
        <span className="what">{auditor.specialty}{mine && auditor.fatigue > 0.5 && ', tired'}{world.setup.seat === 'evade' && auditor.turned && ', works for you'}</span>
        <span className="status">{statusOf(world, auditor)}</span>
      </div>
      {mine && still && (
        <select aria-label={`Send ${auditor.name} to`} value="" onChange={(e) => sim.do({ type: 'assign', auditor: auditor.id, to: e.target.value })}>
          <option value="" disabled>Send to</option>
          {SITES.filter((s) => s.party !== auditor.party && s.id !== auditor.at).map((s) => <option key={s.id} value={s.id}>{s.place} ({onSite(world, s.id).length})</option>)}
          {auditor.at !== 'home' && <option value="home">{PARTIES[auditor.party].home} (rest)</option>}
        </select>
      )}
    </li>
  )
}

export function Roster({ world }: { world: World }) {
  // In the evading seat the auditors that matter are the ones on your floor.
  const lead = world.setup.seat === 'audit' ? world.setup.party : world.inspector
  const mine = sim.me === lead
  const people = world.auditors.filter((a) => a.party === lead)
  const visitors = world.auditors.filter((a) => a.party !== lead)
  const home = people.filter((a) => a.at === 'home' && a.arrives <= world.tick && a.fatigue < 0.1)
  const spread = () => {
    const sites = SITES.filter((s) => s.party !== lead)
    const load = new Map(sites.map((s) => [s.id, people.filter((a) => a.at === s.id).length]))
    for (const auditor of home) {
      const [to] = [...load].sort((a, b) => a[1] - b[1])[0]!
      if (act(world, lead, { type: 'assign', auditor: auditor.id, to }).ok) load.set(to, load.get(to)! + 1)
    }
    sim.say({ text: `${home.length} auditors are on their way.`, tone: 'info' })
  }
  return (
    <aside className="roster" aria-label="Auditors">
      <h2>{PARTIES[lead].name} auditors</h2>
      {mine && home.length > 0 && <button className="button primary" onClick={spread}>Deploy {home.length} across all sites</button>}
      <ul>{people.map((a) => <Row key={a.id} world={world} auditor={a} mine={mine} />)}</ul>
      {visitors.length > 0 && (
        <details>
          <summary>{PARTIES[visitors[0]!.party].name} auditors, {visitors.filter((a) => a.at !== 'home').length} abroad</summary>
          <ul>{visitors.map((a) => <Row key={a.id} world={world} auditor={a} mine={false} />)}</ul>
        </details>
      )}
    </aside>
  )
}

export function Sites({ world }: { world: World }) {
  const list = (party: Party) => (
    <section key={party}>
      <h2>{PARTIES[party].name}</h2>
      <ul className="sites">
        {SITES.filter((s) => s.party === party).map((site) => {
          const alerts = world.alerts.filter((a) => a.open && a.facility === site.id).length
          const findings = findingsAt(world, site.id).length
          return (
            <li key={site.id}>
              <button onClick={() => sim.set({ facility: site.id, rack: null, pane: 'detail' })}>
                <b>{site.place}</b><span>{site.region}</span>
                <span className="count">{onSite(world, site.id).length} on site</span>
                {findings > 0 ? <em className="tag finding">{findings} finding{findings > 1 && 's'}</em> : alerts > 0 && <em className="tag alert">{alerts} alert{alerts > 1 && 's'}</em>}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
  const first = world.setup.seat === 'evade' ? world.setup.party : world.operator
  return <>{[first, first === 'us' ? 'cn' as const : 'us' as const].map(list)}</>
}
