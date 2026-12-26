import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { hexToBytes } from '@noble/hashes/utils.js'
import { countersign, type Fault, type SignedHead, signHead, verifySigned } from './heads.ts'
import { append, canonical, type Entry, parse } from './index.ts'

interface Vectors {
  keys: Record<'auditor' | 'operator', { secret: string; public: string }>
  refusedKeys: Record<string, string>
  files: { name: string; json: string; accepted: boolean }[]
  canonical: { name: string; json: string; canonical: string | null }[]
  logs: Record<string, Entry[]>
  heads: Record<string, SignedHead>
  signed: { name: string; log: string; records?: number; heads: string[]; covered?: number; fault?: Fault }[]
}
const vectors: Vectors = JSON.parse(readFileSync(new URL('../vectors.json', import.meta.url), 'utf8'))
const keys = { auditor: vectors.keys.auditor.public, operator: vectors.keys.operator.public }
const auditorSecret = hexToBytes(vectors.keys.auditor.secret)
const operatorSecret = hexToBytes(vectors.keys.operator.secret)
const honest = vectors.logs.honest!
const last = vectors.heads.last!

test('canonical form matches the shared vectors', () => {
  for (const { name, json, canonical: expected } of vectors.canonical) {
    if (expected === null) assert.throws(() => canonical(JSON.parse(json)), TypeError, name)
    else assert.equal(canonical(JSON.parse(json)), expected, name)
  }
  assert.throws(() => canonical({ items: new Array(1) }), TypeError, 'a hole would be exported as null')
})

test('a file is read or refused as in the shared vectors', () => {
  for (const { name, json, accepted } of vectors.files) {
    if (accepted) assert.deepEqual(parse(json), JSON.parse(json), name)
    else assert.throws(() => parse(json), name)
  }
})

test('signed heads match the shared vectors', () => {
  for (const { name, log, records, heads, covered, fault } of vectors.signed) {
    const verdict = verifySigned(vectors.logs[log]!.slice(0, records), heads.map((id) => vectors.heads[id]!), keys)
    if (verdict.ok) assert.equal(verdict.covered, covered, name)
    else assert.equal(verdict.fault, fault, `${name}: ${verdict.reason}`)
  }
})

test('unsound public keys are refused, and one key cannot stand for both parties', () => {
  for (const [name, key] of Object.entries(vectors.refusedKeys)) {
    assert.throws(() => verifySigned(honest, [last], { ...keys, auditor: key }), TypeError, name)
    assert.throws(() => verifySigned(honest, [last], { ...keys, operator: key }), TypeError, name)
  }
  assert.throws(() => verifySigned(honest, [last], { auditor: keys.auditor, operator: keys.auditor }), TypeError)
})

test('signing gives the shared signatures, and the log may grow between the two', () => {
  const half = signHead(honest.slice(0, 3), auditorSecret)
  assert.deepEqual(countersign(half, honest, keys.auditor, operatorSecret), last)
})

test('neither party signs what it cannot check', () => {
  assert.throws(() => signHead([], auditorSecret), /empty log/)
  assert.throws(() => signHead(vectors.logs.edited!, auditorSecret), /record 2/)

  const half = signHead(honest, auditorSecret)
  assert.throws(() => countersign(half, honest.slice(0, 3), keys.auditor, operatorSecret), /covers 4 records/)
  assert.throws(() => countersign(half, vectors.logs.rebuilt!, keys.auditor, operatorSecret), /not the one that was signed/)
  const stranger = signHead(honest, hexToBytes('07'.repeat(32)))
  assert.throws(() => countersign(stranger, honest, keys.auditor, operatorSecret), /auditor signature/)
  assert.throws(() => countersign(last, honest, keys.auditor, operatorSecret), /auditor alone/)
  assert.throws(() => countersign(half, honest, keys.auditor, auditorSecret), /different keys/)
})

const dir = mkdtempSync(join(tmpdir(), 'evidence-'))
after(() => rmSync(dir, { recursive: true }))

function verifyLog(file: unknown, ...args: string[]) {
  const path = join(dir, 'evidence.json')
  writeFileSync(path, typeof file === 'string' || file instanceof Uint8Array ? file : JSON.stringify(file))
  const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL('./cli.ts', import.meta.url)), path, ...args], { encoding: 'utf8' })
  return { status, said: stdout + stderr }
}

test('verify-log checks signatures, and catches a cut tail with a head kept elsewhere', () => {
  const trusted = ['--auditor', keys.auditor, '--operator', keys.operator]
  const kept = join(dir, 'head.json')
  writeFileSync(kept, JSON.stringify(last))

  const whole = verifyLog({ log: honest, heads: [last] }, ...trusted, '--head', kept)
  assert.equal(whole.status, 0, whole.said)
  assert.match(whole.said, /first 3 records/)

  // The operator cut the tail and dropped the head that covered it. Only the kept head shows it.
  const cut = { log: honest.slice(0, 2), heads: [vectors.heads.first] }
  const alone = verifyLog(cut, ...trusted)
  assert.equal(alone.status, 0, alone.said)
  assert.match(alone.said, /pass the last signed head you hold/)
  const compared = verifyLog(cut, ...trusted, '--head', kept)
  assert.equal(compared.status, 1, compared.said)
  assert.match(compared.said, /truncated/)
})

test('verify-log never passes over signatures in silence', () => {
  const trusted = ['--auditor', keys.auditor, '--operator', keys.operator]
  assert.match(verifyLog({ log: honest }).said, /No signature checked/)
  assert.equal(verifyLog({ log: honest }).status, 0)
  assert.equal(verifyLog(honest).status, 0)
  assert.equal(verifyLog({ log: honest, heads: [last] }).status, 2)
  assert.equal(verifyLog({ log: honest }, ...trusted).status, 1)
  assert.equal(verifyLog({ log: honest, heads: [last] }, '--auditor', keys.auditor).status, 2)
  assert.equal(verifyLog({ log: honest, heads: [last] }, '--auditor', keys.operator, '--operator', keys.auditor).status, 1)
  assert.equal(verifyLog({ log: vectors.logs.edited }, ...trusted).status, 1)
  // An empty setting in a script must not switch the check off.
  assert.equal(verifyLog({ log: honest }, '--auditor=', '--operator=').status, 2)
  assert.equal(verifyLog({ log: honest }, '--auditor=').status, 2)
  assert.equal(verifyLog({ log: honest }, '--head', 'head.json').status, 2)
})

test('verify-log refuses a file that two readers could read differently', () => {
  const trusted = ['--auditor', keys.auditor, '--operator', keys.operator]
  const text = JSON.stringify({ log: honest, heads: [last] })
  assert.equal(verifyLog(text, ...trusted).status, 0)
  for (const [from, to] of [['"clean":true', '"clean":false,"clean":true'], ['"operator":', '"operator":"","operator":'], ['"log":', '"log":[],"log":']] as const) {
    const twice = verifyLog(text.replace(from, to), ...trusted)
    assert.equal(twice.status, 2, twice.said)
    assert.match(twice.said, /appears twice/)
  }

  const log: Entry[] = []
  append(log, 0, { note: '\ufffd' })
  const bytes = Buffer.from(JSON.stringify(log))
  assert.equal(verifyLog(bytes).status, 0)
  const at = bytes.indexOf('\ufffd')
  assert.equal(verifyLog(Buffer.concat([bytes.subarray(0, at), Buffer.from([0xff]), bytes.subarray(at + 3)])).status, 2)
})

test('the vectors use the log format of append', () => {
  const log: Entry[] = []
  for (const { at, body } of honest) append(log, at, body)
  assert.deepEqual(log, honest)
})
