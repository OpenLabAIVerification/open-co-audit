import type { Specialty, StrategyId, TaskKind, Terms } from './types.ts'

export const DEFAULT_TERMS: Terms = { days: 120, reimageDays: 14, auditors: 12, teardowns: 6, exemptShare: 1 }

export const TERM_RANGES: Record<Exclude<keyof Terms, 'days'>, { min: number; max: number; step: number }> = {
  reimageDays: { min: 7, max: 42, step: 7 },
  auditors: { min: 6, max: 24, step: 2 },
  teardowns: { min: 0, max: 12, step: 2 },
  exemptShare: { min: 0, max: 10, step: 1 },
}

/**
 * Every number the model runs on. All are judgement unless `basis` says otherwise:
 * none was measured, and several were tuned so the exercise is playable. Change one here and the engine, the app and the balance report follow.
 */
export const ASSUMPTIONS = {
  racksForRun: { value: 10, unit: 'racks', label: 'Simulated racks that finish a covert run in the time below', basis: 'judgement' },
  daysForRun: { value: 70, unit: 'days', label: 'Time those racks need without interruption', basis: 'paper: covert state must survive "for weeks or months"' },
  wipeLoss: { value: 0.15, unit: 'of progress', label: 'Progress lost when every covert rack is wiped once', basis: 'judgement; paper: "every re-image destroys whatever covert state lives on the affected nodes"' },
  honestReading: { value: 0.22, unit: 'score', label: 'Mean telemetry score of an honest rack', basis: 'judgement' },
  readingNoise: { value: 0.07, unit: 'score', label: 'Daily spread of the telemetry score', basis: 'judgement' },
  burstRate: { value: 0.0012, unit: 'per rack-day', label: 'Honest load that looks like training', basis: 'judgement' },
  alertAt: { value: 0.55, unit: 'score', label: 'Score that raises an alert', basis: 'judgement' },
  sightingRate: { value: 0.012, unit: 'per auditor', label: 'Chance that one on-site auditor sees one unescorted hardware or software change', basis: 'judgement' },
  insiderMute: { value: 0.7, unit: 'probability', label: 'Chance that a turned auditor buries an alert at their site', basis: 'judgement' },
  footageFindsInsider: { value: 0.45, unit: 'probability', label: 'Chance that one footage review exposes a turned auditor', basis: 'judgement' },
  storageScanHit: { value: 0.7, unit: 'probability', label: 'Chance that one storage scan finds hidden checkpoints', basis: 'judgement' },
  fatigueLoss: { value: 0.35, unit: 'of detection', label: 'Detection lost by a fully tired auditor', basis: 'judgement' },
  caseOdds1: { value: 0.35, unit: 'probability', label: 'Chance that a case with one finding is upheld', basis: 'judgement' },
  caseOdds2: { value: 0.75, unit: 'probability', label: 'Chance that a case with two findings is upheld. Three always hold', basis: 'judgement' },
} as const

export type AssumptionId = keyof typeof ASSUMPTIONS

export const TASKS: Record<TaskKind, { label: string; hours: number; rest: number; needsRack: boolean; specialty: Specialty; confidence: number; what: string }> = {
  process: { label: 'Check processes', hours: 2, rest: 2, needsRack: true, specialty: 'operations', confidence: 0, what: 'Compares running processes and binaries with the approved list. Software that hides from the kernel will pass.' },
  inspect: { label: 'Pull for inspection', hours: 12, rest: 18, needsRack: true, specialty: 'forensics', confidence: -0.15, what: 'Disconnects the rack and reads disks and memory offline. Catches hidden processes; often misses firmware.' },
  teardown: { label: 'Tear down', hours: 24, rest: 24, needsRack: true, specialty: 'firmware', confidence: -2, what: 'Destroys the rack to read firmware and boards. The surest check, limited by the treaty quota.' },
  reimage: { label: 'Order a re-image', hours: 2, rest: 2, needsRack: true, specialty: 'operations', confidence: 0, what: 'Wipes the rack to the approved image. Destroys covert state, and the evidence with it. Firmware survives.' },
  storage: { label: 'Scan shared storage', hours: 10, rest: 12, needsRack: false, specialty: 'storage', confidence: 0, what: 'Accounts for every volume and unallocated block in shared storage. Looks for hidden checkpoints.' },
  footage: { label: 'Review camera footage', hours: 8, rest: 12, needsRack: false, specialty: 'operations', confidence: 0, what: 'Reviews body and head-mounted camera recordings, your own auditors included.' },
}

export interface Strategy {
  name: string
  /** What the operator does. */
  how: string
  /** What in the paper answers it. */
  counter: string
  /** Added to the telemetry score of a covert rack. */
  signal: number
  survivesWipe: boolean
  keepsCheckpoints: boolean
  detect: Record<'process' | 'inspect' | 'teardown', number>
}

const visible = { process: 0.95, inspect: 0.97, teardown: 0.99 }

export const STRATEGIES: Record<StrategyId, Strategy> = {
  honest: { name: 'Honest operator', how: 'Runs only declared work. Every alert is noise.', counter: 'Restraint. A wrong accusation costs the treaty.', signal: 0, survivesWipe: false, keepsCheckpoints: false, detect: visible },
  slice: { name: 'Thin slice', how: 'Spreads an undeclared training run over a few racks at two sites and reinstalls after each wipe.', counter: 'Process allowlist, telemetry, rolling re-image.', signal: 0.17, survivesWipe: false, keepsCheckpoints: false, detect: visible },
  mask: { name: 'Hidden process', how: 'A kernel implant hides training from process monitors and flattens the telemetry.', counter: 'Random offline inspection of pulled machines.', signal: 0.07, survivesWipe: false, keepsCheckpoints: false, detect: { process: 0.05, inspect: 0.85, teardown: 0.99 } },
  firmware: { name: 'Firmware foothold', how: 'Lives in device firmware, so re-imaging the disk does not remove it.', counter: 'Destructive analysis and supply chain disclosure.', signal: 0.09, survivesWipe: true, keepsCheckpoints: false, detect: { process: 0.05, inspect: 0.3, teardown: 0.97 } },
  storage: { name: 'Hidden checkpoints', how: 'Keeps checkpoints in unaccounted space on shared storage, which is wiped less often.', counter: 'Storage inventory and hashing.', signal: 0.13, survivesWipe: false, keepsCheckpoints: true, detect: visible },
  insider: { name: 'Turned auditor', how: 'Pays one of the auditors to report clean checks and bury alerts at one site.', counter: 'Camera footage, rotation, second checks by someone else.', signal: 0.14, survivesWipe: false, keepsCheckpoints: false, detect: visible },
  share: { name: 'Exempted share', how: 'Gives up its private work and trains in the exempted racks, where no auditor may look and nothing is wiped.', counter: 'A small share, 1% for example. The paper argues that parties need it for private work, and could not run a model trained there on audited compute.', signal: 0, survivesWipe: true, keepsCheckpoints: false, detect: { process: 0, inspect: 0, teardown: 0 } },
}

/** The strategies an operator can play under these terms. */
export const strategiesUnder = (terms: Terms): StrategyId[] =>
  (Object.keys(STRATEGIES) as StrategyId[]).filter((id) => id !== 'share' || terms.exemptShare > 0)
