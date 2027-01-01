import { CONFIRM, inspect, type Finding } from './detector'
import { faultsOfDay, type Fault, type FaultKind } from './faults'
import { FLEET, type Plant } from './fleet'
import { expectedKw, readPlant, type Reading } from './plant'
import { rng } from './random'

export const DAWN = 330
export const DUSK = 1110
export const DAYS = 31
export const SLOT = 5
export const SLOTS = (DUSK - DAWN) / SLOT + 1
const FIRST_DAY = 21

export type Work = { kind: 'restart' | 'crew'; at: number; eta: number; result?: string }

export interface Alert {
  key: string
  plant: number
  finding: Finding
  /** Primera lectura anormal. */
  since: number
  detected: number
  resolved?: number
  lostKwh: number
  work?: Work
}

interface Watch {
  since: number
  hits: number
  misses: number
  alert?: Alert
}

export interface MonthEntry {
  actual: number
  expected: number
  /** Parte del día con la planta disponible, 0..1. */
  uptime: number
}

const plantOf = (id: number) => FLEET[id - 1]

/** Minutos que tarda una cuadrilla en llegar y reparar, según la ciudad. */
const crewTime = (p: Plant) => 45 + (p.id % 5) * 12

export class Simulation {
  day = FIRST_DAY
  minute = DAWN
  readings: Reading[] = []
  alerts: Alert[] = []
  faults: Fault[] = []
  /** Energía de hoy por planta, kWh. */
  energy = new Float64Array(FLEET.length)
  ideal = new Float64Array(FLEET.length)
  /** kWh sin confirmar mientras no hay comunicación. */
  pending = new Float64Array(FLEET.length)
  curveActual: number[] = []
  curveExpected: number[] = []
  /** Curva del día por planta: [medida, esperada] cada 5 minutos. */
  plantCurve: Float32Array[] = []
  history: MonthEntry[][] = []
  /** Sube con cada cambio; la interfaz se guía por este número. */
  version = 0

  private watches = new Map<string, Watch>()
  private down = new Float64Array(FLEET.length)
  private userFaults: Fault[] = []
  private works: { key: string; work: Work }[] = []
  private nextId = 1

  constructor() {
    this.history = buildHistory(FIRST_DAY - 1)
    this.restart()
  }

  private restart() {
    this.minute = DAWN
    this.alerts = []
    this.watches.clear()
    this.energy.fill(0)
    this.ideal.fill(0)
    this.pending.fill(0)
    this.down.fill(0)
    this.curveActual = []
    this.curveExpected = []
    this.plantCurve = FLEET.map(() => new Float32Array(SLOTS * 2))
    this.faults = [...faultsOfDay(this.day), ...this.userFaults.map((f) => ({ ...f }))]
    this.measure()
  }

  /** Lleva la simulación a un minuto. Ir hacia atrás deshace lo que se hizo después. */
  seek(minute: number) {
    const target = Math.max(DAWN, Math.min(DUSK, Math.round(minute)))
    if (target < this.minute) {
      this.userFaults = this.userFaults
        .filter((f) => f.start <= target)
        .map((f) => (f.end > target ? { ...f, end: f.natural } : f))
      // Las órdenes que siguen valiendo se repiten al recalcular el día.
      this.works = this.works
        .filter((w) => w.work.at <= target)
        .map((w) => ({ key: w.key, work: { ...w.work, result: undefined } }))
      this.restart()
    }
    while (this.minute < target) this.step()
    this.version++
  }

  nextDay() {
    if (this.day >= DAYS) return
    this.seek(DUSK)
    FLEET.forEach((p, k) => {
      this.history[k].push({
        actual: this.energy[k] + this.pending[k],
        expected: this.ideal[k],
        uptime: 1 - this.down[k] / (DUSK - DAWN) / p.inverters,
      })
    })
    this.day++
    // Lo que nadie reparó sigue dañado mañana.
    this.userFaults = this.faults
      .filter((f) => f.end === Infinity)
      .map((f) => ({ ...f, id: this.nextId++, start: DAWN, byUser: false, carried: true }))
    this.works = []
    this.restart()
    this.version++
  }

  inject(plant: number, kind: FaultKind, inverter: number, string: number) {
    const length = kind === 'grid' ? 60 : Infinity
    const f: Fault = { id: this.nextId++, plant, kind, inverter, string, start: this.minute, end: this.minute + length, natural: this.minute + length, byUser: true }
    this.userFaults.push({ ...f })
    this.faults.push(f)
    this.measure()
    this.version++
  }

  /** Quita las fallas que la persona provocó en una planta. */
  clear(plant: number) {
    for (const f of this.faults) if (f.plant === plant && f.byUser && f.end > this.minute) f.end = this.minute
    this.keepFaults()
    this.measure()
    this.version++
  }

  act(alert: Alert, kind: Work['kind']) {
    if (alert.work && !alert.work.result) return
    const work: Work = { kind, at: this.minute, eta: this.minute + (kind === 'restart' ? 4 : crewTime(plantOf(alert.plant))) }
    this.works = this.works.filter((w) => w.key !== alert.key)
    this.works.push({ key: alert.key, work })
    alert.work = work
    this.version++
  }

