import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { type Auditor, COLS, findingsAt, isTravelling, type Rack, reading, ROWS, siteOf, type World } from '@open-co-audit/engine'
import { canRead } from './rules.ts'
import { sim, useSim } from './store.ts'
import { ALERT, calm, heat, INK, PARTY_INK } from './theme.ts'

const RACK = { w: 0.92, h: 2.1, d: 1.15 }
const HALL = { w: 17, d: 14.5, gap: 3.4 }
const ROW_Z = [-4.6, -1.6, 1.4, 4.4]
/** Where people walk between halls. */
const SPINE = 0

interface Spot { x: number; z: number }
const hallAt = (hall: number): Spot => ({
  x: (hall % 2 === 1 ? -1 : 1) * (HALL.w / 2 + HALL.gap / 2),
  z: (hall <= 2 ? -1 : 1) * (HALL.d / 2 + 0.5),
})
const rackAt = (rack: Pick<Rack, 'hall' | 'row' | 'col'>): Spot => {
  const hall = hallAt(rack.hall)
  return { x: hall.x + (rack.col - (COLS + 1) / 2) * 1.32, z: hall.z + ROW_Z[rack.row]! }
}

/** Matte solid, the look of an architect's model. */
const solid = (color: THREE.ColorRepresentation, opacity = 1) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, transparent: opacity < 1, opacity })

