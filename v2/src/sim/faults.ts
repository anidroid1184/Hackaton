import { FLEET, type Plant } from './fleet'
import { rng } from './random'

/** Lo que de verdad le pasa a la planta. El detector nunca lee esto. */
export type FaultKind = 'string' | 'shade' | 'dirt' | 'inverter' | 'grid' | 'comms'

export interface Fault {
  id: number
  plant: number
  kind: FaultKind
  inverter: number
  string: number
  start: number
  end: number
  /** Cuándo terminaría sola; `end` cambia si alguien la repara. */
  natural: number
  byUser: boolean
  /** Venía dañada desde ayer. */
  carried?: boolean
}

export const FAULT_LABEL: Record<FaultKind, string> = {
  string: 'Desconectar un string',
  shade: 'Dar sombra a un string',
  dirt: 'Ensuciar los paneles',
  inverter: 'Detener un inversor',
  grid: 'Subir la tensión de la red',
  comms: 'Cortar la comunicación',
}

/** Fallas que ya trae cada día, repartidas en plantas distintas. */
export function faultsOfDay(day: number): Fault[] {
  const r = rng(day * 7919)
  const kinds: FaultKind[] = ['dirt', 'string', 'inverter', 'comms', 'shade', 'grid', 'string', 'inverter', 'string']
  const taken = new Set<number>()
  return kinds.map((kind, n) => {
    let plant: Plant
    do plant = FLEET[Math.floor(r() * FLEET.length)]
    while (taken.has(plant.id) || (kind !== 'comms' && plant.modules === 1) || (n < 3 && plant.kind === 'Casa'))
    taken.add(plant.id)
    const start = Math.round((kind === 'dirt' ? 0 : 400) + n * 42 + r() * 25)
    const natural = kind === 'grid' ? 50 : kind === 'shade' ? 170 : kind === 'comms' ? 95 : Infinity
    return {
      id: -(day * 100 + n),
      plant: plant.id,
      kind,
      inverter: Math.floor(r() * plant.inverters),
      string: Math.floor(r() * plant.strings),
      start,
      end: start + natural,
      natural: start + natural,
      byUser: false,
    }
  })
}
