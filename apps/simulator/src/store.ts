import { useSyncExternalStore } from 'react'
import {
  type Action, createWorld, dayOf, type Deal, type Exercise, order, type Party, playerOf, readLink, replay, saveExercise, type Setup, siteOf, step, type World,
} from '@open-co-audit/engine'
import { keep } from './kept.ts'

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

export const UNREADABLE = 'This link holds no deal that this version can open.'

export interface Notice { text: string; tone: 'info' | 'alert' | 'finding' | 'error'; facility?: string; rack?: string | null }

class Sim {
  world: World | null = null
  speed = 0
  lastSpeed = 1
  /** Part of the current hour already elapsed, for smooth travel. */
  fraction = 0
  ui: Ui = blankUi
  notice: Notice | null = null
  /** The deal a link brought, until the player starts something. `unreadable` when the link holds none. */
  offer: Deal | 'unreadable' | null = null
  /** Whether the browser lets the page keep the exercise. */
  keeps = true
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
  get me(): Party | null { return this.world && playerOf(this.world.setup) }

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
    this.closeOffer()
    this.keep(true)
    this.setSpeed(1)
  }

  /** Goes on with a saved exercise, paused. Throws, in words for the player, if it does not replay. */
  resume(exercise: Exercise) {
    const world = replay(exercise)
    this.world = world
    this.ui = { ...blankUi, debrief: world.outcome !== null }
    this.notice = world.outcome ? null : { tone: 'info', text: `Day ${dayOf(world.tick)}, as you left it. The clock is paused.` }
    this.fraction = 0
    this.closeOffer()
    this.keep(true)
    this.setSpeed(0)
  }

  /** Reads the deal in the page's address. */
  readAddress = () => {
    const text = location.hash.slice(1)
    if (!text) return
    const deal = readLink(text)
    if (this.world && !(deal && this.leave())) {
      this.closeOffer()
      if (!deal) this.say({ text: UNREADABLE, tone: 'error' })
      return
    }
    this.offer = deal ?? 'unreadable'
    this.emit()
  }

  /** The offer is taken or passed over, so a reload must not bring it back. */
  private closeOffer() {
    this.offer = null
    if (location.hash) history.replaceState(null, '', location.pathname + location.search)
  }

  /** Keeps the exercise in this browser. Orders, pauses and leaving the page call it; the hours between replay by themselves. */
  keep(anew = false) {
    if (this.world) this.keeps = keep(saveExercise(this.world), anew)
  }

  /** Back to the start page. Asks first when that would lose an unfinished exercise, and returns false if the player stays. */
  leave(): boolean {
    this.keep()
    if (this.world && !this.keeps && !this.world.outcome && !confirm('Leave this exercise? This browser does not keep it.')) return false
    this.setSpeed(0)
    this.world = null
    this.ui = blankUi
    this.notice = null
    this.emit()
    return true
  }

  set(ui: Partial<Ui>) {
    this.ui = { ...this.ui, ...ui }
    this.emit()
  }

  setSpeed(speed: number) {
    if (speed) this.lastSpeed = speed
    this.speed = this.world?.outcome ? 0 : speed
    this.keep()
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
    const result = order(this.world, action)
    if (!result.ok) this.say({ text: result.reason, tone: 'error' })
    if (this.world.outcome) this.finish()
    else if (result.ok) this.keep()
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
