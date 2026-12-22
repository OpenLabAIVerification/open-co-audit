/** mulberry32. The state lives in the world so a run replays from its seed. */
export function nextRandom(holder: { rng: number }): number {
  holder.rng = (holder.rng + 0x6d2b79f5) | 0
  return scramble(holder.rng)
}

function scramble(a: number): number {
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Stateless uniform draws, so reading telemetry never changes the run. */
export function uniformAt(seed: number, key: string, index: number, salt: number): number {
  let h = (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) | 0
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193)
  return scramble(h)
}

export function normalAt(seed: number, key: string, index: number): number {
  const u = Math.max(uniformAt(seed, key, index, 1), 1e-9)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * uniformAt(seed, key, index, 2))
}
