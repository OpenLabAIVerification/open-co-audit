// Signed heads of docs/STACK.md, section "Signed heads". A separate entry point, so the simulator does not load a curve it has no use for.
import { ed25519 } from '@noble/curves/ed25519.js'
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js'
import { canonical, type Entry, verify } from './index.ts'

export const HEAD_VERSION = 1
const SAME_KEY = 'The auditor and the operator must have different keys'

/** The auditor's half: "this log has `size` records and ends at `head`". Signatures are lowercase hex. */
export interface AuditorHead {
  v: number
  size: number
  head: string
  auditor: string
}

export interface SignedHead extends AuditorHead {
  /** Covers the auditor's signature too, so the operator countersigns that signature and no other. */
  operator: string
}

/** Public keys, lowercase hex. They come from outside the file: whoever rebuilds a log can also sign it with new keys. */
export interface Keys {
  auditor: string
  operator: string
}

export type Fault = 'chain' | 'unsigned' | 'malformed' | 'auditor' | 'operator' | 'truncated' | 'rewritten'
export type SignedVerdict = { ok: true; head: string; covered: number } | { ok: false; fault: Fault; reason: string }

const hex = (value: unknown, length: number) => typeof value === 'string' && value.length === length && /^[0-9a-f]+$/.test(value)

/** Canonical, in the prime-order subgroup, not the identity. Libraries disagree on other points, so nobody may use them. */
function soundPoint(bytes: string): boolean {
  try {
    const point = ed25519.Point.fromHex(bytes)
    return !point.is0() && point.isTorsionFree()
  } catch {
    return false
  }
}

function requireKey(party: keyof Keys, key: string) {
  if (!hex(key, 64) || !soundPoint(key)) throw new TypeError(`The ${party} key is not a valid Ed25519 public key`)
}

/** The bytes a party signs. `kind` and `role` stop a signature from being reused for something else. */
function statement({ v, size, head, auditor }: AuditorHead, role: keyof Keys): Uint8Array {
  const claim = { kind: 'open-co-audit/evidence-head', v, size, head, role }
  return utf8ToBytes(canonical(role === 'operator' ? { ...claim, auditor } : claim))
}

function signedBy(party: keyof Keys, key: string, head: SignedHead): boolean {
  const signature = head[party]
  return soundPoint(signature.slice(0, 64)) && ed25519.verify(hexToBytes(signature), statement(head, party), hexToBytes(key), { zip215: false })
}

function wellFormed(head: unknown, signatures: readonly (keyof Keys)[]): boolean {
  if (head === null || typeof head !== 'object') return false
  const fields = head as Record<string, unknown>
  return Object.keys(fields).length === 3 + signatures.length
    && fields.v === HEAD_VERSION
    && Number.isSafeInteger(fields.size) && (fields.size as number) > 0
    && hex(fields.head, 64)
    && signatures.every((party) => hex(fields[party], 128))
}

/** Compares a head with a log whose chain already checks out. */
function mismatch(log: readonly Entry[], { size, head }: AuditorHead): { fault: Fault; reason: string } | null {
  if (size > log.length) return { fault: 'truncated', reason: `it covers ${size} records and this log has ${log.length}` }
  if (log[size - 1]!.hash !== head) return { fault: 'rewritten', reason: `record ${size - 1} is not the one that was signed` }
  return null
}

function requireChain(log: readonly Entry[]): string {
  const chain = verify(log)
  if (!chain.ok) throw new Error(`Refusing to sign: record ${chain.seq} ${chain.reason}`)
  if (log.length === 0) throw new Error('Refusing to sign an empty log')
  return chain.head
}

/** The auditor signs the current head. Check the log against the last countersigned head first, with `verifySigned`. */
export function signHead(log: readonly Entry[], secretKey: Uint8Array): AuditorHead {
  const claim = { v: HEAD_VERSION, size: log.length, head: requireChain(log), auditor: '' }
  return { ...claim, auditor: bytesToHex(ed25519.sign(statement(claim, 'auditor'), secretKey)) }
}

/** The operator countersigns a head it finds in its own copy of the log, which may have grown since. */
export function countersign(half: AuditorHead, log: readonly Entry[], auditorKey: string, secretKey: Uint8Array): SignedHead {
  requireKey('auditor', auditorKey)
  if (bytesToHex(ed25519.getPublicKey(secretKey)) === auditorKey) throw new TypeError(SAME_KEY)
  requireChain(log)
  if (!wellFormed(half, ['auditor'])) throw new Error('Refusing to sign: not a head signed by the auditor alone')
  const head = { ...half, operator: '' }
  if (!signedBy('auditor', auditorKey, head)) throw new Error('Refusing to sign: the auditor signature does not match the auditor key')
  const found = mismatch(log, head)
  if (found) throw new Error(`Refusing to sign: ${found.reason}`)
  return { ...head, operator: bytesToHex(ed25519.sign(statement(head, 'operator'), secretKey)) }
}

/**
 * Checks the chain, then every signed head against it. Pass the last head you hold yourself: a file that lost its tail
 * may have lost the heads that covered it. Records after `covered` are chained but not signed.
 */
export function verifySigned(log: readonly Entry[], heads: readonly SignedHead[], keys: Keys): SignedVerdict {
  requireKey('auditor', keys.auditor)
  requireKey('operator', keys.operator)
  if (keys.auditor === keys.operator) throw new TypeError(SAME_KEY)

  const chain = verify(log)
  if (!chain.ok) return { ok: false, fault: 'chain', reason: `record ${chain.seq}: ${chain.reason}` }
  let covered = 0
  for (const [i, head] of heads.entries()) {
    const fail = (fault: Fault, reason: string): SignedVerdict => ({ ok: false, fault, reason: `signed head ${i}: ${reason}` })
    if (!wellFormed(head, ['auditor', 'operator'])) return fail('malformed', 'not a head signed by both parties')
    for (const party of ['auditor', 'operator'] as const) {
      if (!signedBy(party, keys[party], head)) return fail(party, `the ${party} signature does not match the ${party} key`)
    }
    const found = mismatch(log, head)
    if (found) return fail(found.fault, found.reason)
    covered = Math.max(covered, head.size)
  }
  if (covered === 0) return { ok: false, fault: 'unsigned', reason: 'no head signed by both parties' }
  return { ok: true, head: chain.head, covered }
}
