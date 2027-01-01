import { useEffect, useMemo, useRef, useState } from 'react'
import { useWidth } from './Curve'
import { power } from './format'
import { COLOMBIA } from './sim/colombia'
import { FLEET, type Plant } from './sim/fleet'
import { cloudAt, sunAt } from './sim/sky'
import { useSim } from './store'

const WEST = -79.2
const EAST = -70.6
const NORTH = 12.7
const SOUTH = -0.7
const COLS = 84
const ROWS = 120

type Rgb = [number, number, number]
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * t)) as Rgb
const css = (c: Rgb, a = 1) => `rgba(${c.join(',')},${a})`

/** Color del cielo según la altura del sol: noche, amanecer y mediodía. */
export function skyColors(elevation: number): { sky: Rgb; land: Rgb } {
  const day = Math.max(0, Math.min(1, elevation / 0.5))
  const low = Math.max(0, 1 - Math.abs(elevation - 0.06) / 0.28)
  return {
    sky: mix(mix([14, 22, 74], [46, 108, 255], day), [240, 122, 84], low * 0.55),
    land: mix(mix([8, 13, 50], [18, 58, 196], day), [122, 48, 92], low * 0.45),
  }
}

interface Spot { plant: Plant; x: number; y: number }

/** Cada ciudad dibuja sus plantas en espiral de girasol; las ciudades vecinas se apartan para no taparse. */
function layout(w: number, h: number, project: (lon: number, lat: number) => [number, number]): { spots: Spot[]; cities: { name: string; x: number; y: number; r: number }[] } {
  const gap = Math.max(4.6, Math.min(w, h) / 78)
  const groups = new Map<string, Plant[]>()
  for (const p of FLEET) groups.set(p.city, [...(groups.get(p.city) ?? []), p])
  const cities = [...groups].map(([name, ps]) => {
    const [x, y] = project(ps.reduce((s, p) => s + p.lon, 0) / ps.length, ps.reduce((s, p) => s + p.lat, 0) / ps.length)
    return { name, ps, x, y, r: gap * Math.sqrt(ps.length) + gap * 0.9 }
  })
  for (let turn = 0; turn < 200; turn++)
    for (const a of cities)
      for (const b of cities) {
        if (a === b) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy) || 1
        const over = a.r + b.r - d
        if (over <= 0) continue
        const k = (over / d) * 0.25
        a.x -= dx * k
        a.y -= dy * k
        b.x += dx * k
        b.y += dy * k
      }
  const spots = cities.flatMap((c) =>
    c.ps.map((plant, n) => {
      const r = gap * Math.sqrt(n + 0.4)
      const t = n * 2.39996
      return { plant, x: c.x + Math.cos(t) * r, y: c.y + Math.sin(t) * r }
    }),
  )
  return { spots, cities }
}

