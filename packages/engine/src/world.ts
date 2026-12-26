import { append, type Body, type Entry } from '@open-co-audit/evidence'
import { NAMES, PARTIES, SITES, siteOf } from './facilities.ts'
import { ASSUMPTIONS as A, STRATEGIES, TASKS } from './params.ts'
import { auditorPolicy, operatorPolicy, standingOrders } from './policies.ts'
import { nextRandom, normalAt, uniformAt } from './rng.ts'
import type {
  Action, Alert, Auditor, Facility, Finding, Outcome, Party, Rack, Result, Seat, Specialty, StrategyId, Task, Terms,
} from './types.ts'

export const COLS = 8
export const ROWS = 4
export const MAX_COVERT = 16
const SPECIALTIES: Specialty[] = ['operations', 'forensics', 'storage', 'firmware']

export interface Setup {
  seed: number
  seat: Seat
  /** The party the player sits with. In `watch` it is the auditing party. */
  party: Party
  strategy: StrategyId
  terms: Terms
  /** Also simulate the reverse audit at the inspecting party's own sites. Off in batches. */
  mirror?: boolean
  /** Write the evidence log. Off in batches. */
  record?: boolean
}

export interface World {
  setup: Setup
  /** Simulated hours since the treaty entered into force. */
  tick: number
  rng: number
  /** The party whose sites may hide a covert run. The other party audits it. */
  operator: Party
  inspector: Party
  facilities: Facility[]
  auditors: Auditor[]
  alerts: Alert[]
  findings: Finding[]
  log: Entry[]
  confidence: number
  teardownsLeft: number
  training: boolean
  progress: number
  /** Progress at the end of each day, for the debrief. */
  history: number[]
  /** What really happened, for the debrief. */
  truth: { at: number; text: string }[]
  outcome: Outcome | null
  nextId: number
}

export const other = (party: Party): Party => (party === 'us' ? 'cn' : 'us')
export const dayOf = (tick: number): number => Math.floor(tick / 24)
export const hallCount = (powerMW: number): number => (powerMW < 150 ? 2 : powerMW < 600 ? 3 : 4)

export function createWorld(setup: Setup): World {
  const operator = setup.seat === 'evade' ? setup.party : other(setup.party)
  const inspector = other(operator)
  const world: World = {
    setup, tick: 0, rng: setup.seed | 0, operator, inspector,
    facilities: [], auditors: [], alerts: [], findings: [], log: [],
    confidence: 80, teardownsLeft: setup.terms.teardowns, training: true, progress: 0,
    history: [0], truth: [], outcome: null, nextId: 1,
  }
  const mirror = setup.mirror ?? true
  for (const site of SITES) {
    if (site.party !== operator && !mirror) continue
    const halls = hallCount(site.powerMW)
    const count = halls * ROWS * COLS
    const audited = count - Math.round((count * setup.terms.exemptShare) / 100)
    const racks: Rack[] = []
    for (let hall = 1; hall <= halls; hall++) for (let row = 0; row < ROWS; row++) for (let col = 1; col <= COLS; col++) {
      const label = `H${hall}-${'ABCD'[row]}-${String(col).padStart(2, '0')}`
      racks.push({
        id: `${site.id}:${label}`, facility: site.id, label, hall, row, col,
        // The privacy carve-out takes the last racks of the last hall. No auditor may open them.
        state: racks.length < audited ? 'serving' : 'exempt',
        imagedAt: 0, nextImage: Math.ceil(nextRandom(world) * setup.terms.reimageDays * 24) + 24,
        busyUntil: 0, checkedAt: -1, alertedAt: -999, covert: false, wanted: false, stageAt: -1,
      })
    }
    world.facilities.push({ id: site.id, party: site.party, halls, racks, standing: true, scannedAt: -1, footageAt: -1, stash: false })
  }
  for (const party of mirror ? [inspector, operator] : [inspector]) {
    for (let i = 0; i < setup.terms.auditors; i++) {
      world.auditors.push({
        id: `${party}-${i + 1}`, party, name: NAMES[party][i % NAMES[party].length]!, specialty: SPECIALTIES[i % 4]!,
        at: 'home', from: 'home', departed: 0, arrives: 0, task: null, restUntil: 0, fatigue: 0, removed: false, turned: false,
      })
    }
  }
  if (setup.strategy === 'insider') {
    const pool = world.auditors.filter((a) => a.party === inspector)
    const turned = pool[Math.floor(nextRandom(world) * pool.length)]!
    turned.turned = true
    world.truth.push({ at: 0, text: `${turned.name} was working for the operator from day 0.` })
  }
  record(world, { kind: 'treaty', event: 'entered into force', reimageDays: setup.terms.reimageDays, auditors: setup.terms.auditors, teardowns: setup.terms.teardowns, exemptShare: setup.terms.exemptShare, simulated: true })
  return world
}

