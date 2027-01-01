import { cellTemperature, shadedMpp, stringMpp, type Shade } from './electrical'
import type { Fault } from './faults'
import type { Plant } from './fleet'
import { hash } from './random'
import { cloudAt, planeIrradiance, sunAt } from './sky'

export interface StringReading {
  v: number
  i: number
}
export interface InverterReading {
  running: boolean
  /** Potencia AC, kW. */
  ac: number
  vac: number
  hz: number
  strings: StringReading[]
}
export interface Reading {
  online: boolean
  /** Irradiancia del sensor en el plano de los paneles, W/m². */
  g: number
  /** Temperatura de celda, °C. */
  tc: number
  inverters: InverterReading[]
  /** Potencia AC total, kW. */
  ac: number
  /** Lo que debería dar con esta luz y esta temperatura, kW. */
  expected: number
}

export const INVERTER_EFFICIENCY = 0.975
/** Cables, diferencias entre paneles y polvo normal. */
export const WIRING = 0.97
export const DIRT_LIGHT = 0.72
export const SHADE: Shade = { groups: 10, light: 0.22 }

export const shadeFor = (p: Plant): Shade => ({
  ...SHADE,
  groups: Math.min(SHADE.groups, Math.max(1, Math.floor(p.modules * 0.9))),
})

const quiet = (a: number, b: number, c: number, size: number) => 1 + (hash(a, b, c) - 0.5) * 2 * size

function ideal(p: Plant, day: number, minute: number) {
  const sun = sunAt(day, minute, p.lat, p.lon)
  const cloud = sun.elevation > 0 ? cloudAt(day, minute, p.lat, p.lon) : 0
  const g = planeIrradiance(sun, cloud, p.tilt, p.azimuth)
  const tc = cellTemperature(p.ambient, g)
  const healthy = stringMpp(p.modules, g, tc)
  const stringKw = (healthy.v * healthy.i * WIRING) / 1000
  return { g, tc, healthy, expected: Math.min(p.rated, stringKw * p.strings * INVERTER_EFFICIENCY) * p.inverters }
}

export const expectedKw = (p: Plant, day: number, minute: number) => ideal(p, day, minute).expected

export function readPlant(p: Plant, day: number, minute: number, faults: readonly Fault[]): Reading {
  const { g, tc, healthy, expected } = ideal(p, day, minute)

  const live = faults.filter((f) => f.plant === p.id && minute >= f.start && minute < f.end)
  const has = (k: Fault['kind']) => live.some((f) => f.kind === k)
  const online = !has('comms')
  const grid = has('grid')
  const dirty = has('dirt')
  const effective = dirty ? g * DIRT_LIGHT : g
  const base = dirty ? stringMpp(p.modules, effective, tc) : healthy

  const inverters: InverterReading[] = []
  let ac = 0
  for (let n = 0; n < p.inverters; n++) {
    const seed = p.id * 100 + n
    const stopped = grid || live.some((f) => f.kind === 'inverter' && f.inverter === n)
    const strings: StringReading[] = []
    let dc = 0
    for (let s = 0; s < p.strings; s++) {
      const fault = live.find((f) => (f.kind === 'string' || f.kind === 'shade') && f.inverter === n && f.string === s)
      let point = base
      if (fault?.kind === 'string') point = { v: 0, i: 0 }
      else if (fault?.kind === 'shade') point = shadedMpp(p.modules, effective, tc, shadeFor(p))
      // Con el inversor detenido el string queda en circuito abierto: hay voltaje, no corriente.
      if (stopped) point = { v: point.v * 1.19, i: 0 }
      const v = point.v * quiet(seed, minute, s, 0.006)
      const i = point.i * WIRING * quiet(seed, minute, s + 40, 0.012)
      strings.push({ v, i })
      dc += (v * i) / 1000
    }
    const out = stopped ? 0 : Math.min(p.rated, dc * INVERTER_EFFICIENCY)
    ac += out
    inverters.push({
      running: !stopped && g > 5,
      ac: out,
      vac: (grid ? 247 : 220) * quiet(seed, minute, 90, 0.008),
      hz: 60 * quiet(seed, minute, 91, 0.0006),
      strings,
    })
  }
  return { online, g, tc, inverters, ac, expected }
}
