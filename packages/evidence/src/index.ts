// The evidence log of docs/STACK.md, section "Evidence record". Format changes need a new VERSION.
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'

export const VERSION = 1
export const GENESIS = '0'.repeat(64)

export type Value = string | number | boolean | null | Value[] | { [key: string]: Value }
export type Body = { [key: string]: Value }

export interface Entry {
  v: number
  seq: number
  /** Integer time in the unit the log declares. The simulator uses simulated hours. */
  at: number
  body: Body
  prev: string
  hash: string
}

/** RFC 8785 restricted to integers, so every language writes the same bytes. */
export function canonical(value: Value): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const fields = Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k]!)}`)
    return `{${fields.join(',')}}`
  }
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw new TypeError(`Evidence numbers must be safe integers, got ${value}`)
  }
  if (!['string', 'number', 'boolean'].includes(typeof value) && value !== null) {
    throw new TypeError(`Evidence cannot hold ${typeof value}`)
  }
  return JSON.stringify(value)
}

export function hashEntry(entry: Omit<Entry, 'hash'>): string {
  const { v, seq, at, body, prev } = entry
  return bytesToHex(sha256(utf8ToBytes(canonical({ v, seq, at, body, prev }))))
}

export function append(log: Entry[], at: number, body: Body): Entry {
  const draft = { v: VERSION, seq: log.length, at, body, prev: log.at(-1)?.hash ?? GENESIS }
  const entry = { ...draft, hash: hashEntry(draft) }
  log.push(entry)
  return entry
}

export type Verdict = { ok: true; head: string } | { ok: false; seq: number; reason: string }

/** Checks order, links and hashes. It cannot see a truncated tail: compare the head with one you already hold. */
export function verify(log: readonly Entry[]): Verdict {
  let prev = GENESIS
  for (const [i, entry] of log.entries()) {
    const fail = (reason: string): Verdict => ({ ok: false, seq: i, reason })
    if (entry === null || typeof entry !== 'object') return fail('not a record')
    if (entry.v !== VERSION) return fail(`unknown version ${entry.v}`)
    if (entry.seq !== i) return fail(`sequence number is ${entry.seq}, expected ${i}`)
    if (entry.prev !== prev) return fail('does not link to the record before it')
    try {
      if (hashEntry(entry) !== entry.hash) return fail('content does not match its hash')
    } catch (error) {
      return fail(error instanceof Error ? error.message : 'unreadable record')
    }
    prev = entry.hash
  }
  return { ok: true, head: prev }
}