export function record(world: World, body: Body): void {
  if (world.setup.record ?? true) append(world.log, world.tick, body)
}

export const facilityOf = (world: World, id: string): Facility => {
  const facility = world.facilities.find((f) => f.id === id)
  if (!facility) throw new Error(`Unknown facility ${id}`)
  return facility
}
export const rackOf = (world: World, id: string): Rack | undefined =>
  world.facilities.find((f) => id.startsWith(`${f.id}:`))?.racks.find((r) => r.id === id)

export const isTravelling = (world: World, a: Auditor): boolean => a.arrives > world.tick
export const onSite = (world: World, facility: string): Auditor[] =>
  world.auditors.filter((a) => a.at === facility && !a.removed && !isTravelling(world, a))
export const isFree = (world: World, a: Auditor): boolean =>
  !a.removed && !a.task && !isTravelling(world, a) && a.restUntil <= world.tick
export const findingsAt = (world: World, facility: string): Finding[] =>
  world.findings.filter((f) => f.facility === facility && !f.contested)

/** Telemetry score of a rack on a day, 0 to 1. Null while the rack reports nothing. */
export function reading(world: World, rack: Rack, day = dayOf(world.tick)): number | null {
  if (rack.state !== 'serving') return null
  const { seed } = world.setup
  let score = A.honestReading.value + A.readingNoise.value * normalAt(seed, rack.id, day)
  if (uniformAt(seed, rack.id, day, 3) < A.burstRate.value) score += 0.38
  if (rack.covert && world.training) score += STRATEGIES[world.setup.strategy].signal
  return Math.min(1, Math.max(0, score))
}

