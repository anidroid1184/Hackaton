import { describe, expect, it } from 'vitest'
import { curve, MODULE, shadedMpp, stringMpp } from './electrical'
import { FAULT_LABEL, type FaultKind } from './faults'
import { FLEET } from './fleet'
import { allContracts } from './contracts'
import { planeIrradiance, sunAt } from './sky'
import { DUSK, Simulation } from './simulation'

describe('sol', () => {
  it('pasa casi por el cenit de Cartago al mediodía de marzo', () => {
    const noon = sunAt(21, 12 * 60 + 8, 4.75, -75.91)
    expect((noon.elevation * 180) / Math.PI).toBeGreaterThan(83)
  })
  it('sale por el oriente y se oculta por el occidente', () => {
    expect(Math.sin(sunAt(21, 480, 4.75, -75.91).azimuth)).toBeGreaterThan(0.9)
    expect(Math.sin(sunAt(21, 960, 4.75, -75.91).azimuth)).toBeLessThan(-0.9)
  })
  it('no da luz de noche y da cerca de 1000 W/m² a mediodía despejado', () => {
    expect(planeIrradiance(sunAt(21, 200, 4, -75), 0, 0.1, Math.PI)).toBe(0)
    const g = planeIrradiance(sunAt(21, 725, 4, -75), 0, 0.1, Math.PI)
    expect(g).toBeGreaterThan(900)
    expect(g).toBeLessThan(1120)
  })
})

describe('paneles', () => {
  it('da los 550 W de placa en condiciones estándar', () => {
    const m = stringMpp(1, 1000, 25)
    expect(Math.abs(m.v * m.i - MODULE.watts) / MODULE.watts).toBeLessThan(0.02)
  })
  it('pierde cerca de 0,3 % por grado', () => {
    const a = stringMpp(1, 1000, 25)
    const b = stringMpp(1, 1000, 45)
    const perDegree = (1 - (b.v * b.i) / (a.v * a.i)) / 20
    expect(perDegree).toBeGreaterThan(0.0015)
    expect(perDegree).toBeLessThan(0.0045)
  })
  it('la curva es decreciente y la sombra baja el máximo', () => {
    const c = curve(12, 800, 45)
    for (let k = 1; k < c.length; k++) expect(c[k].i).toBeLessThanOrEqual(c[k - 1].i + 1e-9)
    const full = stringMpp(12, 800, 45)
    const shaded = shadedMpp(12, 800, 45, { groups: 10, light: 0.22 })
    expect(shaded.v * shaded.i).toBeLessThan(full.v * full.i * 0.8)
  })
})

describe('detección', () => {
  const clean = (sim: Simulation) => FLEET.find((p) => p.modules > 8 && !sim.faults.some((f) => f.plant === p.id))!

  it('no inventa alertas: toda alerta del día corresponde a una falla real', () => {
    const sim = new Simulation()
    sim.seek(DUSK)
    expect(sim.alerts.length).toBeGreaterThan(5)
    for (const a of sim.alerts) expect(sim.faults.some((f) => f.plant === a.plant && f.kind === a.finding.kind)).toBe(true)
  })

  it.each(Object.keys(FAULT_LABEL) as FaultKind[])('reconoce «%s» en menos de 5 minutos', (kind) => {
    const sim = new Simulation()
    sim.seek(660)
    const p = clean(sim)
    sim.inject(p.id, kind, 0, 1)
    sim.seek(665)
    const found = sim.alerts.filter((a) => a.plant === p.id)
    expect(found.map((a) => a.finding.kind)).toEqual([kind])
    expect(found[0].detected - 660).toBeLessThan(5)
  })

  it('el reinicio remoto arregla un inversor detenido y no un string', () => {
    const sim = new Simulation()
    sim.seek(660)
    const p = clean(sim)
    sim.inject(p.id, 'inverter', 0, 0)
    sim.inject(p.id, 'string', 1, 1)
    sim.seek(665)
    for (const a of sim.alerts.filter((x) => x.plant === p.id)) sim.act(a, 'restart')
    sim.seek(675)
    const of = (k: string) => sim.alerts.find((a) => a.plant === p.id && a.finding.kind === k)!
    expect(of('inverter').resolved).toBeDefined()
    expect(of('string').resolved).toBeUndefined()
  })

  it('volver atrás deshace lo que vino después', () => {
    const sim = new Simulation()
    sim.seek(600)
    const before = sim.energy[0]
    const p = clean(sim)
    sim.seek(660)
    sim.inject(p.id, 'inverter', 0, 0)
    sim.seek(600)
    expect(sim.energy[0]).toBeCloseTo(before, 9)
    expect(sim.faults.some((f) => f.byUser)).toBe(false)
  })

  it('una reparación se conserva al volver a un momento posterior, y se deshace si es anterior', () => {
    const sim = new Simulation()
    sim.seek(660)
    const p = clean(sim)
    sim.inject(p.id, 'inverter', 0, 0)
    sim.seek(665)
    sim.act(sim.alerts.find((a) => a.plant === p.id)!, 'restart')
    sim.seek(720)
    sim.seek(690)
    expect(sim.alerts.find((a) => a.plant === p.id)!.resolved).toBeLessThan(680)
    sim.seek(664)
    expect(sim.readings[p.id - 1].inverters[0].running).toBe(false)
  })
})

describe('contratos', () => {
  it('la compensación solo aparece si la proyección no alcanza', () => {
    const sim = new Simulation()
    sim.seek(640)
    const all = allContracts(sim)
    expect(all).toHaveLength(212)
    for (const c of all) expect(c.penalty > 0).toBe(c.ratio < 1)
    const risky = all.filter((c) => c.ratio < 1).length
    expect(risky).toBeGreaterThan(3)
    expect(risky).toBeLessThan(60)
  })
  it('lo que no se reparó sigue mañana', () => {
    const sim = new Simulation()
    sim.seek(DUSK)
    sim.nextDay()
    expect(sim.day).toBe(22)
    sim.seek(560)
    expect(sim.alerts.some((a) => a.since < 480)).toBe(true)
  })
})