function textPlane(text: string, height: number, color = INK): THREE.Mesh {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const font = '600 64px "Archivo Variable", sans-serif'
  ctx.font = font
  canvas.width = Math.ceil(ctx.measureText(text).width) + 8
  canvas.height = 84
  ctx.font = font
  ctx.fillStyle = color
  ctx.fillText(text, 4, 62)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry((canvas.width / canvas.height) * height, height),
    new THREE.MeshBasicMaterial({ map, transparent: true }),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

/** Slots and vents of a rack front, drawn once and shared. */
function frontTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#20362d'
  ctx.fillRect(0, 0, 64, 128)
  for (let y = 5; y < 122; y += 9) {
    ctx.fillStyle = '#3c574b'
    ctx.fillRect(5, y, 54, 6)
    ctx.fillStyle = '#a9c4b4'
    ctx.fillRect(9, y + 2, 3, 2)
    ctx.fillRect(14, y + 2, 3, 2)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

function build(scene: THREE.Scene, world: World, facility: string) {
  const site = siteOf(facility)
  const { halls, racks } = world.facilities.find((f) => f.id === facility)!
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material, shadow = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    mesh.position.set(x, y, z)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  const write = (text: string, x: number, z: number, size: number, color?: string) => {
    const mesh = textPlane(text, size, color)
    mesh.position.set(x, 0.09, z)
    scene.add(mesh)
  }

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#dfe8e0', roughness: 1 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)
  const grid = new THREE.GridHelper(200, 100, '#b9c8bd', '#cdd9d0')
  grid.position.y = 0.01
  scene.add(grid)

  const floor = solid('#f2f6f0'), wall = solid('#fbfdfa'), steel = solid('#b7c6bc'), ink = solid('#20362d')
  const deep = halls > 2
  const plan = { w: HALL.w * 2 + HALL.gap + 2, back: -HALL.d - 1.5, front: deep ? HALL.d + 1.5 : 7 }
  const planDepth = plan.front - plan.back
  const planZ = (plan.front + plan.back) / 2
  box(plan.w, 0.12, planDepth, 0, 0.0, planZ, floor, false)
  // Two standing walls and two kerbs: open to the viewer, closed to the back.
  box(plan.w, 3.1, 0.3, 0, 1.55, plan.back, wall)
  box(0.3, 3.1, planDepth, -plan.w / 2, 1.55, planZ, wall)
  box(plan.w, 0.45, 0.3, 0, 0.22, plan.front, wall)
  box(0.3, 0.45, planDepth, plan.w / 2, 0.22, planZ, wall)

  for (let hall = 1; hall <= halls; hall++) {
    const { x, z } = hallAt(hall)
    const slab = box(HALL.w - 0.6, 0.05, HALL.d - 1.4, x, 0.06, z, solid('#e6eee6'), false)
    slab.receiveShadow = true
    write(`Hall ${hall}`, x - HALL.w / 2 + 2.1, z + HALL.d / 2 - 1.25, 1)
    for (let row = 0; row < ROWS; row++) {
      write('ABCD'[row]!, x - 6.6, z + ROW_Z[row]!, 0.8, '#5a6b60')
      const tray = box(COLS * 1.32 + 1, 0.07, 0.42, x, 2.75, z + ROW_Z[row]!, steel)
      tray.castShadow = false
      for (const side of [-1, 1]) box(0.06, 2.75, 0.06, x + side * (COLS * 0.66 + 0.4), 1.37, z + ROW_Z[row]!, steel)
    }
    for (let i = 0; i < 4; i++) {
      const cooler = box(1.7, 1.9, 0.7, x - 5 + i * 3.35, 0.98, z - HALL.d / 2 + 0.75, solid('#cfdbd2'))
      const fan = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), ink)
      fan.position.set(cooler.position.x, 1.15, cooler.position.z + 0.36)
      scene.add(fan)
    }
  }

  // Shared rooms sit where a hall is missing, or in front of the building when all four exist.
  const rooms: Spot = halls === 3 ? hallAt(4) : { x: 0, z: plan.front + 5.2 }
  const outside = halls !== 3
  if (outside) box(30, 0.12, 9.4, rooms.x, 0, rooms.z, floor, false)
  const storage: Spot = { x: rooms.x - (outside ? 9.5 : 4.4), z: rooms.z + 1.6 }
  for (let i = 0; i < 5; i++) {
    box(0.8, 1.7, 1.6, storage.x - 2.2 + i * 1.1, 0.9, storage.z - 2.4, solid('#c4cfe0'))
  }
  write('Shared storage', storage.x, storage.z + 1.6, 0.7)
  const enclave: Spot = { x: rooms.x + (outside ? 10.5 : 5.2), z: rooms.z - 1.4 }
  box(3.2, 2.2, 2.8, enclave.x, 1.1, enclave.z, ink)
  write('Key enclave, no auditor access', enclave.x - (outside ? 0.5 : 0.9), enclave.z + 2.3, 0.52)
  const desk: Spot = { x: rooms.x + (outside ? 0.5 : 0.5), z: rooms.z + 1.4 }
  for (const dx of [-1.7, 0, 1.7]) {
    box(1.3, 0.75, 0.7, desk.x + dx, 0.38, desk.z - 1.2, solid('#d9c9a8'))
    box(0.6, 0.42, 0.05, desk.x + dx, 0.98, desk.z - 1.35, ink)
  }
  write('Auditors\u2019 room', desk.x, desk.z + 1.9, 0.7)

  // The rest of the campus: as many blocks as buildings reported in operation.
  const block = solid('#edf3ec')
  const others = Math.max(0, site.buildings - 1)
  for (let i = 0; i < others; i++) {
    const x = ((i % 7) - 3) * 21
    const z = plan.back - 17 - Math.floor(i / 7) * 21
    box(16.5, 3.4, 13, x, 1.7, z, block)
    for (let c = 0; c < 12; c++) box(1.7, 0.7, 1.7, x - 6.6 + (c % 6) * 2.64, 3.75, z - 2.2 + Math.floor(c / 6) * 4.2, steel)
  }
  for (let i = 0; i < 7; i++) box(1.5, 1.6, 4.4, plan.w / 2 + 3.6, 0.8, plan.back + 3 + i * 3.6, solid('#cfdbd2'))
  write('Backup power', plan.w / 2 + 7.6, plan.back + 1.4, 0.9, '#5a6b60')

  const n = racks.length
  const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(RACK.w, RACK.h, RACK.d), solid('#ffffff'), n)
  const fronts = new THREE.InstancedMesh(new THREE.PlaneGeometry(RACK.w * 0.84, RACK.h * 0.9), new THREE.MeshStandardMaterial({ map: frontTexture(), roughness: 0.8 }), n)
  for (const mesh of [bodies, fronts]) {
    mesh.castShadow = mesh === bodies
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  const outline = (color: string) => {
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(RACK.w + 0.14, RACK.h + 0.14, RACK.d + 0.14)), new THREE.LineBasicMaterial({ color }))
    lines.visible = false
    scene.add(lines)
    return lines
  }
  return { bodies, fronts, picked: outline(INK), hovered: outline('#5a6b60'), storage, desk, plan }
}

interface Person { body: THREE.Group; path: Spot[]; goal: string; tag: HTMLElement | null }

function figure(color: string): THREE.Group {
  const group = new THREE.Group()
  const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.75, 4, 12), solid(color))
  coat.position.y = 0.72
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), solid('#e9d6bf'))
  head.position.y = 1.52
  // The head-mounted camera every person on site must wear.
  const camera = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.12), solid(INK))
  camera.position.set(0, 1.62, 0.17)
  group.add(coat, head, camera)
  group.traverse((o) => { o.castShadow = true })
  return group
}

const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

