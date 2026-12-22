import type { Party } from '@open-co-audit/engine'

/** Canvas and WebGL read these; style.css holds the same values as custom properties. */
export const INK = '#12261f'
export const PAPER = '#e4ece5'
export const SHEET = '#f4f8f3'
export const ALERT = '#c4380f'
export const PARTY_INK: Record<Party, string> = { us: '#2447b8', cn: '#9c1f63' }

const HEAT: [number, [number, number, number]][] = [
  [0.1, [222, 232, 223]], [0.3, [205, 214, 186]], [0.42, [236, 188, 92]], [0.55, [214, 92, 34]], [0.75, [176, 38, 10]],
]
/** Telemetry score to colour: paper when quiet, vermilion at the alert line and above. */
export function heat(score: number): string {
  const s = Math.min(Math.max(score, HEAT[0]![0]), HEAT.at(-1)![0])
  const i = Math.max(1, HEAT.findIndex(([at]) => at >= s))
  const [a, from] = HEAT[i - 1]!
  const [b, to] = HEAT[i]!
  const t = (s - a) / (b - a)
  return `rgb(${from.map((c, k) => Math.round(c + (to[k]! - c) * t)).join(',')})`
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
