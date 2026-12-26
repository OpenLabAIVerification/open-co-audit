import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { type Keys, type SignedHead, verifySigned } from './heads.ts'
import { type Entry, parse, verify } from './index.ts'

const USAGE = 'Usage: pnpm verify-log <evidence.json> [--auditor <public key> --operator <public key> [--head <signed-head.json>]]'

/** 1: the evidence fails. 2: it could not be checked. */
function stop(code: 1 | 2, message: string): never {
  console.error(message)
  process.exit(code)
}

function attempt<T>(run: () => T, hint = ''): T {
  try {
    return run()
  } catch (error) {
    return stop(2, `${error instanceof Error ? error.message : error}${hint}`)
  }
}

/** Refuses bytes that are not UTF-8. A lenient decoder would swap them for a character nobody wrote. */
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const read = (file: string): any => attempt(() => parse(decoder.decode(readFileSync(file))))

const { values, positionals } = attempt(() => parseArgs({
  allowPositionals: true,
  options: { auditor: { type: 'string' }, operator: { type: 'string' }, head: { type: 'string' } },
}), `\n${USAGE}`)
const [file] = positionals
const { auditor, operator } = values
if (!file || positionals.length > 1) stop(2, USAGE)
// An empty key is still a key someone meant to give. It must fail, not switch the check off.
const keys: Keys | null = auditor !== undefined && operator !== undefined ? { auditor, operator } : null
if (!keys && Object.keys(values).length > 0) stop(2, USAGE)

const data = read(file)
const log: Entry[] = Array.isArray(data) ? data : data?.log
if (!Array.isArray(log)) stop(2, 'No evidence log in this file.')
const heads: SignedHead[] = data.heads ?? []
if (!Array.isArray(heads)) stop(2, 'The signed heads in this file are not a list.')
if (heads.length > 0 && !keys) stop(2, 'This file carries signed heads. Pass the public keys you trust with --auditor and --operator.')

const chain = verify(log)
if (!chain.ok) stop(1, `Chain broken at record ${chain.seq}: ${chain.reason}`)
console.log(`Chain intact: ${log.length} records, head ${chain.head}`)

if (!keys) console.log('No signature checked. Whoever held the whole log could have rebuilt it or cut its tail.')
else {
  const held = values.head === undefined ? [] : [read(values.head)]
  const verdict = attempt(() => verifySigned(log, [...heads, ...held], keys))
  if (!verdict.ok) stop(1, `Signatures fail (${verdict.fault}): ${verdict.reason}`)
  console.log(`Both parties signed the first ${verdict.covered} records. Later records, not signed: ${log.length - verdict.covered}`)
  if (held.length === 0) console.log('Compared only with the heads in this file. To detect a cut tail, pass the last signed head you hold with --head.')
}
