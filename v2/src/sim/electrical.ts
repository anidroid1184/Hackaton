/**
 * Modelo eléctrico del lado DC.
 *
 * Panel de 550 W descrito por sus cuatro datos de placa. La curva I-V usa el
 * modelo explícito I = Isc·(1 − C1·(e^(V/(C2·Voc)) − 1)), que tiene inversa y
 * permite sumar en serie subgrupos con distinta luz y sus diodos de bypass.
 */
export const MODULE = { isc: 13.9, voc: 49.9, imp: 13.1, vmp: 41.95, watts: 550, groups: 3 }

const C2 = (MODULE.vmp / MODULE.voc - 1) / Math.log(1 - MODULE.imp / MODULE.isc)
const C1 = (1 - MODULE.imp / MODULE.isc) * Math.exp(-MODULE.vmp / (C2 * MODULE.voc))
const BYPASS_DROP = 0.5

/** Fracción de Isc y de Voc donde la curva da su máxima potencia (constante en este modelo). */
const MPP = (() => {
  let best = { i: 0, v: 0, p: 0 }
  for (let k = 800; k < 1000; k++) {
    const i = k / 1000
    const v = C2 * Math.log(1 + (1 - i) / C1)
    if (i * v > best.p) best = { i, v, p: i * v }
  }
  return best
})()

export interface Point {
  v: number
  i: number
}

export function cellTemperature(ambient: number, g: number): number {
  return ambient + g * 0.031
}

export function isc(g: number, tc: number): number {
  return MODULE.isc * (g / 1000) * (1 + 0.00048 * (tc - 25))
}

export function voc(g: number, tc: number): number {
  if (g < 5) return 0
  return MODULE.voc * (1 - 0.0027 * (tc - 25)) * (1 + 0.055 * Math.log(g / 1000))
}

/** Punto de máxima potencia de un string con luz pareja. */
export function stringMpp(modules: number, g: number, tc: number): Point {
  if (g < 5) return { v: 0, i: 0 }
  return { v: modules * voc(g, tc) * MPP.v, i: isc(g, tc) * MPP.i }
}

export interface Shade {
  /** Subgrupos (tercios de panel) bajo sombra. */
  groups: number
  /** Parte de la luz que les llega. */
  light: number
}

/** Voltaje del string para una corriente dada, con diodos de bypass. */
export function stringVoltage(modules: number, g: number, tc: number, i: number, shade?: Shade): number {
  const total = modules * MODULE.groups
  const dark = shade ? Math.min(shade.groups, total) : 0
  const part = (light: number, n: number) => {
    if (!n) return 0
    const sc = isc(light, tc)
    if (i >= sc) return -BYPASS_DROP * n
    return (n * C2 * voc(light, tc) * Math.log(1 + (1 - i / sc) / C1)) / MODULE.groups
  }
  return part(g, total - dark) + part(g * (shade?.light ?? 1), dark)
}

/** Curva I-V completa, de cortocircuito a circuito abierto. */
export function curve(modules: number, g: number, tc: number, shade?: Shade, steps = 90): Point[] {
  const out: Point[] = []
  if (g < 5) return out
  const sc = isc(g, tc)
  const knee = shade ? isc(g * shade.light, tc) : -1
  const currents = Array.from({ length: steps + 1 }, (_, k) => sc * (1 - k / steps))
  if (knee > 0) currents.push(knee * 0.9999, knee * 1.0001)
  currents.sort((a, b) => b - a)
  for (const i of currents) {
    const v = stringVoltage(modules, g, tc, i, shade)
    if (v >= 0) out.push({ v, i })
  }
  if (out.length) out.unshift({ v: 0, i: out[0].i })
  return out
}

export function shadedMpp(modules: number, g: number, tc: number, shade: Shade): Point {
  let best: Point = { v: 0, i: 0 }
  for (const p of curve(modules, g, tc, shade, 60)) if (p.v * p.i > best.v * best.i) best = p
  return best
}
