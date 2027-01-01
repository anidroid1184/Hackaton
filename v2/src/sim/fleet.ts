import { rng } from './random'

export const BRANDS = ['Growatt', 'Huawei', 'Deye', 'Hoymiles', 'SRNE'] as const
export type Brand = (typeof BRANDS)[number]
export type Kind = 'Casa' | 'Comercio' | 'Industria'

export interface Plant {
  id: number
  name: string
  city: string
  region: string
  kind: Kind
  brand: Brand
  lat: number
  lon: number
  /** Puesto dentro de su ciudad, para dibujarla en espiral en el mapa. */
  slot: number
  ambient: number
  tilt: number
  azimuth: number
  inverters: number
  strings: number
  modules: number
  kwp: number
  /** Potencia nominal AC de cada inversor, kW. */
  rated: number
  /** Pesos por kWh ahorrado. */
  tariff: number
  /** Parte de la energía esperada que el contrato garantiza. */
  promise: number
}

// Coordenadas aproximadas de cabeceras municipales; temperatura media de día.
const CITIES: [string, string, number, number, number, number][] = [
  ['Cartago', 'Valle', 4.75, -75.91, 28, 15],
  ['Cali', 'Valle', 3.45, -76.53, 29, 18],
  ['Palmira', 'Valle', 3.54, -76.3, 29, 9],
  ['Tuluá', 'Valle', 4.08, -76.2, 28, 8],
  ['Pereira', 'Eje Cafetero', 4.81, -75.69, 25, 15],
  ['Manizales', 'Eje Cafetero', 5.07, -75.51, 20, 9],
  ['Armenia', 'Eje Cafetero', 4.53, -75.68, 24, 10],
  ['Ibagué', 'Centro', 4.44, -75.23, 27, 9],
  ['Bogotá', 'Centro', 4.71, -74.07, 18, 17],
  ['Villavicencio', 'Centro', 4.14, -73.63, 30, 9],
  ['Tunja', 'Centro', 5.54, -73.36, 17, 5],
  ['Neiva', 'Centro', 2.93, -75.28, 32, 8],
  ['Medellín', 'Antioquia', 6.25, -75.57, 25, 17],
  ['Apartadó', 'Antioquia', 7.88, -76.63, 30, 4],
  ['Popayán', 'Sur', 2.44, -76.61, 22, 6],
  ['Pasto', 'Sur', 1.21, -77.28, 17, 6],
  ['Bucaramanga', 'Santanderes', 7.12, -73.12, 26, 9],
  ['Cúcuta', 'Santanderes', 7.89, -72.51, 32, 7],
  ['Montería', 'Caribe', 8.75, -75.88, 32, 6],
  ['Barranquilla', 'Caribe', 10.96, -74.8, 31, 9],
  ['Cartagena', 'Caribe', 10.39, -75.51, 31, 7],
  ['Santa Marta', 'Caribe', 11.24, -74.2, 32, 4],
  ['Valledupar', 'Caribe', 10.46, -73.25, 33, 5],
]

const NAMES: Record<Kind, string[]> = {
  Casa: ['Casa Guayacán', 'Casa Colibrí', 'Casa Ceiba', 'Casa Yarumo', 'Casa Almendro', 'Casa Barranquero', 'Casa Samán', 'Casa Turpial'],
  Comercio: ['Panadería Espiga', 'Café Ladera', 'Hotel Mirador', 'Colegio Horizonte', 'Mercado Plaza', 'Clínica Aurora', 'Gimnasio Cumbre', 'Ferretería Roble'],
  Industria: ['Bodega Cóndor', 'Textiles Hilandera', 'Empaques Norte', 'Molino Dorado', 'Frigorífico Andino', 'Maderas Nogal', 'Lácteos Pradera', 'Cerámicas Arcilla'],
}

export const FLEET: Plant[] = (() => {
  const r = rng(2026)
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]
  const out: Plant[] = []
  const used = new Map<string, number>()
  for (const [city, region, lat, lon, ambient, n] of CITIES) {
    for (let slot = 0; slot < n; slot++) {
      const roll = r()
      const kind: Kind = roll < 0.42 ? 'Casa' : roll < 0.76 ? 'Comercio' : 'Industria'
      const brand = kind === 'Casa' ? pick(BRANDS) : pick(BRANDS.filter((b) => b !== 'Hoymiles'))
      const micro = brand === 'Hoymiles'
      const inverters = micro ? 2 + Math.floor(r() * 2) : kind === 'Casa' ? 1 : kind === 'Comercio' ? 2 + Math.floor(r() * 2) : 4 + Math.floor(r() * 4)
      const strings = micro ? 4 : 2
      const modules = micro ? 1 : kind === 'Casa' ? 5 + Math.floor(r() * 4) : 12 + Math.floor(r() * 4)
      const kwp = (inverters * strings * modules * 550) / 1000
      const base = `${pick(NAMES[kind])} ${city}`
      const k = (used.get(base) ?? 0) + 1
      used.set(base, k)
      out.push({
        id: out.length + 1,
        name: k > 1 ? `${base} ${k}` : base,
        city, region, kind, brand, slot, ambient,
        lat: lat + (r() - 0.5) * 0.12,
        lon: lon + (r() - 0.5) * 0.12,
        tilt: ((kind === 'Casa' ? 16 : 8) * Math.PI) / 180,
        azimuth: Math.PI,
        inverters, strings, modules, kwp,
        rated: kwp / inverters / 1.15,
        tariff: Math.round((kind === 'Casa' ? 820 : kind === 'Comercio' ? 860 : 690) + (r() - 0.5) * 60),
        promise: 0.87 + r() * 0.07,
      })
    }
  }
  return out
})()

/** Cómo llama cada marca a las mismas medidas (según la documentación del reto original). */
export const DIALECT: Record<Brand, { power: string; volts: string; hz: string; unit: 'W' | 'kW' }> = {
  Growatt: { power: 'Power Output', volts: 'Output Voltage', hz: 'Frequency', unit: 'W' },
  Huawei: { power: 'Potencia AC', volts: 'Voltaje de Red', hz: 'Frecuencia de Red', unit: 'kW' },
  Deye: { power: 'TotalGridPower', volts: 'ACVoltageRUA', hz: 'ACOutputFrequencyR', unit: 'W' },
  Hoymiles: { power: 'AC Power', volts: 'Grid Voltage', hz: 'Grid Freq', unit: 'W' },
  SRNE: { power: 'Output Power', volts: 'AC Voltage', hz: 'Grid Frequency', unit: 'W' },
}
