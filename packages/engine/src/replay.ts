import { type Body, GENESIS, hashEntry } from '@open-co-audit/evidence'
import { MODEL, STRATEGIES, TASKS, TERM_RANGES } from './params.ts'
import type { Action, Move, Outcome, Party, Result, StrategyId, Terms } from './types.ts'
import { act, createWorld, type Setup, step, type World } from './world.ts'

const IDS = Object.keys(STRATEGIES) as StrategyId[]
/** The longest exercise a file or a link may ask for. A replay runs every hour of it. */
const MAX_DAYS = 365
const MAX_SEED = 2 ** 32 - 1
const OTHER_RULES = 'This exercise was saved under other rules, and cannot be continued under these.'
const OUTCOMES: Record<Outcome, true> = { 'breach-proven': true, 'run-completed': true, 'treaty-collapsed': true, horizon: true }

/** What a link carries. Without a strategy the seed deals it, so that the link does not give it away. */
export type Deal = Pick<Setup, 'seed' | 'seat' | 'party' | 'terms'> & { strategy?: StrategyId }

/** An exercise as a file: the deal, the player's orders, and where they led. */
export interface Exercise {
  format: 'open-co-audit/exercise'
  v: 1
  /** The rules and numbers it was played under. See MODEL in params.ts. */
  model: number
  simulated: true
  deal: Deal
  moves: Move[]
  reached: Mark
}

/** Where an exercise stands, so that a changed file or a replay that went elsewhere is noticed. */
type Mark = Pick<World, 'tick' | 'outcome'> & {
  /** Hash of the newest evidence record. */
  head: string
  /** Hash over the deal, the orders, the dice, and what the evidence does not show. Covert progress itself would tell an inspector too much. */
  state: string
}

function markOf({ tick, outcome, setup, moves, rng, progress, confidence, log }: World): Mark {
  const head = log.at(-1)?.hash ?? GENESIS
  // Through JSON, which drops the fields an order leaves undefined: a file does not hold them either.
  const played = JSON.parse(JSON.stringify({ deal: dealOf(setup), moves })) as Body
  const body = { ...played, rng, progress: String(progress), confidence: String(confidence) }
  return { tick, outcome, head, state: hashEntry({ v: 1, seq: log.length, at: tick, body, prev: head }) }
}

/** The strategy an operator gets when nobody picks one. */
export const dealt = (seed: number): StrategyId => IDS[seed % IDS.length]!

/** The nearest seed below that deals this strategy, or just above it. A deal made with it need not name the strategy. */
export function seedDealing(strategy: StrategyId, seed: number): number {
  const near = seed - (seed % IDS.length) + IDS.indexOf(strategy)
  return near > MAX_SEED ? near - IDS.length : near
}

/** The side the player gives orders for. Nobody in `watch`. */
export const playerOf = ({ seat, party }: Setup): Party | null => (seat === 'watch' ? null : party)

/** An order from the player, a person or an agent. Kept with its hour, so that the exercise can be replayed. */
export function order(world: World, action: Action): Result {
  const by = playerOf(world.setup)
  if (!by) return { ok: false, reason: 'Nobody gives orders from this seat.' }
  const result = act(world, by, action)
  if (result.ok) world.moves.push({ at: world.tick, action: { ...action } })
  return result
}

function dealOf({ seed, seat, party, terms, strategy }: Setup): Deal {
  const { days, reimageDays, auditors, teardowns } = terms
  const deal = { seed, seat, party, terms: { days, reimageDays, auditors, teardowns } }
  return seat !== 'evade' && strategy === dealt(seed) ? deal : { ...deal, strategy }
}

export const setupOf = (deal: Deal): Setup => ({ ...deal, terms: { ...deal.terms }, strategy: deal.strategy ?? dealt(deal.seed) })

export function saveExercise(world: World): Exercise {
  const { mirror = true, record = true } = world.setup
  if (!mirror || !record) throw new Error('Only an exercise with both audits and an evidence log can be saved.')
  const deal = readDeal(dealOf(world.setup))
  if (!deal) throw new Error('This deal is outside what a saved exercise can hold.')
  return { format: 'open-co-audit/exercise', v: 1, model: MODEL, simulated: true, deal, moves: structuredClone(world.moves), reached: markOf(world) }
}

