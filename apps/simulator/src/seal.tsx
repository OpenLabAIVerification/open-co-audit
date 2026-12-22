import { memo } from 'react'

const byte = (hash: string, i: number) => parseInt(hash.slice(i * 2, i * 2 + 2), 16)
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/**
 * Guilloche: the interlaced line work that guards banknotes and passports.
 * Each curve is drawn from bytes of the record's hash, so a changed record draws a different seal.
 */
export function rosette(hash: string, layer: number, inner: number, outer: number): [number, number][] {
  const lobes = 7 + (byte(hash, layer * 3) % 13)
  let turns = 2 + (byte(hash, layer * 3 + 1) % 4)
  while (gcd(lobes, turns) !== 1) turns++
  const phase = (byte(hash, layer * 3 + 2) / 255) * Math.PI * 2
  const mid = (inner + outer) / 2
  const amp = (outer - inner) / 2
  const steps = lobes * 26
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * Math.PI * 2 * turns
    const r = mid + amp * Math.sin((lobes / turns) * t + phase)
    return [r * Math.cos(t), r * Math.sin(t)]
  })
}

const toPath = (points: [number, number][]) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`

export const Seal = memo(function Seal({ hash, size, broken }: { hash: string; size: number; broken?: boolean }) {
  const layers = [toPath(rosette(hash, 0, 5, 19)), toPath(rosette(hash, 1, 12, 23))]
  const art = layers.map((d, i) => <path key={i} d={d} />)
  return (
    <svg className={broken ? 'seal seal-broken' : 'seal'} width={size} height={size} viewBox="-24 -24 48 48" aria-hidden="true">
      {broken ? (
        <>
          <g clipPath="inset(0 50% 0 0)" transform="translate(-1.5 -2)">{art}</g>
          <g clipPath="inset(0 0 0 50%)" transform="translate(1.5 2.5)">{art}</g>
        </>
      ) : art}
    </svg>
  )
})

export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg className="mark" width={size * 1.5} height={size} viewBox="0 0 48 32" fill="none" strokeWidth="3.6" strokeLinecap="round" aria-hidden="true">
      <path d="M24.6 8.4A12 12 0 1 0 24.6 23.6" stroke="var(--us)" />
      <path d="M23.4 23.6A12 12 0 1 0 23.4 8.4" stroke="var(--cn)" />
      <circle cx="14" cy="16" r="3.1" fill="var(--cn)" />
      <circle cx="34" cy="16" r="3.1" fill="var(--us)" />
    </svg>
  )
}
