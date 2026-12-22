import { useSyncExternalStore } from 'react'
import {
  act, type Action, createWorld, type Party, type Setup, siteOf, step, type World,
} from '@open-co-audit/engine'

export const SPEEDS = [1, 4, 12] as const
const TICKS_PER_SECOND = 4

export interface Ui {
  facility: string | null
  rack: string | null
  /** Inside the facility rather than on the map. */
  inside: boolean
  pane: 'auditors' | 'sites' | 'detail'
  /** Sequence number of a record the player altered on their copy of the log. */
  altered: number | null
  debrief: boolean
}

const blankUi: Ui = { facility: null, rack: null, inside: false, pane: 'sites', altered: null, debrief: false }

export interface Notice { text: string; tone: 'info' | 'alert' | 'finding' | 'error'; facility?: string; rack?: string | null }

class Sim {
  world: World | null = null
  speed = 0
  lastSpeed = 1
  /** Part of the current hour already elapsed, for smooth travel. */
  fraction = 0
  ui: Ui = blankUi
  notice: Notice | null = null
  private version = 0
  private listeners = new Set<() => void>()
  private frame = 0
  private then = 0
  private painted = 0

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  snapshot = () => this.version
  private emit() {
    this.version++
    for (const listener of this.listeners) listener()
  }

  get time() { return (this.world?.tick ?? 0) + this.fraction }
  /** The side the player gives orders for. Nobody in `watch`. */
  get me(): Party | null {
    const setup = this.world?.setup
    return !setup || setup.seat === 'watch' ? null : setup.party
  }

  start(setup: Setup) {
    this.world = createWorld(setup)
    this.ui = blankUi
    this.notice = {
      tone: 'info',
      text: {
        audit: 'Your auditors are at home. Deploy them, then follow the alerts.',
        evade: 'Open one of your sites, walk the floor and place training on a rack.',
        watch: 'Both sides are scripted. Open any site to walk its floor.',
      }[setup.seat],
    }
    this.fraction = 0
    this.setSpeed(1)
  }

  leave() {
    this.setSpeed(0)
    this.world = null
    this.ui = blankUi
    this.notice = null
    this.emit()
  }

  set(ui: Partial<Ui>) {
    this.ui = { ...this.ui, ...ui }
    this.emit()
  }

  setSpeed(speed: number) {
    if (speed) this.lastSpeed = speed
    this.speed = this.world?.outcome ? 0 : speed
    cancelAnimationFrame(this.frame)
    if (this.speed) {
      this.then = performance.now()
      this.frame = requestAnimationFrame(this.loop)
    }
    this.emit()
  }

  toggle = () => this.setSpeed(this.speed ? 0 : this.lastSpeed)

  say(notice: Notice | null) {
    this.notice = notice
    this.emit()
  }

  do(action: Action): boolean {
    if (!this.world || !this.me) return false
    const result = act(this.world, this.me, action)
    if (!result.ok) this.say({ text: result.reason, tone: 'error' })
    if (this.world.outcome) this.finish()
    this.emit()
    return result.ok
  }

  private finish() {
    this.setSpeed(0)
    this.ui = { ...this.ui, debrief: true }
  }

  private loop = (now: number) => {
    const world = this.world
    if (!world) return
    // A background tab must not wake up to a week of simulated time at once.
    const elapsed = Math.min(now - this.then, 250)
    this.then = now
    this.fraction += (elapsed / 1000) * TICKS_PER_SECOND * this.speed
    let stop = false
    while (this.fraction >= 1 && !stop) {
      this.fraction--
      const { length: alerts } = world.alerts
      const { length: findings } = world.findings
      step(world)
      stop = this.announce(world, alerts, findings) || world.outcome !== null
    }
    if (world.outcome) this.finish()
    else if (stop) this.setSpeed(0)
    else this.frame = requestAnimationFrame(this.loop)
    if (now - this.painted > 90 || stop) {
      this.painted = now
      this.emit()
    }
  }

  /** Reports news. Returns true when it deserves a pause. */
  private announce(world: World, alerts: number, findings: number): boolean {
    const mine = (facility: string) => this.me === null || (world.setup.seat === 'audit') === (siteOf(facility).party !== this.me)
    const finding = world.findings.slice(findings).find((f) => mine(f.facility))
    if (finding) {
      this.notice = { text: `Finding at ${siteOf(finding.facility).place}: ${finding.text}`, tone: 'finding', facility: finding.facility, rack: finding.rack }
      return this.me !== null
    }
    const alert = world.alerts.slice(alerts).find((a) => mine(a.facility))
    if (alert) this.notice = { text: `${siteOf(alert.facility).place}: ${alert.text}`, tone: 'alert', facility: alert.facility, rack: alert.rack }
    return false
  }
}

export const sim = new Sim()

/** Re-renders the caller whenever the simulation moves or the selection changes. */
export function useSim(): Sim {
  useSyncExternalStore(sim.subscribe, sim.snapshot)
  return sim
}