export function FleetMap({ dim }: { dim: (p: Plant) => boolean }) {
  const { sim } = useSim()
  const [box, w] = useWidth<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const clouds = useMemo(() => Object.assign(document.createElement('canvas'), { width: COLS, height: ROWS }), [])
  const [hover, setHover] = useState<Spot | null>(null)
  const h = box.current?.clientHeight ?? 0

  const scene = useMemo(() => {
    if (!w || !h) return null
    const k = Math.min(w / (EAST - WEST), h / (NORTH - SOUTH))
    const ox = (w - k * (EAST - WEST)) / 2
    const oy = (h - k * (NORTH - SOUTH)) / 2
    const project = (lon: number, lat: number): [number, number] => [ox + (lon - WEST) * k, oy + (NORTH - lat) * k]
    const shape = new Path2D()
    COLOMBIA.forEach(([lon, lat], n) => shape[n ? 'lineTo' : 'moveTo'](...project(lon, lat)))
    shape.closePath()
    const unproject = (x: number, y: number) => [WEST + (x - ox) / k, NORTH - (y - oy) / k]
    return { ...layout(w, h, project), shape, unproject }
  }, [w, h])

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx || !scene) return
    const dpr = Math.min(2, devicePixelRatio || 1)
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
      el.width = Math.round(w * dpr)
      el.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const { elevation } = sunAt(sim.day, sim.minute, 5, -75)
    const { sky, land } = skyColors(elevation)
    ctx.fillStyle = css(sky)
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = css(land)
    ctx.fill(scene.shape)

    const small = clouds.getContext('2d')!
    const img = small.createImageData(COLS, ROWS)
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const [lon, lat] = scene.unproject((c / (COLS - 1)) * w, (r / (ROWS - 1)) * h)
        const k = (r * COLS + c) * 4
        img.data[k] = img.data[k + 1] = img.data[k + 2] = 255
        img.data[k + 3] = cloudAt(sim.day, sim.minute, lat, lon, true) * (elevation > 0.15 ? 120 : 60)
      }
    small.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(clouds, 0, 0, w, h)

    const alarmed = new Set(sim.alerts.filter((a) => a.resolved === undefined).map((a) => a.plant))
    const size = Math.max(2.1, Math.min(w, h) / 190)
    const draw = (s: Spot, hot: boolean) => {
      const r = sim.readings[s.plant.id - 1]
      const k = Math.min(1, r.ac / (s.plant.kwp * 0.8))
      ctx.globalAlpha = dim(s.plant) ? 0.18 : 1
      ctx.beginPath()
      ctx.arc(s.x, s.y, hot ? size * 1.7 : size * (0.85 + k * 0.5), 0, 7)
      ctx.fillStyle = hot ? '#e5281d' : css(mix([150, 168, 230], [255, 214, 31], Math.min(1, k * 1.7)))
      ctx.fill()
      if (hot) {
        ctx.lineWidth = 2
        ctx.strokeStyle = '#fff'
        ctx.stroke()
      }
    }
    for (const s of scene.spots) if (!alarmed.has(s.plant.id)) draw(s, false)
    for (const s of scene.spots) if (alarmed.has(s.plant.id)) draw(s, true)
    ctx.globalAlpha = 1
    ctx.font = '600 13px "Archivo Variable", sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#fff'
    for (const c of scene.cities) {
      if (!['Cali', 'Bogotá', 'Medellín', 'Barranquilla', 'Bucaramanga', 'Pasto', 'Cartago', 'Neiva', 'Montería'].includes(c.name)) continue
      const left = ['Cali', 'Cartago', 'Medellín', 'Montería', 'Pasto'].includes(c.name)
      ctx.textAlign = left ? 'right' : 'left'
      ctx.fillText(c.name, c.x + (left ? -c.r - 2 : c.r + 2), c.y)
    }
  })

  const nearest = (e: React.PointerEvent | React.MouseEvent, reach: number) => {
    if (!scene) return null
    const b = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - b.left
    const y = e.clientY - b.top
    let best: Spot | null = null
    let d = reach
    for (const s of scene.spots) {
      const k = Math.hypot(s.x - x, s.y - y)
      if (k < d && !dim(s.plant)) { d = k; best = s }
    }
    return best
  }

  return (
    <div className="map" ref={box}>
      <canvas
        ref={canvas} role="img" aria-label="Mapa de Colombia con las 212 plantas. La lista de al lado tiene los mismos datos."
        style={{ cursor: hover ? 'pointer' : 'default' }}
        onPointerMove={(e) => e.pointerType === 'mouse' && setHover(nearest(e, 14))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => { const s = nearest(e, 22); if (s) location.hash = `planta-${s.plant.id}` }}
      />
      {hover && (
        <div className="tip" style={{ left: Math.min(hover.x + 12, w - 210), top: Math.min(hover.y + 12, h - 70) }}>
          <b>{hover.plant.name}</b>
          <span>{sim.readings[hover.plant.id - 1].online ? `${power(sim.readings[hover.plant.id - 1].ac)} de ${power(hover.plant.kwp)}` : 'Sin comunicación'}</span>
        </div>
      )}
      <p className="mapkey"><i className="sunny" />Más amarillo, más potencia <i className="hot" />Con alerta</p>
    </div>
  )
}
