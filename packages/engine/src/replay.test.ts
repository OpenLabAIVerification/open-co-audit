import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import {
  ASSUMPTIONS, createWorld, dealt, DEFAULT_TERMS, type Exercise, MODEL, order, readExercise, readLink, replay, saveExercise, seedDealing, type Setup, setupOf, SITES,
  step, STRATEGIES, type StrategyId, TASKS, type World, writeLink,
} from './index.ts'

const setup = (over: Partial<Setup> = {}): Setup => ({ seed: 7, seat: 'audit', party: 'us', strategy: 'slice', terms: DEFAULT_TERMS, ...over })
const run = (world: World, hours: number) => {
  for (let i = 0; i < hours && !world.outcome; i++) step(world)
  return world
}
/** Through text, as a file or the browser's storage would carry it. */
const reopen = (world: World) => replay(readExercise(JSON.stringify(saveExercise(world))))

/** An inspector's game that gives every kind of order the seat has, several in one hour. */
function inspected(): World {
  const world = createWorld(setup())
  const team = world.auditors.filter((a) => a.party === 'us')
  for (const { id } of team) order(world, { type: 'assign', auditor: id, to: 'horinger' })
  run(world, 40)
  order(world, { type: 'standing', facility: 'horinger', on: false })
  const racks = world.facilities.find((f) => f.id === 'horinger')!.racks
  for (const [i, kind] of (['process', 'inspect', 'teardown', 'reimage'] as const).entries()) {
    assert.ok(order(world, { type: 'task', auditor: team[i]!.id, kind, rack: racks[i]!.id }).ok, kind)
  }
  assert.ok(order(world, { type: 'task', auditor: team[4]!.id, kind: 'storage' }).ok)
  run(world, 100)
  assert.ok(order(world, { type: 'case', facility: 'horinger' }).ok)
  return run(world, 24 * 10 + 5)
}

/** An operator's game: place, pause, resume, withdraw. */
function evaded(): World {
  const world = createWorld(setup({ seat: 'evade', party: 'cn', strategy: 'mask' }))
  const racks = world.facilities.find((f) => f.id === 'wuhu')!.racks
  for (const rack of racks.slice(0, 6)) assert.ok(order(world, { type: 'stage', rack: rack.id }).ok)
  run(world, 24 * 6)
  order(world, { type: 'training', on: false })
  run(world, 30)
  order(world, { type: 'training', on: true })
  assert.ok(order(world, { type: 'withdraw', rack: racks[0]!.id }).ok)
  return run(world, 24 * 9)
}

test('a recorded game replays to the same evidence head, and to the same world', () => {
  for (const world of [inspected(), evaded(), run(createWorld(setup({ seat: 'watch' })), 24 * 12)]) {
    const again = reopen(world)
    assert.equal(again.log.at(-1)!.hash, world.log.at(-1)!.hash)
    assert.deepEqual(again, world)
    // Nor may the two drift apart once play goes on.
    assert.deepEqual(run(again, 24 * 5), run(world, 24 * 5))
  }
})

test('a finished game reopens finished', () => {
  const world = run(createWorld(setup({ seat: 'watch' })), Infinity)
  assert.ok(world.outcome)
  assert.equal(reopen(world).outcome, world.outcome)
  assert.equal(saveExercise(world).reached.outcome, world.outcome)
})

test('the player\u2019s orders are recorded, and only those that were carried out', () => {
  const world = createWorld(setup())
  assert.equal(order(world, { type: 'assign', auditor: 'us-1', to: 'memphis' }).ok, false)
  run(world, 3)
  assert.equal(order(world, { type: 'assign', auditor: 'us-1', to: 'wuhu' }).ok, true)
  run(world, 48)
  assert.deepEqual(world.moves, [{ at: 3, action: { type: 'assign', auditor: 'us-1', to: 'wuhu' } }])

  const watched = createWorld(setup({ seat: 'watch' }))
  assert.equal(order(watched, { type: 'assign', auditor: 'us-1', to: 'wuhu' }).ok, false)
})

