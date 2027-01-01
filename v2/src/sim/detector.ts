import { stringMpp } from './electrical'
import type { FaultKind } from './faults'
import type { Plant } from './fleet'
import { INVERTER_EFFICIENCY, WIRING, type Reading } from './plant'

/**
 * Detector. Solo mira lecturas (lo que llegaría de los inversores), nunca las
 * fallas simuladas. Cada regla debe cumplirse varios minutos seguidos.
 */
export interface Finding {
  kind: FaultKind
  inverter: number
  string: number
  evidence: string
  /** Potencia que se está dejando de generar, kW. */
  lostKw: number
}

/** Minutos seguidos que se exigen antes de avisar. */
export const CONFIRM: Record<FaultKind, number> = { comms: 3, grid: 3, inverter: 3, string: 3, shade: 4, dirt: 4 }

export const RULES: Record<FaultKind, { title: string; rule: string; fix: string }> = {
  inverter: {
    title: 'Inversor detenido',
    rule: 'Hay voltaje en los paneles, la red está normal y el inversor no entrega potencia.',
    fix: 'Reiniciarlo a distancia. Si vuelve a caer, revisar el código de error en sitio.',
  },
  grid: {
    title: 'Tensión de red fuera de rango',
    rule: 'El voltaje de la red pasa del 10 % sobre 220 V y los inversores se desconectan para protegerse.',
    fix: 'Reportar al operador de red con el registro de voltaje. Los inversores vuelven solos.',
  },
  string: {
    title: 'String sin corriente',
    rule: 'Un string queda por debajo del 15 % de la corriente que dan los demás con la misma luz.',
    fix: 'Revisar fusible, conectores MC4 y continuidad del cable del string.',
  },
  shade: {
    title: 'Sombra en un string',
    rule: 'El string baja su potencia más del 12 % y se sale del punto de sus vecinos: actúan los diodos de bypass.',
    fix: 'Buscar el obstáculo a esa hora: árbol, antena o construcción nueva.',
  },
  dirt: {
    title: 'Paneles sucios',
    rule: 'Todos los strings bajan parejo más del 15 % frente a lo que permite la luz medida.',
    fix: 'Programar lavado. Conviene temprano, con el panel frío.',
  },
  comms: {
    title: 'Planta sin comunicación',
    rule: 'Dejan de llegar lecturas. No se sabe si genera, así que no se cuenta como pérdida.',
    fix: 'Revisar el módem y la energía del registrador de datos.',
  },
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const amps = (x: number) => x.toFixed(1).replace('.', ',')
const pct = (x: number) => `${Math.round(x * 100)} %`

export function inspect(p: Plant, r: Reading): Finding[] {
  if (!r.online) return [{ kind: 'comms', inverter: -1, string: -1, evidence: 'Sin lecturas nuevas del registrador.', lostKw: 0 }]
  // Con poca luz las diferencias son puro ruido.
  if (r.g < 90) return []

  const vac = median(r.inverters.map((x) => x.vac))
  if (Math.abs(vac / 220 - 1) > 0.1 && r.ac < 0.02 * r.expected)
    return [{ kind: 'grid', inverter: -1, string: -1, evidence: `La red está en ${vac.toFixed(0)} V; el máximo es 242 V.`, lostKw: r.expected }]

  const out: Finding[] = []
  const ideal = stringMpp(p.modules, r.g, r.tc)
  const idealKw = (ideal.v * ideal.i * WIRING) / 1000
  const perInverter = r.expected / p.inverters
  const healthyRatios: number[] = []

  const powers: { n: number; s: number; v: number; i: number; ratio: number }[] = []
  r.inverters.forEach((inv, n) => {
    if (inv.ac < 0.02 * perInverter && inv.strings.some((s) => s.v > ideal.v * 0.8 && s.i < 0.1)) {
      out.push({
        kind: 'inverter', inverter: n, string: -1, lostKw: perInverter,
        evidence: `${inv.strings[0].v.toFixed(0)} V en los paneles y 0 kW de salida. Red normal en ${inv.vac.toFixed(0)} V.`,
      })
      return
    }
    inv.strings.forEach((s, k) => powers.push({ n, s: k, v: s.v, i: s.i, ratio: (s.v * s.i) / 1000 / idealKw }))
  })
  if (!powers.length) return out
  // Se compara con el mejor cuarto de la planta: aguanta varias fallas a la vez.
  const ranked = [...powers].sort((a, b) => b.ratio - a.ratio)
  const ref = ranked[Math.floor((ranked.length - 1) / 4)]
  for (const x of powers) {
    const rel = x.ratio / ref.ratio
    const lostKw = Math.min(perInverter, idealKw * ref.ratio * (1 - rel) * INVERTER_EFFICIENCY)
    if (x.i < 0.15 * ref.i)
      out.push({ kind: 'string', inverter: x.n, string: x.s, lostKw, evidence: `${amps(x.i)} A, mientras los demás dan ${amps(ref.i)} A.` })
    else if (rel < 0.88)
      out.push({
        kind: 'shade', inverter: x.n, string: x.s, lostKw,
        evidence: `Da ${pct(1 - rel)} menos: ${x.v.toFixed(0)} V y ${amps(x.i)} A, frente a ${ref.v.toFixed(0)} V y ${amps(ref.i)} A.`,
      })
    else healthyRatios.push(x.ratio)
  }
  if (healthyRatios.length) {
    const level = median(healthyRatios)
    if (level < 0.85)
      out.push({
        kind: 'dirt', inverter: -1, string: -1, lostKw: Math.max(0, r.expected * (1 - level)),
        evidence: `Con ${r.g.toFixed(0)} W/m² medidos, todos los strings dan ${pct(1 - level)} menos de lo esperado.`,
      })
  }
  return out
}
