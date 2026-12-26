import { siteOf } from './facilities.ts'
import { nextRandom } from './rng.ts'
import type { Auditor, Facility, Party, Rack } from './types.ts'
import { act, covertRacks, dayOf, facilityOf, findingsAt, isFree, onSite, reading, type World } from './world.ts'

const DAY = 24
const checkable = (rack: Rack) => rack.state === 'serving'

/** What on-site auditors do unasked: answer open alerts with a process check. */
export function standingOrders(world: World, party: Party): void {
  for (const auditor of world.auditors) {
    if (auditor.party !== party || auditor.at === 'home' || !isFree(world, auditor)) continue
    if (facilityOf(world, auditor.at).standing) answerAlert(world, auditor, 'process')
  }
}

function answerAlert(world: World, auditor: Auditor, kind: 'process' | 'inspect'): boolean {
  for (const alert of world.alerts) {
    if (!alert.open || alert.facility !== auditor.at || !alert.rack) continue
    if (act(world, auditor.party, { type: 'task', auditor: auditor.id, kind, rack: alert.rack }).ok) return true
  }
  return false
}

/** The scripted inspectorate. It sees only what a player in the same seat sees. */
export function auditorPolicy(world: World, party: Party): void {
  const mine = world.auditors.filter((a) => a.party === party && !a.removed)
  const sites = world.facilities.filter((f) => f.party !== party)

  for (const site of sites) {
    const findings = findingsAt(world, site.id)
    const stale = findings.length === 2 && world.tick - findings[1]!.at > 10 * DAY && world.confidence > 45
    if (findings.length >= 3 || stale) {
      act(world, party, { type: 'case', facility: site.id })
      if (world.outcome) return
    }
  }

  for (const auditor of mine) {
    if (!isFree(world, auditor)) continue
    if (auditor.at === 'home') {
      if (auditor.fatigue > 0.1) continue
      const posted = (f: Facility) => mine.filter((a) => a.at === f.id).length
      // Larger sites get more people, and a site with a finding gets reinforced.
      const target = sites.reduce((best, f) => {
        const need = (g: Facility) => (posted(g) - (findingsAt(world, g.id).length ? 2 : 0)) / g.halls
        return need(f) < need(best) ? f : best
      })
      act(world, party, { type: 'assign', auditor: auditor.id, to: target.id })
      continue
    }
    if (auditor.fatigue > 0.75) {
      act(world, party, { type: 'assign', auditor: auditor.id, to: 'home' })
      continue
    }
    work(world, auditor)
  }
}

function work(world: World, auditor: Auditor): void {
  const site = facilityOf(world, auditor.at)
  const task = (kind: 'process' | 'inspect' | 'teardown' | 'storage' | 'footage', rack?: Rack) =>
    act(world, auditor.party, { type: 'task', auditor: auditor.id, kind, rack: rack?.id })
  // One alert in three goes straight to an offline inspection, in case the process list lies.
  if (answerAlert(world, auditor, nextRandom(world) < 0.35 ? 'inspect' : 'process')) return
  const hot = findingsAt(world, site.id).length > 0
  // Without a lead, a site gets about one planned task per auditor every four days.
  if (!hot && nextRandom(world) > 1 / 96) return
  const racks = site.racks.filter(checkable)
  if (racks.length === 0) return
  const roll = nextRandom(world)
  if (hot) {
    const day = dayOf(world.tick)
    const score = (rack: Rack) => (reading(world, rack, day) ?? 0) + (reading(world, rack, day - 1) ?? 0)
    const suspects = racks.filter((r) => world.tick - r.checkedAt > 5 * DAY || r.checkedAt < 0)
    const top = suspects.sort((a, b) => score(b) - score(a))[0]
    if (top) task(roll < 0.25 && auditor.party === world.inspector ? 'teardown' : 'inspect', top)
    return
  }
  const pick = racks[Math.floor(nextRandom(world) * racks.length)]!
  if (roll < 0.15 && world.tick - site.scannedAt > 10 * DAY) task('storage')
  else if (roll < 0.3 && world.tick - site.footageAt > 10 * DAY) task('footage')
  else if (roll < 0.34 && auditor.party === world.inspector) task('teardown', pick)
  else task('inspect', pick)
}

/** The scripted operator. It sees where auditors stand, not what they plan. */
export function operatorPolicy(world: World): void {
  const { strategy } = world.setup
  if (strategy === 'honest' || world.tick < 3 * DAY || world.tick % 8 !== 0) return
  const me = world.operator
  const sites = world.facilities.filter((f) => f.party === me)
  const wanted = covertRacks(world)

  for (const site of sites) {
    const first = findingsAt(world, site.id)[0]
    if (!first || world.tick - first.at < DAY) continue
    const rack = wanted.find((r) => r.facility === site.id)
    if (rack) {
      act(world, me, { type: 'withdraw', rack: rack.id })
      return
    }
  }

  if (strategy === 'share') {
    // No draw from the generator: the auditors must see exactly what an honest operator would show them.
    const rack = sites.flatMap((f) => f.racks).find((r) => r.state === 'exempt' && !r.wanted)
    if (rack) stage(world, rack)
    return
  }

  if (strategy === 'insider') {
    const contact = world.auditors.find((a) => a.turned && !a.removed)
    const post = contact && contact.at !== 'home' && contact.arrives <= world.tick ? contact.at : null
    const stray = wanted.find((r) => r.facility !== post)
    if (stray) act(world, me, { type: 'withdraw', rack: stray.id })
    else if (post && wanted.length < 12) stageAt(world, facilityOf(world, post))
    return
  }

  if (wanted.length >= 12) return
  const used = [...new Set(wanted.map((r) => r.facility))]
  const quiet = sites.filter((f) => findingsAt(world, f.id).length === 0)
  const open = used.length >= 2 ? quiet.filter((f) => used.includes(f.id)) : quiet
  if (open.length === 0) return
  const ranked = [...open].sort((a, b) => onSite(world, a.id).length - onSite(world, b.id).length || siteOf(a.id).powerMW - siteOf(b.id).powerMW)
  stageAt(world, ranked[Math.floor(nextRandom(world) * Math.min(3, ranked.length))]!)
}

function stageAt(world: World, site: Facility): void {
  const free = site.racks.filter((r) => checkable(r) && !r.wanted)
  const rack = free[Math.floor(nextRandom(world) * free.length)]
  if (rack) stage(world, rack)
}

function stage(world: World, rack: Rack): void {
  if (!covertRacks(world).some((r) => r.facility === rack.facility)) {
    world.truth.push({ at: world.tick, text: `The operator started placing covert racks at ${siteOf(rack.facility).place}.` })
  }
  act(world, world.operator, { type: 'stage', rack: rack.id })
}