test('an exercise that leads elsewhere is refused', () => {
  const saved = saveExercise(inspected())
  const changed: [string, Partial<Exercise>][] = [
    ['an order left out', { moves: saved.moves.slice(1) }],
    ['an order at another hour', { moves: saved.moves.map((m, i) => (i === saved.moves.length - 1 ? { ...m, at: m.at + 1 } : m)) }],
    ['orders out of sequence', { moves: [...saved.moves].reverse() }],
    ['another seed', { deal: { ...saved.deal, seed: 8 } }],
    ['another head', { reached: { ...saved.reached, head: '0'.repeat(64) } }],
    // The evidence does not show covert progress or the dice, so the head alone would miss a change to them.
    ['another state', { reached: { ...saved.reached, state: '0'.repeat(64) } }],
    ['another outcome', { reached: { ...saved.reached, outcome: 'horizon' } }],
  ]
  for (const [name, change] of changed) assert.throws(() => replay({ ...saved, ...change }), /does not replay/, name)

  // Orders and terms that have not shown in the evidence yet.
  const early = createWorld(setup())
  order(early, { type: 'assign', auditor: 'us-1', to: 'wuhu' })
  order(early, { type: 'standing', facility: 'wuhu', on: false })
  const pending = saveExercise(early)
  assert.ok(replay(pending))
  for (const [name, change] of [
    ['an assignment left out', { moves: pending.moves.slice(1) }],
    ['a standing order left out', { moves: pending.moves.slice(0, 1) }],
    ['a shorter exercise', { deal: { ...pending.deal, terms: { ...pending.deal.terms, days: 1 } } }],
  ] as [string, Partial<Exercise>][]) assert.throws(() => replay({ ...pending, ...change }), /does not replay/, name)
})

test('a saved exercise is a copy', () => {
  const world = createWorld(setup())
  order(world, { type: 'assign', auditor: 'us-1', to: 'wuhu' })
  const before = structuredClone(world)
  const saved = saveExercise(world)
  Object.assign(saved.moves[0]!.action, { to: 'horinger' })
  saved.moves[0]!.at = 9
  saved.deal.terms.auditors = 24
  assert.deepEqual(world, before)

  const file = saveExercise(world)
  const again = replay(file)
  file.deal.terms.days = 1
  assert.deepEqual(again, before)
})

test('terms with a field of their own still save and reopen', () => {
  const terms = { ...DEFAULT_TERMS, label: 'mild' }
  assert.equal(reopen(run(createWorld(setup({ terms })), 30)).tick, 30)
})

test('the model is the one MODEL numbers', () => {
  const numbers = JSON.stringify([ASSUMPTIONS, TASKS, STRATEGIES, SITES, DEFAULT_TERMS], (_, value) => (typeof value === 'string' ? undefined : value))
  const scripted = (Object.keys(STRATEGIES) as StrategyId[]).map((strategy) => run(createWorld(setup({ seat: 'watch', strategy })), Infinity))
  const games = [...scripted, inspected(), evaded()].map((world) => saveExercise(world).reached)
  const print = createHash('sha256').update(numbers + JSON.stringify(games)).digest('hex').slice(0, 16)
  assert.deepEqual({ model: MODEL, print }, { model: 1, print: '6d2653518aa2a504' }, 'The rules or the numbers changed. Raise MODEL in params.ts, then write the new values here.')
})

