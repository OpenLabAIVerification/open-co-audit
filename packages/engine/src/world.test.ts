import assert from 'node:assert/strict'
import { test } from 'node:test'
import { verify } from '@open-co-audit/evidence'
import {
  act, covertRacks, createWorld, DEFAULT_TERMS, judge, onSite, reading, runBatch, type Setup, SITES, step, type StrategyId, STRATEGIES, type World,
} from './index.ts'

const setup = (over: Partial<Setup> = {}): Setup => ({ seed: 7, seat: 'watch', party: 'us', strategy: 'slice', terms: DEFAULT_TERMS, ...over })
const run = (world: World, hours = Infinity) => {
  for (let i = 0; i < hours && !world.outcome; i++) step(world)
  return world
}
/** An auditor of the inspecting party, on site and free to work. */
const posted = (world: World, facility: string) => {
  const auditor = world.auditors.find((a) => a.party === world.inspector && !a.turned)!
  Object.assign(auditor, { at: facility, arrives: 0, restUntil: 0, task: null, removed: false })
  return auditor
}

test('the same seed replays to the same evidence chain', () => {
  const a = run(createWorld(setup()))
  const b = run(createWorld(setup()))
  assert.equal(a.log.at(-1)!.hash, b.log.at(-1)!.hash)
  assert.notEqual(a.log.at(-1)!.hash, run(createWorld(setup({ seed: 8 }))).log.at(-1)!.hash)
  assert.equal(verify(a.log).ok, true)
})

test('every strategy reaches an outcome and an honest operator is never convicted', () => {
  for (const strategy of Object.keys(STRATEGIES) as StrategyId[]) {
    assert.ok(run(createWorld(setup({ strategy }))).outcome)
  }
  const honest = runBatch('honest', DEFAULT_TERMS, 10)
  assert.equal(honest.outcomes['breach-proven'], 0)
})

test('the evidence log never leaks ground truth', () => {
  const world = run(createWorld(setup({ strategy: 'insider' })), 24 * 10)
  assert.doesNotMatch(JSON.stringify(world.log), /covert|turned|insider|wanted/)
})

test('auditors work only at the other party\u2019s sites and never open the exempted rack', () => {
  const world = createWorld(setup({ seat: 'audit' }))
  const auditor = world.auditors.find((a) => a.party === 'us')!
  assert.equal(act(world, 'us', { type: 'assign', auditor: auditor.id, to: 'memphis' }).ok, false)
  assert.equal(act(world, 'cn', { type: 'assign', auditor: auditor.id, to: 'memphis' }).ok, false)
  assert.equal(act(world, 'us', { type: 'assign', auditor: auditor.id, to: 'horinger' }).ok, true)
  assert.equal(act(world, 'us', { type: 'task', auditor: auditor.id, kind: 'footage' }).ok, false, 'still travelling')

  const there = posted(world, 'horinger')
  const exempt = world.facilities.find((f) => f.id === 'horinger')!.racks.find((r) => r.state === 'exempt')!
  assert.equal(act(world, 'us', { type: 'task', auditor: there.id, kind: 'inspect', rack: exempt.id }).ok, false)
})

test('re-imaging clears a covert rack, except one with a firmware foothold', () => {
  for (const [strategy, survives] of [['slice', false], ['firmware', true]] as const) {
    const world = createWorld(setup({ seat: 'evade', party: 'cn', strategy }))
    const rack = world.facilities.find((f) => f.id === 'wuhu')!.racks[0]!
    Object.assign(rack, { covert: true, wanted: true, nextImage: 9999 })
    const auditor = posted(world, 'wuhu')
    assert.equal(act(world, 'us', { type: 'task', auditor: auditor.id, kind: 'reimage', rack: rack.id }).ok, true)
    run(world, 3)
    assert.equal(rack.covert, survives)
    assert.equal(rack.state, 'serving')
  }
})

test('a case needs findings, and three always hold', () => {
  const world = createWorld(setup({ seat: 'audit' }))
  act(world, 'us', { type: 'case', facility: 'wuhu' })
  assert.equal(world.outcome, null)
  assert.equal(world.confidence, 55)
  for (let i = 0; i < 3; i++) {
    world.findings.push({ id: i, at: 0, facility: 'wuhu', rack: `wuhu:${i}`, auditor: 'us-1', text: '', contested: false })
  }
  act(world, 'us', { type: 'case', facility: 'wuhu' })
  assert.equal(world.outcome, 'breach-proven')
  assert.equal(judge(world, 'audit'), 'won')
  assert.equal(judge(world, 'evade'), 'lost')
  assert.equal(act(world, 'us', { type: 'case', facility: 'wuhu' }).ok, false, 'the exercise is over')
})

test('teardowns stop at the quota', () => {
  const world = createWorld(setup({ seat: 'audit', terms: { ...DEFAULT_TERMS, teardowns: 1 } }))
  const racks = world.facilities.find((f) => f.id === 'wuhu')!.racks
  const auditor = posted(world, 'wuhu')
  assert.equal(act(world, 'us', { type: 'task', auditor: auditor.id, kind: 'teardown', rack: racks[0]!.id }).ok, true)
  Object.assign(auditor, { task: null, restUntil: 0 })
  assert.equal(act(world, 'us', { type: 'task', auditor: auditor.id, kind: 'teardown', rack: racks[1]!.id }).ok, false)
})

test('a player operator controls the run, and nobody else can', () => {
  const world = createWorld(setup({ seat: 'evade', party: 'us', strategy: 'mask' }))
  run(world, 24 * 5)
  assert.equal(covertRacks(world).length, 0, 'the scripted operator stays out of a player seat')
  const rack = world.facilities.find((f) => f.id === 'pryor')!.racks[3]!
  assert.equal(act(world, 'cn', { type: 'stage', rack: rack.id }).ok, false)
  assert.equal(act(world, 'us', { type: 'stage', rack: rack.id }).ok, true)
  run(world, 24)
  assert.ok(world.progress > 0)
})

test('auditors deploy, and reading telemetry does not change the run', () => {
  const world = run(createWorld(setup({ strategy: 'honest' })), 24 * 4)
  assert.ok(SITES.every((site) => onSite(world, site.id).length > 0))
  const before = world.rng
  for (const f of world.facilities) for (const r of f.racks) reading(world, r, 2)
  assert.equal(world.rng, before)
})