/** Plays a saved exercise again, up to the hour it was saved. Throws, in words for the player, if it does not lead there. */
export function replay({ model, deal, moves, reached }: Exercise): World {
  if (model !== MODEL) throw new Error(OTHER_RULES)
  const world = createWorld(setupOf(deal))
  const until = (tick: number) => { while (world.tick < tick && !world.outcome) step(world) }
  const same = moves.every(({ at, action }) => {
    until(at)
    return world.tick === at && order(world, action).ok
  })
  if (same) until(reached.tick)
  const mark = markOf(world)
  if (!same || (Object.keys(mark) as (keyof Mark)[]).some((key) => mark[key] !== reached[key])) {
    throw new Error('This exercise does not replay to the same evidence. The file or the model has changed since it was saved.')
  }
  return world
}

type Fields = Record<string, unknown>
const isObject = (value: unknown): value is Fields => value !== null && typeof value === 'object' && !Array.isArray(value)
const isWhole = (value: unknown, min: number, max: number): value is number => Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max

function isTerms(value: unknown): value is Terms {
  return isObject(value) && isWhole(value.days, 1, MAX_DAYS) && Object.entries(TERM_RANGES).every(([key, { min, max }]) => isWhole(value[key], min, max))
}

function readDeal(value: unknown): Deal | null {
  if (!isObject(value)) return null
  const { seed, seat, party, terms, strategy } = value as Partial<Deal>
  if (!isWhole(seed, 0, MAX_SEED) || !isTerms(terms)) return null
  if (seat !== 'audit' && seat !== 'evade' && seat !== 'watch') return null
  if (party !== 'us' && party !== 'cn') return null
  if (strategy !== undefined && !IDS.includes(strategy)) return null
  // A player who hides a run has chosen how, and an honest operator hides none.
  if (seat === 'evade' && (strategy === undefined || strategy === 'honest')) return null
  const { days, reimageDays, auditors, teardowns } = terms
  return { seed, seat, party, terms: { days, reimageDays, auditors, teardowns }, ...(strategy && { strategy }) }
}

function isAction(value: unknown): value is Action {
  if (!isObject(value)) return false
  const text = (...keys: string[]) => keys.every((key) => typeof value[key] === 'string')
  switch (value.type) {
    case 'assign': return text('auditor', 'to')
    case 'task': return text('auditor', 'kind') && Object.hasOwn(TASKS, value.kind as string) && (value.rack === undefined || text('rack'))
    case 'standing': return text('facility') && typeof value.on === 'boolean'
    case 'case': return text('facility')
    case 'stage':
    case 'withdraw': return text('rack')
    case 'training': return typeof value.on === 'boolean'
    default: return false
  }
}

function isMark(value: unknown, days: number): value is Mark {
  if (!isObject(value) || !isWhole(value.tick, 0, days * 24)) return false
  const { outcome, head, state } = value
  return (outcome === null || (typeof outcome === 'string' && Object.hasOwn(OUTCOMES, outcome)))
    && [head, state].every((hash) => typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash))
}

/** Checks the shape of a file, not where it leads: that is for `replay`. Throws in words for the player. */
export function readExercise(text: string): Exercise {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch { /* Refused below. */ }
  if (!isObject(value) || value.format !== 'open-co-audit/exercise') throw new Error('This file is not a saved exercise.')
  if (value.v !== 1 || value.model !== MODEL) throw new Error(OTHER_RULES)
  const deal = readDeal(value.deal)
  const { moves, reached } = value
  if (!deal || !Array.isArray(moves) || !isMark(reached, deal.terms.days)
    || !moves.every((move) => isObject(move) && isWhole(move.at, 0, reached.tick) && isAction(move.action))) {
    throw new Error('This saved exercise is damaged.')
  }
  return { format: 'open-co-audit/exercise', v: 1, model: MODEL, simulated: true, deal, moves, reached }
}

/** The deal as text for the end of an address. It holds no orders. */
export function writeLink(setup: Setup): string {
  const { terms, ...rest } = dealOf(setup)
  return new URLSearchParams(Object.entries({ ...rest, ...terms }).map(([key, value]) => [key, String(value)])).toString()
}

export function readLink(text: string): Deal | null {
  const fields: Fields = Object.fromEntries(new URLSearchParams(text))
  const number = (key: string) => (/^\d+$/.test(String(fields[key])) ? Number(fields[key]) : null)
  return readDeal({
    ...fields, seed: number('seed'),
    terms: { days: number('days'), reimageDays: number('reimageDays'), auditors: number('auditors'), teardowns: number('teardowns') },
  })
}