export default function Hall({ facility }: { facility: string }) {
  const host = useRef<HTMLDivElement>(null)
  const refresh = useRef<() => void>(() => {})
  useSim()
  useEffect(() => refresh.current())

  useEffect(() => {
    const el = host.current!
    const world = sim.world!
    const racks = world.facilities.find((f) => f.id === facility)!.racks
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    el.prepend(renderer.domElement)
    renderer.domElement.setAttribute('role', 'img')
    renderer.domElement.setAttribute('aria-label', 'Floor of the facility. The rack plan in the side panel holds the same racks as buttons.')

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#dfe8e0')
    scene.fog = new THREE.Fog('#dfe8e0', 95, 190)
    scene.add(new THREE.HemisphereLight('#ffffff', '#c7d6ca', 1.75))
    const sun = new THREE.DirectionalLight('#fffaf0', 2.1)
    sun.position.set(-26, 44, 22)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, far: 130 })
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.03
    scene.add(sun)

    const set = build(scene, world, facility)
    const camera = new THREE.PerspectiveCamera(26, 1, 1, 400)
    const centre = new THREE.Vector3(0, 0, (set.plan.front + set.plan.back) / 2 + 2)
    camera.position.copy(centre).add(new THREE.Vector3(38, 54, 64))
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.copy(centre)
    controls.enableDamping = !calm()
    controls.maxPolarAngle = 1.35
    controls.minDistance = 14
    controls.maxDistance = 130

    const resize = () => {
      const { width, height } = el.getBoundingClientRect()
      if (!width || !height) return
      renderer.setSize(width, height)
      camera.aspect = width / height
      // Keep the whole floor in frame on narrow screens.
      camera.fov = camera.aspect < 1 ? 42 : 26
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()

    const people = new Map<string, Person>()
    const staff = Array.from({ length: 5 }, (_, i) => {
      const body = figure('#8b9a90')
      const start = rackAt(racks[(i * 29) % racks.length]!)
      body.position.set(start.x, 0.08, start.z + 1.4)
      scene.add(body)
      return { body, path: [] as Spot[], wait: i * 1.7, i }
    })

    const matrix = new THREE.Matrix4()
    const colour = new THREE.Color()
    refresh.current = () => {
      const open = canRead(world, facility)
      const found = new Set(findingsAt(world, facility).map((f) => f.rack))
      racks.forEach((rack, i) => {
        const { x, z } = rackAt(rack)
        const gone = rack.state === 'destroyed'
        const pull = rack.state === 'isolated' ? 0.75 : 0
        const h = gone ? 0.12 : 1
        matrix.makeScale(1, h, 1).setPosition(x, 0.09 + (RACK.h * h) / 2, z + pull)
        set.bodies.setMatrixAt(i, matrix)
        matrix.makeScale(1, h, 1).setPosition(x, 0.09 + (RACK.h * h) / 2, z + pull + RACK.d / 2 + 0.012)
        set.fronts.setMatrixAt(i, matrix)
        const score = open ? reading(world, rack) : null
        const tint = found.has(rack.id) ? ALERT
          : rack.state === 'exempt' || gone ? '#33493f'
          : rack.state === 'imaging' ? '#9fc3ea'
          : rack.state === 'isolated' ? '#9a86d6'
          : score === null ? '#e3e9e3' : heat(score)
        set.bodies.setColorAt(i, colour.set(tint))
      })
      set.bodies.instanceMatrix.needsUpdate = set.fronts.instanceMatrix.needsUpdate = true
      if (set.bodies.instanceColor) set.bodies.instanceColor.needsUpdate = true
      const picked = racks.find((r) => r.id === sim.ui.rack)
      set.picked.visible = !!picked
      if (picked) set.picked.position.set(rackAt(picked).x, 0.09 + RACK.h / 2, rackAt(picked).z + (picked.state === 'isolated' ? 0.75 : 0))

      const present = world.auditors.filter((a) => a.at === facility && !a.removed && !isTravelling(world, a))
      for (const [id, person] of people) if (!present.some((a) => a.id === id)) {
        scene.remove(person.body)
        person.tag?.remove()
        people.delete(id)
      }
      present.forEach((a, i) => place(a, i))
    }

    const goalOf = (a: Auditor, i: number): { key: string; spot: Spot } => {
      if (a.task?.rack) {
        const rack = racks.find((r) => r.id === a.task!.rack)!
        const at = rackAt(rack)
        return { key: a.task.rack, spot: { x: at.x, z: at.z + 1.75 } }
      }
      if (a.task?.kind === 'storage') return { key: 'storage', spot: { x: set.storage.x + 0.4, z: set.storage.z - 0.6 } }
      return { key: `desk${a.task?.kind ?? ''}`, spot: { x: set.desk.x - 1.9 + (i % 5) * 0.95, z: set.desk.z - 0.3 + Math.floor(i / 5) * 0.9 } }
    }
    const route = (from: Spot, to: Spot): Spot[] => [{ x: SPINE, z: from.z }, { x: SPINE, z: to.z }, to]
    const place = (a: Auditor, i: number) => {
      const goal = goalOf(a, i)
      let person = people.get(a.id)
      if (!person) {
        const body = figure(PARTY_INK[a.party])
        body.position.set(goal.spot.x, 0.08, goal.spot.z)
        scene.add(body)
        const tag = document.createElement('span')
        tag.className = 'person-tag'
        tag.textContent = a.name
        el.append(tag)
        person = { body, path: [], goal: goal.key, tag }
        people.set(a.id, person)
      } else if (person.goal !== goal.key) {
        person.goal = goal.key
        person.path = route({ x: person.body.position.x, z: person.body.position.z }, goal.spot)
      }
    }
    const walk = (body: THREE.Group, path: Spot[], pace: number) => {
      let left = pace
      while (left > 0 && path.length) {
        const next = path[0]!
        const dx = next.x - body.position.x, dz = next.z - body.position.z
        const far = Math.hypot(dx, dz)
        if (far <= left) {
          body.position.set(next.x, 0.08, next.z)
          path.shift()
        } else {
          body.position.x += (dx / far) * left
          body.position.z += (dz / far) * left
          body.rotation.y = Math.atan2(dx, dz)
        }
        left -= far
      }
      if (!path.length) body.rotation.y = Math.PI
    }

    const ray = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    const pick = (event: PointerEvent): Rack | null => {
      const box = renderer.domElement.getBoundingClientRect()
      pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1)
      ray.setFromCamera(pointer, camera)
      const id = ray.intersectObject(set.bodies)[0]?.instanceId
      return id === undefined ? null : racks[id]!
    }
    let pressed = { x: 0, y: 0 }
    const down = (event: PointerEvent) => { pressed = { x: event.clientX, y: event.clientY } }
    const move = (event: PointerEvent) => {
      const rack = event.buttons ? null : pick(event)
      set.hovered.visible = !!rack
      if (rack) set.hovered.position.set(rackAt(rack).x, 0.09 + RACK.h / 2, rackAt(rack).z)
      renderer.domElement.style.cursor = rack ? 'pointer' : 'grab'
    }
    const up = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 5) return
      const rack = pick(event)
      if (rack) sim.set({ rack: rack.id, pane: 'detail' })
    }
    renderer.domElement.addEventListener('pointerdown', down)
    renderer.domElement.addEventListener('pointermove', move)
    renderer.domElement.addEventListener('pointerup', up)

    let frame = 0, then = performance.now()
    const at = new THREE.Vector3()
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - then) / 1000)
      then = now
      if (sim.speed) {
        const pace = dt * (calm() ? 1000 : 5 + sim.speed * 2.2)
        for (const person of people.values()) walk(person.body, person.path, pace)
        for (const s of staff) {
          if (s.path.length) walk(s.body, s.path, dt * (3 + sim.speed))
          else if ((s.wait -= dt * sim.speed) < 0) {
            s.wait = 5 + (hash(`${s.i}${world.tick}`) % 9)
            const to = rackAt(racks[hash(`${world.tick}:${s.i}`) % racks.length]!)
            s.path = route({ x: s.body.position.x, z: s.body.position.z }, { x: to.x, z: to.z + 1.4 })
          }
        }
      }
      controls.update()
      renderer.render(scene, camera)
      const { clientWidth, clientHeight } = el
      for (const { body, tag, goal } of people.values()) {
        if (!tag) continue
        // Names only for people at work: a full desk would print them on top of each other.
        const busy = goal !== 'desk'
        at.set(body.position.x, 2.3, body.position.z).project(camera)
        tag.style.opacity = busy ? '1' : '0'
        tag.style.transform = `translate(${((at.x + 1) / 2) * clientWidth}px, ${((1 - at.y) / 2) * clientHeight}px) translate(-50%, -100%)`
      }
      frame = requestAnimationFrame(loop)
    }
    refresh.current()
    frame = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.dispose()
      refresh.current = () => {}
      for (const { tag } of people.values()) tag?.remove()
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments)) return
        o.geometry.dispose()
        for (const m of [o.material].flat() as (THREE.Material & { map?: THREE.Texture })[]) {
          m.map?.dispose()
          m.dispose()
        }
      })
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [facility])

  return <div ref={host} className="hall" />
}
