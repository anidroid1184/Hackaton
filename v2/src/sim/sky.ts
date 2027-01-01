import { hash } from './random'

const RAD = Math.PI / 180
/** Día 1 del mes simulado: 1 de marzo. */
const FIRST_DAY_OF_YEAR = 60

export interface Sun {
  /** Altura sobre el horizonte, en radianes. */
  elevation: number
  /** Desde el norte, hacia el este, en radianes. */
  azimuth: number
}

/** Posición del sol. `minute` es hora de Colombia (UTC-5) en minutos. */
export function sunAt(day: number, minute: number, lat: number, lon: number): Sun {
  const doy = FIRST_DAY_OF_YEAR + day - 1
  const decl = 23.45 * RAD * Math.sin((2 * Math.PI * (284 + doy)) / 365)
  const b = (2 * Math.PI * (doy - 81)) / 364
  const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)
  const solar = minute + eot + 4 * (lon + 75)
  const h = (solar / 4 - 180) * RAD
  const la = lat * RAD
  const sinE = Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(h)
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinE)))
  const azimuth = Math.atan2(
    -Math.cos(decl) * Math.sin(h),
    Math.sin(decl) * Math.cos(la) - Math.cos(decl) * Math.sin(la) * Math.cos(h),
  )
  return { elevation, azimuth }
}

function noise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const a = hash(xi, yi, seed)
  const b = hash(xi + 1, yi, seed)
  const c = hash(xi, yi + 1, seed)
  const d = hash(xi + 1, yi + 1, seed)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/**
 * Nubosidad 0..1 en un punto. Las nubes viajan de oriente a occidente.
 * `soft` omite el detalle fino, que en el mapa se vería como cuadros.
 */
export function cloudAt(day: number, minute: number, lat: number, lon: number, soft = false): number {
  const x = lon * 1.1 + minute * 0.006
  const y = lat * 1.1
  const n =
    noise(x, y, day) * 0.55 +
    noise(x * 2.3, y * 2.3, day + 50) * 0.3 +
    (soft ? 0.5 : noise(x * 5.1 + minute * 0.01, y * 5.1, day + 90)) * 0.15
  const k = Math.max(0, Math.min(1, (n - 0.47) / 0.24))
  return k * k * (3 - 2 * k)
}

/** Irradiancia en W/m² sobre el plano de los paneles (cielo claro de Haurwitz + nubes). */
export function planeIrradiance(sun: Sun, cloud: number, tilt: number, azimuth: number): number {
  const s = Math.sin(sun.elevation)
  if (s <= 0.01) return 0
  const clear = 1098 * s * Math.exp(-0.057 / s)
  const ghi = clear * (1 - 0.74 * cloud)
  const diffuse = ghi * (0.16 + 0.78 * cloud)
  const beam = (ghi - diffuse) / Math.max(s, 0.12)
  const cosInc =
    s * Math.cos(tilt) + Math.cos(sun.elevation) * Math.sin(tilt) * Math.cos(sun.azimuth - azimuth)
  return Math.max(0, beam * Math.max(0, cosInc)) + (diffuse * (1 + Math.cos(tilt))) / 2
}
