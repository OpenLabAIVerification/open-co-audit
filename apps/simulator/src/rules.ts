import {
  type Auditor, type Facility, isFree, isTravelling, onSite, type Party, siteOf, type TaskKind, taskHours, TASKS, type World,
} from '@open-co-audit/engine'
import type { Body } from '@open-co-audit/evidence'
import { sim } from './store.ts'

/** Live readings stay inside a facility: the reporting channel is too narrow to stream them out. */
export function canRead(world: World, facility: string): boolean {
  const me = sim.me
  return me === null || siteOf(facility).party === me || onSite(world, facility).some((a) => a.party === me)
}

export function statusOf(world: World, a: Auditor): string {
  if (a.removed) return 'Removed'
  if (isTravelling(world, a)) return `To ${a.at === 'home' ? 'home' : siteOf(a.at).place}, ${a.arrives - world.tick} h`
  if (a.at === 'home') return a.fatigue > 0.1 ? 'Home, resting' : 'Home, ready'
  const place = siteOf(a.at).place
  if (a.task) return `${place}: ${TASKS[a.task.kind].label.toLowerCase()}${a.task.rack ? ` ${a.task.rack.split(':')[1]}` : ''}, ${a.task.end - world.tick} h`
  if (a.restUntil > world.tick) return `${place}, off shift ${a.restUntil - world.tick} h`
  return `${place}, ready`
}

/** The quickest free auditor on site for a task, or why there is none. */
export function handFor(world: World, facility: Facility, kind: TaskKind, me: Party): { auditor: Auditor; hours: number } | string {
  const here = onSite(world, facility.id).filter((a) => a.party === me)
  if (here.length === 0) return 'No auditor on site'
  const free = here.filter((a) => isFree(world, a))
  if (free.length === 0) {
    const wait = Math.min(...here.map((a) => (a.task ? a.task.end - world.tick : a.restUntil - world.tick)))
    return `Everyone is busy for ${Math.max(1, wait)} h`
  }
  if (kind === 'teardown' && world.teardownsLeft < 1) return 'Quota spent'
  const auditor = free.reduce((a, b) => (taskHours(b, kind) + b.fatigue < taskHours(a, kind) + a.fatigue ? b : a))
  return { auditor, hours: taskHours(auditor, kind) }
}

const place = (id: unknown) => (typeof id === 'string' && id !== 'home' ? siteOf(id).place : 'home')

/** One record of the evidence log as a sentence. */
export function describe(body: Body): string {
  switch (body.kind) {
    case 'treaty': return 'The treaty entered into force'
    case 'arrival': return `${body.auditor} arrived: ${place(body.at)}`
    case 'alert': return `Alert at ${place(body.facility)}, ${body.rack}`
    case 'check': return `${body.auditor}, ${place(body.facility)}${body.rack ? ` ${body.rack}` : ''}: ${body.result}`
    case 'reimage': return `${body.racks} racks re-imaged, ${body.party === 'us' ? 'United States' : 'China'}`
    case 'case': return `Case against ${place(body.facility)} ${body.upheld ? 'upheld' : 'dismissed'}`
    case 'end': return 'The exercise closed'
    default: return String(body.kind)
  }
}
export const weight = (body: Body): 'finding' | 'alert' | 'plain' =>
  (body.kind === 'check' && body.result !== 'clean' && body.result !== 'wiped') || body.kind === 'case' ? 'finding' : body.kind === 'alert' ? 'alert' : 'plain'
