export type Party = 'us' | 'cn'
export type Seat = 'audit' | 'evade' | 'watch'
export type StrategyId = 'honest' | 'slice' | 'mask' | 'firmware' | 'storage' | 'insider' | 'share'
export type Specialty = 'operations' | 'forensics' | 'firmware' | 'storage'
export type TaskKind = 'process' | 'inspect' | 'teardown' | 'reimage' | 'storage' | 'footage'

/** Public facts about a real site. See facilities.ts for the source. */
export interface Site {
  id: string
  party: Party
  place: string
  region: string
  /** Town-level position. Never add street addresses. */
  lon: number
  lat: number
  dataset: string
  owner: string
  ownerConfidence: 'confident' | 'likely' | 'speculative'
  powerMW: number
  h100e: number
  buildings: number
  chips: string
}

export interface Terms {
  days: number
  reimageDays: number
  auditors: number
  teardowns: number
  /** Percent of each site's racks that the treaty leaves to private work, closed to auditors. */
  exemptShare: number
}

export type RackState = 'serving' | 'imaging' | 'isolated' | 'destroyed' | 'exempt'

/** One simulated rack. It stands for a slice of the hall, not for a real rack. */
export interface Rack {
  id: string
  facility: string
  label: string
  hall: number
  row: number
  col: number
  state: RackState
  imagedAt: number
  nextImage: number
  busyUntil: number
  checkedAt: number
  alertedAt: number
  /** Ground truth. Never show it to the auditing side before the debrief. */
  covert: boolean
  wanted: boolean
  stageAt: number
}

export interface Facility {
  id: string
  party: Party
  halls: number
  racks: Rack[]
  /** On-site auditors check open alerts without being told to. */
  standing: boolean
  scannedAt: number
  footageAt: number
  /** Ground truth: covert checkpoints on shared storage. */
  stash: boolean
}

export interface Task {
  kind: TaskKind
  rack: string | null
  start: number
  end: number
}

export interface Auditor {
  id: string
  party: Party
  name: string
  specialty: Specialty
  /** Facility id, or 'home'. While travelling, the destination. */
  at: string
  from: string
  departed: number
  arrives: number
  task: Task | null
  restUntil: number
  fatigue: number
  removed: boolean
  /** Ground truth: works for the operator. */
  turned: boolean
}

export interface Alert {
  id: number
  at: number
  facility: string
  rack: string | null
  kind: 'telemetry' | 'staff'
  text: string
  open: boolean
}

export interface Finding {
  id: number
  at: number
  facility: string
  rack: string | null
  auditor: string
  text: string
  contested: boolean
}

export type Outcome = 'breach-proven' | 'run-completed' | 'treaty-collapsed' | 'horizon'

export type Action =
  | { type: 'assign'; auditor: string; to: string }
  | { type: 'task'; auditor: string; kind: TaskKind; rack?: string }
  | { type: 'standing'; facility: string; on: boolean }
  | { type: 'case'; facility: string }
  | { type: 'stage'; rack: string }
  | { type: 'withdraw'; rack: string }
  | { type: 'training'; on: boolean }

export type Result = { ok: true } | { ok: false; reason: string }
