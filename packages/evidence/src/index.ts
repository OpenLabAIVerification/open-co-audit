// The evidence log of docs/STACK.md, section "Evidence record". Format changes need a new VERSION.
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'

export const VERSION = 1
export const GENESIS = '0'.repeat(64)
/** The most a file may nest: the limit of Rust's `serde_json`. A record gets less, so that any file has room for it. */
const FILE_LEVELS = 127
const RECORD_LEVELS = 100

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

/** RFC 8785 restricted to integers, so every language writes the same bytes. Cases are in `vectors.json`. */
export function canonical(value: Value): string {
  return within(value, RECORD_LEVELS)
}

function within(value: Value, levels: number): string {
  if (value !== null && typeof value === 'object') {
    if (levels === 0) throw new TypeError(`Evidence nests at most ${RECORD_LEVELS} levels`)
    // Array.from visits the holes of a sparse array, so they are refused like any undefined.
    if (Array.isArray(value)) return `[${Array.from(value, (item) => within(item, levels - 1)).join(',')}]`
    const fields = Object.keys(value).sort().map((k) => `${within(k, 0)}:${within(value[k]!, levels - 1)}`)
    return `{${fields.join(',')}}`
  }
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw new TypeError(`Evidence numbers must be safe integers, got ${value}`)
  }
  if (!['string', 'number', 'boolean'].includes(typeof value) && value !== null) {
    throw new TypeError(`Evidence cannot hold ${typeof value}`)
  }
  if (typeof value === 'string' && !value.isWellFormed()) throw new TypeError('Evidence text must be valid Unicode')
  return JSON.stringify(value)
}

/**
 * Reads a file of evidence, and refuses what readers disagree on: a repeated name, of which `JSON.parse` hides the first
 * value, text that is not valid Unicode, and deep nesting. Cases are in `vectors.json`.
 */
export function parse(text: string): unknown {
  const value: unknown = JSON.parse(text)
  const open: Set<string>[] = []
  // The text is valid JSON by now, so a string followed by a colon is a name in the innermost open bracket.
  for (const [token, colon = ''] of text.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?|[{}[\]]/g)) {
    if (token === '{' || token === '[') {
      if (open.push(new Set()) > FILE_LEVELS) throw new TypeError(`Nested deeper than ${FILE_LEVELS} levels`)
    } else if (token === '}' || token === ']') open.pop()
    else {
      const text: string = JSON.parse(token.slice(0, token.length - colon.length))
      if (!text.isWellFormed()) throw new TypeError('Evidence text must be valid Unicode')
      if (colon === '') continue
      if (open.at(-1)!.has(text)) throw new TypeError(`The name ${JSON.stringify(text)} appears twice in one object`)
      open.at(-1)!.add(text)
    }
  }
  return value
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

/** Checks fields, order, links and hashes. It cannot see a cut tail or a log rebuilt from scratch: `verifySigned` in `heads.ts` does, up to the last head both parties signed. */
export function verify(log: readonly Entry[]): Verdict {
  let prev = GENESIS
  for (const [i, entry] of log.entries()) {
    const fail = (reason: string): Verdict => ({ ok: false, seq: i, reason })
    if (entry === null || typeof entry !== 'object') return fail('not a record')
    if (entry.v !== VERSION) return fail(`unknown version ${entry.v}`)
    if (Object.keys(entry).length !== 6) return fail('has a missing or an extra field')
    if (!Number.isSafeInteger(entry.at)) return fail('time is not an integer')
    if (entry.body === null || typeof entry.body !== 'object' || Array.isArray(entry.body)) return fail('body is not an object')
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
