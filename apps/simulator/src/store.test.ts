import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { DEFAULT_TERMS, MODEL, order, saveExercise, type Setup, writeLink } from '@open-co-audit/engine'
import { forget, kept } from './kept.ts'
import { sim } from './store.ts'

// The browser, as far as the store touches it.
const held = new Map<string, string>()
let blocked = false
let answer = true
let asked = 0
const browser = {
  localStorage: {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (blocked) throw new Error('blocked')
      held.set(key, value)
    },
    removeItem: (key: string) => held.delete(key),
  },
  location: { hash: '', pathname: '/', search: '' },
  history: { replaceState: () => { browser.location.hash = '' } },
  confirm: () => { asked++; return answer },
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: () => {},
}
for (const [name, value] of Object.entries(browser)) Object.defineProperty(globalThis, name, { value, configurable: true })

const setup = (over: Partial<Setup> = {}): Setup => ({ seed: 7, seat: 'audit', party: 'us', strategy: 'slice', terms: DEFAULT_TERMS, ...over })
const send = () => sim.do({ type: 'assign', auditor: 'us-1', to: 'wuhu' })
const follow = (hash: string) => {
  browser.location.hash = hash
  sim.readAddress()
}

beforeEach(() => {
  blocked = false
  sim.leave()
  held.clear()
  browser.location.hash = ''
  Object.assign(sim, { offer: null, keeps: true })
  answer = true
  asked = 0
})

test('an order is kept at once, and the start page can continue it', () => {
  sim.start(setup())
  assert.ok(send())
  const { last } = kept()
  assert.equal(last!.moves.length, 1)
  sim.leave()
  assert.equal(sim.world, null)
  sim.resume(kept().last!)
  assert.deepEqual(sim.world!.moves, last!.moves)
  assert.equal(sim.speed, 0)
  assert.equal(asked, 0)
})

test('a link offers its deal and leaves the running exercise kept', () => {
  sim.start(setup())
  send()
  follow(`#${writeLink(setup({ seed: 8, party: 'cn', strategy: 'mask' }))}`)
  assert.equal(sim.world, null)
  assert.equal(typeof sim.offer === 'object' && sim.offer?.seed, 8)
  assert.equal(kept().last!.moves.length, 1)
})

test('no link takes away an exercise the browser could not keep', () => {
  sim.start(setup())
  send()
  blocked = true
  answer = false
  const { world } = sim
  follow('#nonsense')
  assert.equal(sim.world, world)
  assert.equal(sim.notice!.tone, 'error')
  assert.equal(asked, 0)

  // The last write failed, though the one before it had not.
  sim.world!.tick++
  follow(`#${writeLink(setup({ seed: 8 }))}`)
  assert.equal(sim.world, world)
  assert.equal(asked, 1)
  assert.equal(sim.offer, null)
  assert.equal(browser.location.hash, '')

  assert.equal(sim.leave(), false)
  answer = true
  assert.equal(sim.leave(), true)
})

test('opening an exercise replaces what another tab kept, and standing still does not', () => {
  sim.start(setup())
  sim.setSpeed(0)
  const mine = kept().last!
  sim.start(setup({ seed: 9, strategy: 'storage' }))
  const theirs = JSON.stringify(saveExercise(sim.world!))
  sim.resume(mine)
  const [key] = held.keys()
  held.set(key!, theirs)
  sim.keep()
  assert.equal(kept().last!.deal.seed, 9)
  sim.resume(mine)
  assert.equal(kept().last!.deal.seed, 7)

  // The other tab again, and this time the browser refuses: that must not pass for kept.
  held.set(key!, theirs)
  blocked = true
  sim.resume(mine)
  assert.equal(sim.keeps, false)
})

test('discarding drops the exercise shown, not one another tab kept since', () => {
  sim.start(setup())
  sim.leave()
  const shown = kept().last!
  sim.start(setup({ seed: 9, strategy: 'storage' }))
  sim.leave()
  forget(shown)
  assert.equal(kept().last!.deal.seed, 9)
  forget(kept().last!)
  assert.equal(kept().last, null)
})

test('an exercise from another model is explained, not dropped in silence', () => {
  sim.start(setup())
  order(sim.world!, { type: 'assign', auditor: 'us-2', to: 'wuhu' })
  sim.leave()
  const [[key, text]] = [...held] as [[string, string]]
  held.set(key, JSON.stringify({ ...JSON.parse(text), model: MODEL + 1 }))
  assert.equal(kept().last, null)
  assert.match(kept().wrong, /other rules/)
})
