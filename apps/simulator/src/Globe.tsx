import { geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo'
import { useEffect, useRef } from 'react'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import coarse from 'world-atlas/countries-110m.json'
import { GENESIS } from '@open-co-audit/evidence'
import { findingsAt, isTravelling, kilometres, onSite, PARTIES, type Party, placeOf, type Site, SITES, siteOf } from '@open-co-audit/engine'
import { sim, useSim } from './store.ts'
import { ALERT, calm, INK, PAPER, PARTY_INK, SHEET } from './theme.ts'

type Atlas = Topology<{ countries: GeometryCollection; land: GeometryCollection }>
interface Shapes { land: GeoPermissibleObjects; us: GeoPermissibleObjects; cn: GeoPermissibleObjects }
const shapesOf = (json: unknown): Shapes => {
  const atlas = json as Atlas
  const country = (id: string) => feature(atlas, atlas.objects.countries.geometries.find((g) => g.id === id)!)
  return { land: feature(atlas, atlas.objects.land), us: country('840'), cn: country('156') }
}
const COARSE = shapesOf(coarse)
const GRATICULE = geoGraticule10()
const MAX_ZOOM = 18

interface Label { text: string; x: number; y: number; rank: number; colour: string }
interface Marker { x: number; y: number; r: number; sites: Site[] }

export function Globe() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const dirty = useRef(true)
  const fly = useRef<(lon: number, lat: number, zoom?: number) => void>(() => {})
  const { ui } = useSim()
  dirty.current = true

  useEffect(() => {
    if (ui.facility) {
      const site = siteOf(ui.facility)
      // Close enough that the nearest other site has its own marker.
      const gap = Math.min(...SITES.filter((s) => s !== site).map((s) => kilometres(s, site)))
      fly.current(site.lon, site.lat, Math.min(13, Math.max(3.2, 830 / gap)))
    }
  }, [ui.facility])

  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')!
    // Looking down on the Bering Strait: the one side of the globe that shows both parties.
    const view = { lon: -170, lat: 56, zoom: 1 }
    let target: typeof view | null = null
    let width = 0, height = 0, frame = 0
    let fine: Shapes | null = null
    let markers: Marker[] = []
    let hover: Marker | null = null
    let halo = { key: '', path: new Path2D() }
    const projection = geoOrthographic().clipAngle(90).precision(0.4)
    const path = geoPath(projection, ctx)

    const resize = () => {
      const box = el.getBoundingClientRect()
      width = box.width
      height = box.height
      const dpr = Math.min(devicePixelRatio, 2)
      el.width = width * dpr
      el.height = height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      dirty.current = true
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()

    const zoomTo = (zoom: number) => {
      view.zoom = Math.min(MAX_ZOOM, Math.max(0.8, zoom))
      if (view.zoom > 2 && !fine) {
        fine = COARSE
        import('world-atlas/countries-50m.json').then((json) => { fine = shapesOf(json.default); dirty.current = true })
      }
      dirty.current = true
    }
    fly.current = (lon, lat, zoom = view.zoom) => {
      if (calm()) {
        Object.assign(view, { lon, lat })
        zoomTo(Math.max(zoom, view.zoom))
      } else target = { lon, lat, zoom: Math.max(zoom, view.zoom) }
    }

    /** Engraved land: parallels cut to the coastline, closer together as you zoom. */
    const hatch = (shape: GeoPermissibleObjects, colour: string, weight: number) => {
      ctx.save()
      ctx.beginPath()
      path(shape)
      ctx.clip()
      const gap = 1.3 / Math.max(1, view.zoom * 0.8)
      const reach = Math.min(90, (Math.hypot(width, height) / 2 / projection.scale()) * 60 + 4)
      const low = Math.max(-84, view.lat - (view.zoom > 1.6 ? reach : 180))
      const high = Math.min(84, view.lat + (view.zoom > 1.6 ? reach : 180))
      const span = view.zoom > 1.6 ? Math.min(180, reach / Math.cos((view.lat * Math.PI) / 180) + 8) : 180
      ctx.beginPath()
      for (let lat = Math.ceil(low / gap) * gap; lat <= high; lat += gap) {
        const coordinates: [number, number][] = []
        for (let i = 0; i <= 48; i++) coordinates.push([view.lon - span + (i / 48) * span * 2, lat])
        path({ type: 'LineString', coordinates })
      }
      ctx.strokeStyle = colour
      ctx.lineWidth = weight
      ctx.stroke()
      ctx.restore()
    }

    const visible = (lon: number, lat: number) => geoDistance([lon, lat], [view.lon, view.lat]) < Math.PI / 2 - 0.02

    /** A flight path lifted off the surface. Points behind the globe are skipped. */
    const lifted = (from: { lon: number; lat: number }, to: { lon: number; lat: number }) => {
      const at = geoInterpolate([from.lon, from.lat], [to.lon, to.lat])
      const length = geoDistance([from.lon, from.lat], [to.lon, to.lat])
      return (t: number): [number, number] | null => {
        const point = at(t)
        const [px, py] = projection(point)!
        const x = (px - width / 2) / projection.scale(), y = (py - height / 2) / projection.scale()
        const lift = 1 + Math.sin(Math.PI * t) * Math.min(0.32, length * 0.16)
        const behind = geoDistance(point, [view.lon, view.lat]) > Math.PI / 2
        if (behind && Math.hypot(x, y) * lift < 1) return null
        return [width / 2 + x * lift * projection.scale(), height / 2 + y * lift * projection.scale()]
      }
    }

    const draw = (now: number) => {
      const world = sim.world
      const base = Math.min(width, height) * (width < 700 ? 0.42 : 0.4)
      const radius = base * view.zoom
      const cx = width / 2, cy = height / 2
      projection.scale(radius).translate([cx, cy]).rotate([-view.lon, -view.lat])
      ctx.clearRect(0, 0, width, height)

      if (view.zoom < 2.2) {
        const broken = sim.ui.altered !== null
        const hash = world?.log.at(-1)?.hash ?? GENESIS.replace(/0/g, (_, i: number) => '3a7f1c5e'[i % 8]!)
        const key = `${hash}${radius | 0}`
        if (halo.key !== key) {
          const ring = new Path2D()
          for (const [layer, inner, outer] of [[2, 1.035, 1.1], [3, 1.06, 1.15]] as const) {
            // The band counts its lobes from the newest hash, so every record redraws it.
            const lobes = 60 + (parseInt(hash.slice(layer * 2, layer * 2 + 2), 16) % 48)
            const turns = 7
            const steps = lobes * 14
            for (let i = 0; i <= steps; i++) {
              const t = (i / steps) * Math.PI * 2 * turns
              const r = radius * ((inner + outer) / 2 + ((outer - inner) / 2) * Math.sin(((lobes * 2 + 1) / turns) * t + layer))
              ring.lineTo(r * Math.cos(t), r * Math.sin(t))
            }
            ring.closePath()
          }
          halo = { key, path: ring }
        }
        ctx.lineWidth = 0.5
        ctx.strokeStyle = broken ? ALERT : INK
        for (const [side, dx, dy] of broken ? ([[-1, -4, -7], [1, 4, 8]] as const) : ([[0, 0, 0]] as const)) {
          ctx.save()
          if (side) {
            ctx.beginPath()
            ctx.rect(side < 0 ? 0 : cx, 0, cx, height)
            ctx.clip()
          }
          ctx.translate(cx + dx, cy + dy)
          ctx.globalAlpha = (broken ? 0.7 : 0.34) * Math.min(1, 2.2 - view.zoom)
          ctx.stroke(halo.path)
          ctx.restore()
        }
      }

      ctx.beginPath()
      path({ type: 'Sphere' })
      ctx.fillStyle = '#eef4ee'
      ctx.fill()
      ctx.beginPath()
      path(GRATICULE)
      ctx.strokeStyle = 'rgba(18,38,31,.09)'
      ctx.lineWidth = 0.6
      ctx.stroke()

      const shapes = view.zoom > 2 && fine ? fine : COARSE
      ctx.beginPath()
      path(shapes.land)
      ctx.fillStyle = '#dbe6dc'
      ctx.fill()
      hatch(shapes.land, 'rgba(18,38,31,.24)', 0.55)
      for (const party of ['us', 'cn'] as const) {
        ctx.beginPath()
        path(shapes[party])
        ctx.fillStyle = party === 'us' ? '#d3dcec' : '#ead5df'
        ctx.fill()
        hatch(shapes[party], PARTY_INK[party], 0.75)
      }
      ctx.beginPath()
      path(shapes.land)
      ctx.strokeStyle = 'rgba(18,38,31,.75)'
      ctx.lineWidth = 0.7
      ctx.stroke()

      const shade = ctx.createRadialGradient(cx - radius * 0.35, cy - radius * 0.4, radius * 0.4, cx, cy, radius)
      shade.addColorStop(0, 'rgba(18,38,31,0)')
      shade.addColorStop(1, 'rgba(18,38,31,.17)')
      ctx.beginPath()
      path({ type: 'Sphere' })
      ctx.fillStyle = shade
      ctx.fill()
      ctx.strokeStyle = INK
      ctx.lineWidth = 1.1
      ctx.stroke()

      if (world) for (const a of world.auditors) {
        if (!isTravelling(world, a)) continue
        const at = lifted(placeOf(a.party, a.from), placeOf(a.party, a.at))
        ctx.beginPath()
        let pen = false
        for (let i = 0; i <= 48; i++) {
          const p = at(i / 48)
          if (p) pen ? ctx.lineTo(...p) : ctx.moveTo(...p)
          pen = p !== null
        }
        ctx.strokeStyle = PARTY_INK[a.party]
        ctx.globalAlpha = 0.45
        ctx.lineWidth = 1.1
        ctx.stroke()
        ctx.globalAlpha = 1
        const here = at(Math.min(1, Math.max(0, (sim.time - a.departed) / (a.arrives - a.departed))))
        if (here) {
          ctx.beginPath()
          ctx.arc(...here, 3.6, 0, 7)
          ctx.fillStyle = PARTY_INK[a.party]
          ctx.fill()
          ctx.strokeStyle = SHEET
          ctx.lineWidth = 1.4
          ctx.stroke()
        }
      }

      const labels: Label[] = []
      for (const party of ['us', 'cn'] as Party[]) {
        const home = PARTIES[party]
        if (!visible(home.lon, home.lat)) continue
        const [x, y] = projection([home.lon, home.lat])!
        ctx.fillStyle = PARTY_INK[party]
        ctx.strokeStyle = SHEET
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.rect(x - 4, y - 4, 8, 8)
        ctx.fill()
        ctx.stroke()
        labels.push({ text: home.home, x: x + 9, y: y + 4, rank: 1, colour: PARTY_INK[party] })
      }

      markers = []
      for (const site of SITES) {
        if (!visible(site.lon, site.lat)) continue
        const [x, y] = projection([site.lon, site.lat])!
        if (x < -40 || y < -40 || x > width + 40 || y > height + 40) continue
        const near = markers.find((m) => Math.hypot(m.x - x, m.y - y) < 25)
        if (near) near.sites.push(site)
        else markers.push({ x, y, r: 6 + Math.sqrt(site.powerMW) / 7, sites: [site] })
      }
      let animate = false
      ctx.font = '700 12px "Archivo Variable", sans-serif'
      for (const m of markers) {
        const site = m.sites[0]!
        const ink = PARTY_INK[site.party]
        const alerts = world?.alerts.filter((a) => a.open && m.sites.some((s) => s.id === a.facility)).length ?? 0
        const findings = world ? m.sites.reduce((n, s) => n + findingsAt(world, s.id).length, 0) : 0
        const selected = m.sites.some((s) => s.id === sim.ui.facility)
        if (alerts || findings) {
          const beat = calm() || !sim.speed ? 0.5 : (now / 1400) % 1
          ctx.beginPath()
          ctx.arc(m.x, m.y, m.r + 3 + beat * 11, 0, 7)
          ctx.strokeStyle = ALERT
          ctx.globalAlpha = 1 - beat
          ctx.lineWidth = 1.8
          ctx.stroke()
          ctx.globalAlpha = 1
          animate = sim.speed > 0
        }
        ctx.beginPath()
        ctx.arc(m.x, m.y, m.r, 0, 7)
        ctx.fillStyle = findings ? ALERT : SHEET
        ctx.fill()
        ctx.strokeStyle = findings ? ALERT : ink
        ctx.lineWidth = selected || hover === m ? 3.2 : 1.8
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(m.x, m.y, 2.4, 0, 7)
        ctx.fillStyle = findings ? SHEET : ink
        ctx.fill()
        // One pip on the ring for each auditor on site, in the ink of the side that sent them.
        const people = world ? m.sites.reduce((n, s) => n + onSite(world, s.id).length, 0) : 0
        for (let i = 0; i < Math.min(people, 14); i++) {
          const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(people, 6)
          ctx.beginPath()
          ctx.arc(m.x + Math.cos(angle) * m.r, m.y + Math.sin(angle) * m.r, 2.5, 0, 7)
          ctx.fillStyle = PARTY_INK[site.party === 'us' ? 'cn' : 'us']
          ctx.fill()
          ctx.strokeStyle = SHEET
          ctx.lineWidth = 1
          ctx.stroke()
        }
        const shared = m.sites.every((s) => s.region === site.region) ? site.region : PARTIES[site.party].name
        const text = m.sites.length > 1 ? `${m.sites.length} sites, ${shared}` : site.place
        const size = ctx.measureText(text).width
        const right = m.x + m.r + 7
        labels.push({ text, x: right + size > width - 8 ? m.x - m.r - 9 - size : right, y: m.y + 4, rank: selected || hover === m ? 3 : 2, colour: INK })
      }
      // The most important label wins its place; one that would overprint it waits for a closer zoom.
      const taken: [number, number, number][] = []
      for (const { text, x, y, rank, colour } of labels.sort((a, b) => b.rank - a.rank)) {
        ctx.font = `${rank === 3 ? 700 : 580} 12px "Archivo Variable", sans-serif`
        const end = x + ctx.measureText(text).width + 6
        if (taken.some(([l, r, ty]) => x < r && end > l && Math.abs(y - ty) < 15)) continue
        taken.push([x, end, y])
        ctx.lineJoin = 'round'
        ctx.strokeStyle = PAPER
        ctx.lineWidth = 3.5
        ctx.strokeText(text, x, y)
        ctx.fillStyle = colour
        ctx.fillText(text, x, y)
      }
      return animate
    }

    let last = 0
    const loop = (now: number) => {
      const dt = Math.min(50, now - last)
      last = now
      if (target) {
        const k = 1 - Math.exp(-dt / 170)
        const turn = ((target.lon - view.lon + 540) % 360) - 180
        view.lon += turn * k
        view.lat += (target.lat - view.lat) * k
        zoomTo(view.zoom + (target.zoom - view.zoom) * k)
        if (Math.abs(turn) < 0.05 && Math.abs(target.zoom - view.zoom) < 0.01) target = null
      } else if (!sim.world && !dragging && !calm()) {
        view.lon += dt * 0.003
        dirty.current = true
      }
      if (dirty.current || sim.speed > 0) dirty.current = draw(now)
      frame = requestAnimationFrame(loop)
    }

    const hit = (event: PointerEvent) => {
      const box = el.getBoundingClientRect()
      const x = event.clientX - box.left, y = event.clientY - box.top
      return markers.find((m) => Math.hypot(m.x - x, m.y - y) < m.r + 9) ?? null
    }
    let dragging = false, moved = 0
    const pointers = new Map<number, { x: number; y: number }>()
    const down = (event: PointerEvent) => {
      el.setPointerCapture(event.pointerId)
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      dragging = true
      moved = 0
      target = null
    }
    const move = (event: PointerEvent) => {
      const before = pointers.get(event.pointerId)
      if (!before) {
        const next = hit(event)
        if (next !== hover) { hover = next; dirty.current = true }
        el.style.cursor = next ? 'pointer' : 'grab'
        return
      }
      const dx = event.clientX - before.x, dy = event.clientY - before.y
      const others = [...pointers].find(([id]) => id !== event.pointerId)?.[1]
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      moved += Math.abs(dx) + Math.abs(dy)
      if (others) {
        const was = Math.hypot(before.x - others.x, before.y - others.y)
        zoomTo((view.zoom * Math.hypot(event.clientX - others.x, event.clientY - others.y)) / Math.max(was, 1))
        return
      }
      const degrees = 57.3 / projection.scale()
      view.lon -= (dx * degrees) / Math.max(0.3, Math.cos((view.lat * Math.PI) / 180))
      view.lat = Math.min(80, Math.max(-60, view.lat + dy * degrees))
      dirty.current = true
    }
    const up = (event: PointerEvent) => {
      pointers.delete(event.pointerId)
      dragging = pointers.size > 0
      if (moved > 6 || event.type === 'pointercancel' || !sim.world) return
      const m = hit(event)
      if (!m) return
      const site = m.sites[0]!
      if (m.sites.length > 1) fly.current(site.lon, site.lat, Math.min(MAX_ZOOM, view.zoom * 3))
      else sim.set({ facility: site.id, rack: null, pane: 'detail' })
    }
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      target = null
      zoomTo(view.zoom * Math.exp(-event.deltaY * 0.0016))
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    document.fonts?.ready.then(() => { dirty.current = true })
    frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])

  return <canvas ref={canvas} className="globe" role="img" aria-label="Globe with the declared facilities of both parties. The Sites list holds the same facilities as buttons." />
}