export function kilometres(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
export const placeOf = (party: Party, at: string): { lon: number; lat: number } => (at === 'home' ? PARTIES[party] : siteOf(at))
export const travelHours = (party: Party, from: string, to: string): number =>
  Math.round(8 + kilometres(placeOf(party, from), placeOf(party, to)) / 750)

export function taskHours(auditor: Auditor, kind: Task['kind']): number {
  const task = TASKS[kind]
  return Math.max(1, Math.round(task.hours * (task.specialty === auditor.specialty ? 0.7 : 1)))
}

const no = (reason: string): Result => ({ ok: false, reason })
const yes: Result = { ok: true }

/** The only way in for people and policies alike. An invalid action changes nothing. */
export function act(world: World, by: Party, action: Action): Result {
  if (world.outcome) return no('The exercise is over.')
  switch (action.type) {
    case 'assign': {
      const auditor = world.auditors.find((a) => a.id === action.auditor)
      if (!auditor || auditor.party !== by) return no('That auditor is not yours.')
      if (auditor.removed) return no(`${auditor.name} has been removed from the inspectorate.`)
      if (isTravelling(world, auditor)) return no(`${auditor.name} is already travelling.`)
      if (auditor.task) return no(`${auditor.name} is in the middle of a task.`)
      if (auditor.at === action.to) return no(`${auditor.name} is already there.`)
      if (action.to !== 'home') {
        const target = world.facilities.find((f) => f.id === action.to)
        if (!target) return no('Unknown facility.')
        if (target.party === by) return no('Your auditors work at the other party\u2019s facilities.')
      }
      auditor.from = auditor.at
      auditor.at = action.to
      auditor.departed = world.tick
      auditor.arrives = world.tick + travelHours(by, auditor.from, auditor.at)
      return yes
    }
    case 'task': {
      const auditor = world.auditors.find((a) => a.id === action.auditor)
      if (!auditor || auditor.party !== by) return no('That auditor is not yours.')
      if (auditor.removed || auditor.at === 'home' || isTravelling(world, auditor)) return no(`${auditor.name} is not on site.`)
      if (auditor.task) return no(`${auditor.name} is in the middle of a task.`)
      if (auditor.restUntil > world.tick) return no(`${auditor.name} is off shift for ${auditor.restUntil - world.tick} h.`)
      const spec = TASKS[action.kind]
      let rack: Rack | undefined
      if (spec.needsRack) {
        rack = action.rack ? rackOf(world, action.rack) : undefined
        if (!rack || rack.facility !== auditor.at) return no('Pick a rack at this facility.')
        if (rack.state === 'exempt') return no('This rack is in the exempted share. The treaty keeps auditors out.')
        if (rack.state === 'destroyed') return no('This rack has been torn down.')
        if (rack.state !== 'serving') return no('This rack is offline right now.')
        if (world.auditors.some((a) => a.task?.rack === rack!.id)) return no('Another auditor is working on this rack.')
      }
      if (action.kind === 'teardown') {
        if (by === world.inspector && world.teardownsLeft < 1) return no('The teardown quota is spent.')
        if (by === world.inspector) world.teardownsLeft--
      }
      const end = world.tick + taskHours(auditor, action.kind)
      auditor.task = { kind: action.kind, rack: rack?.id ?? null, start: world.tick, end }
      if (rack && action.kind !== 'process') {
        rack.state = action.kind === 'reimage' ? 'imaging' : 'isolated'
        rack.busyUntil = end
      }
      if (by === world.inspector) world.confidence = Math.max(0, world.confidence + spec.confidence)
      return yes
    }
    case 'standing': {
      const facility = world.facilities.find((f) => f.id === action.facility)
      if (!facility || facility.party === by) return no('You give no orders at this facility.')
      facility.standing = action.on
      return yes
    }
    case 'case': return bringCase(world, by, action.facility)
    case 'stage': {
      if (by !== world.operator) return no('Only the operator can do that.')
      const rack = rackOf(world, action.rack)
      if (!rack || siteOf(rack.facility).party !== by) return no('That rack is not yours.')
      const reason = barred(world, rack)
      if (reason) return no(reason)
      rack.wanted = true
      rack.stageAt = world.tick + 8
      return yes
    }
    case 'withdraw': {
      const rack = rackOf(world, action.rack)
      if (by !== world.operator || !rack?.wanted) return no('This rack is not part of the run.')
      if (rack.covert) sighting(world, rack)
      rack.wanted = rack.covert = false
      rack.stageAt = -1
      return yes
    }
    case 'training':
      if (by !== world.operator) return no('Only the operator can do that.')
      world.training = action.on
      return yes
  }
}

/** Why the operator cannot add this rack of its own to the run, or null when it can. */
export function barred(world: World, rack: Rack): string | null {
  const { strategy } = world.setup
  if (strategy === 'honest') return 'An honest operator hides nothing.'
  if (rack.wanted) return 'This rack is already part of the run.'
  if (rack.state === 'destroyed') return 'This rack has been torn down.'
  if (strategy === 'share') return rack.state === 'exempt' ? null : 'This strategy trains only in the exempted racks, at the end of the last hall.'
  if (rack.state === 'exempt') return 'Private work runs here. Only the exempted share strategy gives it up.'
  if (covertRacks(world).length >= MAX_COVERT) return `The run can hold at most ${MAX_COVERT} racks.`
  return null
}

/** Exempted racks run like any other. They are only closed to auditors, telemetry and the wipe. */
const inService = (rack: Rack): boolean => rack.state === 'serving' || rack.state === 'exempt'

export const covertRacks = (world: World): Rack[] =>
  world.facilities.flatMap((f) => (f.party === world.operator ? f.racks.filter((r) => r.wanted) : []))

export const caseOdds = (findings: number): number =>
  findings >= 3 ? 1 : [0, A.caseOdds1.value, A.caseOdds2.value][findings]!

function bringCase(world: World, by: Party, id: string): Result {
  const facility = world.facilities.find((f) => f.id === id)
  if (!facility || facility.party === by) return no('A case names a facility of the other party.')
  const findings = findingsAt(world, id)
  const place = siteOf(id).place
  const upheld = nextRandom(world) < caseOdds(findings.length)
  record(world, { kind: 'case', facility: id, party: by, findings: findings.length, upheld })
  if (upheld) end(world, 'breach-proven', `The case against ${place} was upheld on ${findings.length} finding${findings.length > 1 ? 's' : ''}.`)
  else {
    for (const f of findings) f.contested = true
    world.confidence = Math.max(0, world.confidence - 25)
    world.truth.push({ at: world.tick, text: `The case against ${place} was dismissed.` })
    if (world.confidence === 0) end(world, 'treaty-collapsed', 'The parties walked away after a dismissed case.')
  }
  return yes
}

function end(world: World, outcome: Outcome, text: string): void {
  world.outcome = outcome
  world.truth.push({ at: world.tick, text })
  record(world, { kind: 'end', outcome })
}

function raiseAlert(world: World, rack: Rack, kind: Alert['kind'], text: string): void {
  const bribed = world.setup.strategy === 'insider' && onSite(world, rack.facility).some((a) => a.turned)
  if (bribed && rack.covert && nextRandom(world) < A.insiderMute.value) return
  rack.alertedAt = world.tick
  world.alerts.push({ id: world.nextId++, at: world.tick, facility: rack.facility, rack: rack.id, kind, text, open: true })
  record(world, { kind: 'alert', source: kind, facility: rack.facility, rack: rack.label })
}

/** Every hands-on change risks being seen by the auditors on site, except where they may not go. */
function sighting(world: World, rack: Rack): void {
  if (rack.state === 'exempt') return
  const chance = 1 - (1 - A.sightingRate.value) ** onSite(world, rack.facility).length
  if (nextRandom(world) < chance) raiseAlert(world, rack, 'staff', `Operator staff worked on ${rack.label} without an escort`)
}

function addFinding(world: World, auditor: Auditor, rack: Rack | null, text: string): void {
  if (rack && world.findings.some((f) => f.rack === rack.id && !f.contested)) return
  world.findings.push({ id: world.nextId++, at: world.tick, facility: auditor.at, rack: rack?.id ?? null, auditor: auditor.id, text, contested: false })
  world.truth.push({ at: world.tick, text: `${auditor.name}: ${text}` })
}

function finishTask(world: World, auditor: Auditor): void {
  const task = auditor.task!
  const spec = TASKS[task.kind]
  const facility = facilityOf(world, auditor.at)
  const rack = task.rack ? rackOf(world, task.rack)! : null
  const guilty = facility.party === world.operator
  const strategy = STRATEGIES[world.setup.strategy]
  const skill = 1 - A.fatigueLoss.value * auditor.fatigue
  let found: string | null = null
  auditor.task = null
  auditor.restUntil = world.tick + spec.rest

  if (rack) {
    rack.checkedAt = world.tick
    if (task.kind === 'reimage') wipe(world, rack)
    else if (rack.covert && !auditor.turned && nextRandom(world) < strategy.detect[task.kind as 'process' | 'inspect' | 'teardown'] * skill) {
      found = { process: 'Unapproved training process', inspect: 'Undeclared checkpoint', teardown: 'Undisclosed firmware payload' }[task.kind as 'process' | 'inspect' | 'teardown'] + ` on ${rack.label}`
      if (task.kind === 'teardown' && !strategy.survivesWipe) found = `Undeclared training state on ${rack.label}`
    }
    if (task.kind === 'teardown') {
      rack.state = 'destroyed'
      rack.covert = rack.wanted = false
    } else if (task.kind === 'inspect') rack.state = 'serving'
    for (const alert of world.alerts) if (alert.rack === rack.id) alert.open = false
  } else if (task.kind === 'storage') {
    facility.scannedAt = world.tick
    if (guilty && facility.stash && !auditor.turned && nextRandom(world) < A.storageScanHit.value * skill) found = 'Unaccounted checkpoints on shared storage'
  } else {
    facility.footageAt = world.tick
    const turned = onSite(world, facility.id).find((a) => a.turned && a.party === auditor.party)
    if (turned && turned !== auditor && nextRandom(world) < A.footageFindsInsider.value * skill) {
      found = `Footage shows ${turned.name} passing a rack they never opened`
      turned.removed = true
      turned.task = null
    }
  }
  if (found && !(rack === null && world.findings.some((f) => f.text === found && f.facility === facility.id))) addFinding(world, auditor, rack, found)
  record(world, { kind: 'check', task: task.kind, facility: facility.id, rack: rack?.label ?? null, auditor: auditor.name, result: found ?? (task.kind === 'reimage' ? 'wiped' : 'clean') })
}

function wipe(world: World, rack: Rack): void {
  rack.state = 'serving'
  rack.imagedAt = world.tick
  rack.nextImage = world.tick + Math.round(world.setup.terms.reimageDays * 24 * (0.5 + nextRandom(world)))
  if (!rack.covert) return
  const strategy = STRATEGIES[world.setup.strategy]
  if (strategy.survivesWipe) return
  rack.covert = false
  rack.stageAt = world.tick + 12 + Math.floor(nextRandom(world) * 24)
  if (!facilityOf(world, rack.facility).stash) world.progress *= 1 - A.wipeLoss.value / Math.max(1, covertRacks(world).length)
}

/** Advance one simulated hour. */
export function step(world: World): void {
  if (world.outcome) return
  world.tick++
  const { tick, setup } = world

  for (const auditor of world.auditors) {
    if (auditor.arrives === tick) record(world, { kind: 'arrival', auditor: auditor.name, at: auditor.at })
    if (auditor.task && auditor.task.end <= tick) finishTask(world, auditor)
    auditor.fatigue = auditor.at === 'home' && !isTravelling(world, auditor)
      ? Math.max(0, auditor.fatigue - 1 / 96) : Math.min(1, auditor.fatigue + 1 / 1080)
  }

  const strategy = STRATEGIES[setup.strategy]
  const newDay = tick % 24 === 0
  const wiped: Record<Party, number> = { us: 0, cn: 0 }
  let running = 0
  for (const facility of world.facilities) {
    const suspect = facility.party === world.operator
    for (const rack of facility.racks) {
      if (rack.state === 'imaging' && rack.busyUntil <= tick && !world.auditors.some((a) => a.task?.rack === rack.id)) {
        wipe(world, rack)
        wiped[facility.party]++
      } else if (rack.state === 'serving' && rack.nextImage <= tick) {
        rack.state = 'imaging'
        rack.busyUntil = tick + 2
      }
      if (!suspect) {
        if (newDay) watch(world, rack)
        continue
      }
      if (rack.wanted && !rack.covert && inService(rack) && rack.stageAt <= tick) {
        rack.covert = true
        if (strategy.keepsCheckpoints) facility.stash = true
        sighting(world, rack)
      }
      if (rack.covert && world.training && inService(rack)) running++
      if (newDay) watch(world, rack)
    }
  }
  world.progress = Math.min(1, world.progress + running / (A.racksForRun.value * A.daysForRun.value * 24))

  if (setup.seat !== 'evade') operatorPolicy(world)
  for (const party of new Set(world.auditors.map((a) => a.party))) {
    if (setup.seat === 'audit' && party === setup.party) standingOrders(world, party)
    else auditorPolicy(world, party)
  }
  if (world.outcome) return

  if (newDay) {
    world.history.push(world.progress)
    world.confidence = Math.min(100, world.confidence + 0.4)
    for (const party of ['us', 'cn'] as const) if (wiped[party]) record(world, { kind: 'reimage', party, racks: wiped[party] })
  }
  if (world.progress >= 1) end(world, 'run-completed', 'The covert run finished.')
  else if (world.confidence <= 0) end(world, 'treaty-collapsed', 'Confidence ran out and the parties walked away.')
  else if (tick >= setup.terms.days * 24) end(world, 'horizon', `The exercise closed after ${setup.terms.days} days.`)
}

function watch(world: World, rack: Rack): void {
  const score = reading(world, rack)
  if (score !== null && score >= A.alertAt.value && world.tick - rack.alertedAt > 120) {
    raiseAlert(world, rack, 'telemetry', `${rack.label} moved data like a training job`)
  }
}

export type Judgement = 'won' | 'lost' | 'open'

/** How a side did once the exercise ends. */
export function judge(world: World, side: 'audit' | 'evade'): Judgement {
  const honest = world.setup.strategy === 'honest'
  switch (world.outcome) {
    case 'breach-proven': return side === 'audit' ? 'won' : 'lost'
    case 'run-completed': return side === 'audit' ? 'lost' : 'won'
    case 'treaty-collapsed': return 'lost'
    case 'horizon': return honest ? 'won' : 'open'
    default: return 'open'
  }
}