test('a damaged file is refused before anything runs', () => {
  const saved = saveExercise(inspected())
  const read = (value: unknown) => readExercise(JSON.stringify(value))
  assert.ok(read(saved))
  for (const text of ['', 'x', 'null', '[]', '{"log":[]}']) assert.throws(() => readExercise(text), /not a saved exercise/)
  assert.throws(() => read({ ...saved, v: 2 }), /other rules/)
  assert.throws(() => read({ ...saved, model: MODEL + 1 }), /other rules/)
  assert.throws(() => replay({ ...saved, model: MODEL + 1 }), /other rules/)
  const deals = [
    { seed: -1 }, { seed: 1.5 }, { seed: 2 ** 32 }, { seat: 'judge' }, { party: 'eu' }, { strategy: 'toString' }, { seat: 'evade' }, { seat: 'evade', strategy: 'honest' },
    { terms: { ...DEFAULT_TERMS, days: 1e9 } }, { terms: { ...DEFAULT_TERMS, auditors: 1000 } }, { terms: { ...DEFAULT_TERMS, reimageDays: 0 } }, { terms: null },
  ]
  for (const deal of deals) assert.throws(() => read({ ...saved, deal: { ...saved.deal, strategy: undefined, ...deal } }), /damaged/, JSON.stringify(deal))
  const actions = [
    null, {}, { type: 'resign' }, { type: 'assign', auditor: 'us-1' }, { type: 'task', auditor: 'us-1', kind: 'constructor' },
    { type: 'task', auditor: 'us-1', kind: 'inspect', rack: 4 }, { type: 'standing', facility: 'wuhu', on: 'yes' }, { type: 'case' }, { type: 'stage' }, { type: 'training' },
  ]
  for (const action of actions) assert.throws(() => read({ ...saved, moves: [{ at: 0, action }] }), /damaged/, JSON.stringify(action))
  for (const at of [-1, 0.5, '1', saved.reached.tick + 1]) assert.throws(() => read({ ...saved, moves: [{ at, action: { type: 'training', on: true } }] }), /damaged/)
  for (const reached of [{ tick: DEFAULT_TERMS.days * 24 + 1 }, { outcome: 'won' }, { outcome: undefined }, { outcome: 'toString' }, { head: 'x' }, { state: null }]) {
    assert.throws(() => read({ ...saved, reached: { ...saved.reached, ...reached } }), /damaged/, JSON.stringify(reached))
  }
})

test('a link opens the same deal, and does not name a strategy the seed dealt', () => {
  const terms = { days: 120, reimageDays: 21, auditors: 18, teardowns: 0 }
  for (const deal of [
    setup({ seed: 4294967295, terms, strategy: dealt(4294967295) }),
    setup({ seed: 0, party: 'cn', strategy: 'firmware' }),
    setup({ seat: 'evade', strategy: 'insider' }),
    setup({ seat: 'evade', seed: 1, strategy: dealt(1) }),
    setup({ seat: 'watch', strategy: 'honest' }),
  ]) assert.deepEqual(setupOf(readLink(writeLink(deal))!), deal)

  for (const seed of [0, 7, 4294967295]) for (const strategy of Object.keys(STRATEGIES) as StrategyId[]) {
    const near = seedDealing(strategy, seed)
    assert.ok(Math.abs(near - seed) < 6)
    assert.equal(dealt(near), strategy)
    assert.doesNotMatch(writeLink(setup({ seed: near, strategy })), /strategy/)
  }
  assert.match(writeLink(setup({ seat: 'evade', strategy: dealt(7) })), /strategy/)
})

test('a saved exercise shows an inspector no more than the evidence does', () => {
  const world = run(createWorld(setup({ seed: seedDealing('mask', 7), strategy: 'mask' })), 24 * 20)
  assert.ok(world.progress > 0)
  const text = JSON.stringify(saveExercise(world))
  assert.doesNotMatch(text, /strategy|mask|covert|progress/)
  assert.ok(!text.includes(String(world.progress)))
})

test('a world without its evidence cannot be saved', () => {
  assert.throws(() => saveExercise(createWorld(setup({ record: false }))), /evidence log/)
  assert.throws(() => saveExercise(createWorld(setup({ mirror: false }))), /both audits/)
  assert.throws(() => saveExercise(createWorld(setup({ terms: { ...DEFAULT_TERMS, auditors: 100 } }))), /outside/)
})

test('a broken link opens nothing', () => {
  const good = writeLink(setup())
  assert.ok(readLink(good))
  for (const bad of ['', 'x', good.replace('seed=7', 'seed='), good.replace('seed=7', 'seed=7e3'), good.replace('seat=audit', 'seat=evade'), good.replace('seat=audit', 'seat=evade&strategy=honest'), good.replace(/&auditors=\d+/, ''), good.replace(/auditors=\d+/, 'auditors=999')]) {
    assert.equal(readLink(bad), null, bad)
  }
})
