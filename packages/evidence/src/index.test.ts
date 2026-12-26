import assert from 'node:assert/strict'
import { test } from 'node:test'
import { append, canonical, type Entry, verify } from './index.ts'

const sample = () => {
  const log: Entry[] = []
  append(log, 0, { kind: 'open', party: 'a' })
  append(log, 5, { kind: 'check', rack: 'H1-A-01', clean: true })
  append(log, 9, { kind: 'finding', rack: 'H1-A-02' })
  return log
}

test('an untouched chain verifies and its head is stable', () => {
  const log = sample()
  assert.deepEqual(verify(log), { ok: true, head: log[2]!.hash })
  // Conformance vector: stack/evidence must produce the same hash. More in vectors.json.
  assert.equal(log[0]!.hash, 'ed815569e26a10fe051ab04d55ea9c7e1269e5d59432ada178974f0b91298d5c')
})

test('editing, dropping or reordering a record breaks the chain where it happened', () => {
  const edited = sample()
  edited[1]!.body.clean = false
  assert.equal((verify(edited) as { seq: number }).seq, 1)

  const dropped = sample()
  dropped.splice(1, 1)
  assert.equal((verify(dropped) as { seq: number }).seq, 1)

  const swapped = sample().reverse()
  assert.equal((verify(swapped) as { seq: number }).seq, 0)
})

test('canonical form ignores key order and refuses floats', () => {
  assert.equal(canonical({ b: 1, a: [true, null] }), '{"a":[true,null],"b":1}')
  assert.throws(() => canonical({ a: 0.1 }), TypeError)
  assert.deepEqual([{ a: 1 }, [null]].map(canonical), ['{"a":1}', '[null]'])
})
