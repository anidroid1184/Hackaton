import { FLEET, type Plant } from './fleet'
import { DAYS, type Simulation } from './simulation'

/** Supuesto: factor de emisión de la red colombiana, kg de CO₂ por kWh. */
export const CO2_PER_KWH = 0.16
/** Supuesto: disponibilidad mínima que piden los contratos. */
export const MIN_UPTIME = 0.97

export interface Contract {
  plant: Plant
  /** Energía comprometida del mes, kWh. */
  promised: number
  /** Medida hasta ahora, kWh. */
  soFar: number
  projected: number
  /** Proyección dividida por lo prometido. */
  ratio: number
  uptime: number
  /** Compensación estimada si el mes cierra así, pesos. */
  penalty: number
  status: 'bien' | 'justo' | 'en riesgo'
}

export function contractOf(sim: Simulation, p: Plant): Contract {
  const days = sim.history[p.id - 1]
  const base = days.slice(0, 20)
  const typical = base.reduce((s, d) => s + d.expected, 0) / base.length
  const promised = typical * DAYS * p.promise
  const closed = days.reduce((s, d) => s + d.actual, 0)
  const today = sim.energy[p.id - 1]
  const perf = closed / days.reduce((s, d) => s + d.expected, 0)
  const soFar = closed + today
  // Lo que falta se proyecta con el rendimiento que la planta ha mostrado este mes.
  const restOfToday = Math.max(0, typical - sim.ideal[p.id - 1]) * perf
  const projected = soFar + restOfToday + typical * perf * (DAYS - sim.day)
  const ratio = projected / promised
  const uptime = days.reduce((s, d) => s + d.uptime, 0) / days.length
  return {
    plant: p, promised, soFar, projected, ratio, uptime,
    penalty: Math.max(0, promised - projected) * p.tariff,
    status: ratio < 1 ? 'en riesgo' : ratio < 1.03 || uptime < MIN_UPTIME ? 'justo' : 'bien',
  }
}

export const allContracts = (sim: Simulation) => FLEET.map((p) => contractOf(sim, p))