  /** Las fallas que no salen de la semilla del día hay que recordarlas para recalcular. */
  private keepFaults() {
    this.userFaults = this.faults.filter((f) => f.byUser || f.carried).map((f) => ({ ...f }))
  }

  private measure() {
    this.readings = FLEET.map((p) => readPlant(p, this.day, this.minute, this.faults))
    this.sample()
  }

  private sample() {
    if ((this.minute - DAWN) % SLOT) return
    const slot = (this.minute - DAWN) / SLOT
    let a = 0
    let e = 0
    this.readings.forEach((r, k) => {
      const seen = r.online ? r.ac : 0
      a += seen
      e += r.expected
      this.plantCurve[k][slot * 2] = r.online ? r.ac : NaN
      this.plantCurve[k][slot * 2 + 1] = r.expected
    })
    this.curveActual[slot] = a
    this.curveExpected[slot] = e
  }

  private step() {
    this.minute++
    this.works.forEach(({ key, work }) => {
      if (work.at < this.minute && this.minute >= work.eta && !work.result) this.finish(key, work)
      else if (work.at <= this.minute) {
        const alert = this.watches.get(key)?.alert
        if (alert && alert.work !== work) alert.work = work
      }
    })
    FLEET.forEach((p, k) => {
      const r = readPlant(p, this.day, this.minute, this.faults)
      this.readings[k] = r
      this.ideal[k] += r.expected / 60
      if (r.online) {
        // Al volver, el registrador entrega lo que tenía guardado.
        this.energy[k] += r.ac / 60 + this.pending[k]
        this.pending[k] = 0
      } else this.pending[k] += r.ac / 60
      if (r.g > 90) for (const inv of r.inverters) if (!inv.running) this.down[k]++
      this.watch(p, inspect(p, r), r)
    })
    this.sample()
  }

  private watch(p: Plant, findings: Finding[], r: Reading) {
    const seen = new Set<string>()
    for (const f of findings) {
      const key = `${p.id}/${f.kind}/${f.inverter}/${f.string}`
      seen.add(key)
      let w = this.watches.get(key)
      if (!w || w.alert?.resolved) this.watches.set(key, (w = { since: this.minute, hits: 0, misses: 0 }))
      w.hits++
      w.misses = 0
      if (!w.alert && w.hits >= CONFIRM[f.kind]) {
        w.alert = { key, plant: p.id, finding: f, since: w.since, detected: this.minute, lostKwh: 0 }
        // Al recalcular el día se conservan las órdenes ya dadas.
        const old = this.works.find((x) => x.key === key && x.work.at <= this.minute)
        if (old) w.alert.work = old.work
        this.alerts.push(w.alert)
      }
      if (w.alert) {
        w.alert.finding = f
        w.alert.lostKwh += f.lostKw / 60
      }
    }
    if (r.g < 90 && r.online) return
    for (const [key, w] of this.watches) {
      if (!key.startsWith(`${p.id}/`) || seen.has(key) || w.alert?.resolved) continue
      if (++w.misses >= 3) {
        if (w.alert) w.alert.resolved = this.minute
        else this.watches.delete(key)
      }
    }
  }

  private finish(key: string, work: Work) {
    const [plant, kind, inv, str] = key.split('/')
    const target = this.faults.filter(
      (f) =>
        f.plant === Number(plant) && f.kind === kind && f.start <= this.minute && f.end > this.minute &&
        (Number(inv) < 0 || f.inverter === Number(inv)) && (Number(str) < 0 || f.string === Number(str)),
    )
    if (kind === 'grid') {
      work.result = work.kind === 'crew' ? 'La cuadrilla confirmó que el problema es de la red.' : 'El inversor no arranca: la red sigue alta.'
      return
    }
    if (work.kind === 'restart' && kind !== 'inverter') {
      work.result = 'El reinicio no cambió nada.'
      return
    }
    for (const f of target) f.end = this.minute
    this.keepFaults()
    work.result = work.kind === 'restart' ? 'El inversor volvió a arrancar.' : 'Reparado en sitio.'
  }
}

/** Días anteriores del mes, calculados con el mismo sol y las mismas nubes, cada 30 minutos. */
function buildHistory(days: number): MonthEntry[][] {
  return FLEET.map((p) => {
    const r = rng(p.id * 31337)
    const chronic = r() < 0.07 ? 0.74 + r() * 0.12 : 0.985 + r() * 0.015
    const fragile = r() < 0.12 ? 0.16 : 0.012
    const out: MonthEntry[] = []
    for (let day = 1; day <= days; day++) {
      let expected = 0
      for (let m = DAWN + 15; m < DUSK; m += 30) expected += expectedKw(p, day, m) / 2
      const uptime = r() < fragile ? 0.35 + r() * 0.5 : 1
      out.push({ expected, actual: expected * chronic * uptime, uptime })
    }
    return out
  })
}
