import { readFileSync } from 'node:fs'
import { verify } from './index.ts'

const file = process.argv[2]
if (!file) {
  console.error('Usage: pnpm verify-log <evidence.json>')
  process.exit(2)
}
const data = JSON.parse(readFileSync(file, 'utf8'))
const log = Array.isArray(data) ? data : data?.log
if (!Array.isArray(log)) {
  console.error('No evidence log in this file.')
  process.exit(2)
}
const verdict = verify(log)
if (verdict.ok) console.log(`Chain intact: ${log.length} records, head ${verdict.head}`)
else {
  console.error(`Chain broken at record ${verdict.seq}: ${verdict.reason}`)
  process.exit(1)
}
