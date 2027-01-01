const nf = (d: number) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d })
const n0 = nf(0)
const n1 = nf(1)
const n2 = nf(2)

export const int = (x: number) => n0.format(x)
export const power = (kw: number) => (kw >= 1000 ? `${n2.format(kw / 1000)}\u00a0MW` : `${kw < 100 ? n1.format(kw) : n0.format(kw)}\u00a0kW`)
export const energy = (kwh: number) => (kwh >= 10000 ? `${n1.format(kwh / 1000)}\u00a0MWh` : `${kwh < 100 ? n1.format(kwh) : n0.format(kwh)}\u00a0kWh`)
export const pct = (x: number, d = 0) => `${(d ? n1 : n0).format(x * 100)}\u00a0%`
export const num = (x: number, d = 1) => (d === 2 ? n2 : d === 1 ? n1 : n0).format(x)
export const pesos = (x: number) => (x >= 1e6 ? `$${n1.format(x / 1e6)}\u00a0M` : `$${n0.format(Math.round(x / 100) * 100)}`)

export function clock(minute: number): string {
  const h = Math.floor(minute / 60)
  const m = Math.round(minute % 60)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`
}
export function span(min: number): string {
  if (min < 60) return `${min} min`
  const m = min % 60
  return `${Math.floor(min / 60)} h${m ? ` ${m} min` : ''}`
}
export const where = (inverter: number, string: number) =>
  inverter < 0 ? 'Toda la planta' : string < 0 ? `Inversor ${inverter + 1}` : `Inversor ${inverter + 1}, string ${string + 1}`
