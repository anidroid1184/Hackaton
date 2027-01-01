import { useEffect, useRef, useState } from 'react'
import { Curve } from '../Curve'
import { energy, num, pct, pesos, power } from '../format'
import { IVChart } from '../IVChart'
import { PlantScene } from '../scene3d'
import { curve, type Point } from '../sim/electrical'
import { FAULT_LABEL, type FaultKind } from '../sim/faults'
import { DIALECT, FLEET, type Plant } from '../sim/fleet'
import { DIRT_LIGHT, shadeFor, WIRING } from '../sim/plant'
import { DAWN, DUSK, SLOTS } from '../sim/simulation'
import { changed, setPlaying, useSim } from '../store'
import { AlertCard } from './AlertsView'

export default function PlantView({ plant: p }: { plant: Plant }) {
  const { sim } = useSim()
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<PlantScene | null>(null)
  const [selected, setSelected] = useState(0)
  const [broken, setBroken] = useState(false)
  const r = sim.readings[p.id - 1]
  const alerts = sim.alerts.filter((a) => a.plant === p.id)
  const active = alerts.filter((a) => a.resolved === undefined)
  const live = sim.faults.filter((f) => f.plant === p.id && f.start <= sim.minute && f.end > sim.minute)
  const inverter = Math.floor(selected / p.strings)
  const string = selected % p.strings
  const micro = p.modules === 1

  useEffect(() => {
    try {
      const s = new PlantScene(canvas.current!, p, setSelected)
      scene.current = s
      return () => { s.dispose(); scene.current = null }
    } catch {
      setBroken(true)
    }
  }, [p])

  useEffect(() => {
    const alarmed = new Set<number>()
    for (const a of active) {
      const { inverter: n, string: s } = a.finding
      if (n < 0) continue
      for (let k = 0; k < p.strings; k++) if (s < 0 || s === k) alarmed.add(n * p.strings + k)
    }
    const shade = live.find((f) => f.kind === 'shade')
    scene.current?.update({
      day: sim.day, minute: sim.minute, reading: r, selected, alarmed,
      dirty: live.some((f) => f.kind === 'dirt'),
      shaded: shade ? shade.inverter * p.strings + shade.string : -1,
    })
  })

  const inject = (kind: FaultKind) => {
    sim.inject(p.id, kind, inverter, string)
    if (sim.minute < DUSK) setPlaying(true)
    changed()
  }

  const mine = live.filter((f) => (f.kind === 'string' || f.kind === 'shade') && f.inverter === inverter && f.string === string)
  const dirty = live.some((f) => f.kind === 'dirt')
  const ideal = curve(p.modules, r.g, r.tc)
  const real: Point[] = mine.some((f) => f.kind === 'string')
    ? []
    : curve(p.modules, r.g * (dirty ? DIRT_LIGHT : 1), r.tc, mine.some((f) => f.kind === 'shade') ? shadeFor(p) : undefined).map((q) => ({ v: q.v, i: q.i * WIRING }))
  const st = r.inverters[inverter].strings[string]
  const inv = r.inverters[inverter]
  const day = sim.plantCurve[p.id - 1]
  const pick = (o: number) => Float32Array.from({ length: SLOTS }, (_, k) => day[k * 2 + o])
  const names = DIALECT[p.brand]
  const ratio = r.expected > 0.05 ? r.ac / r.expected : 0
  const pending = live.filter((f) => f.byUser && !active.some((a) => a.finding.kind === f.kind))

  return (
    <div className="plant">
      <div className="stage">
        <canvas ref={canvas} aria-label={`Planta ${p.name} en 3D. Toca una fila de paneles para medirla.`} />
        {broken && <p className="nogl">Este navegador no pudo abrir el 3D. Las medidas y las fallas de abajo funcionan igual.</p>}
        <div className="stage-top">
          <h1>{p.name}</h1>
          <p>{p.kwp.toFixed(1).replace('.', ',')} kWp, {p.inverters} {micro ? 'microinversores' : p.inverters === 1 ? 'inversor' : 'inversores'} {p.brand}, {p.city}</p>
        </div>
        <div className="zoom">
          <button onClick={() => scene.current?.zoom(0.82)} aria-label="Acercar">+</button>
          <button onClick={() => scene.current?.zoom(1.22)} aria-label="Alejar">−</button>
        </div>
        <dl className="live">
          <div><dt>Entrega</dt><dd>{r.online ? power(r.ac) : 'Sin datos'}</dd></div>
          <div><dt>Debería dar</dt><dd>{power(r.expected)}</dd></div>
          <div><dt>Luz</dt><dd>{r.online ? `${num(r.g, 0)} W/m²` : 'Sin datos'}</dd></div>
          <div><dt>Celda</dt><dd>{r.online ? `${num(r.tc, 0)} °C` : 'Sin datos'}</dd></div>
        </dl>
      </div>

      <div className="columns">
        <section>
          <h2>Provoca una falla</h2>
          <p className="lead">Se aplica al {micro ? 'panel' : 'string'} elegido y el sistema tiene que descubrirla solo con las medidas.</p>
          <div className="faults">
            {(Object.keys(FAULT_LABEL) as FaultKind[]).map((k) => (
              <button key={k} disabled={live.some((f) => f.kind === k && (['dirt', 'grid', 'comms'].includes(k) || (f.inverter === inverter && (k === 'inverter' || f.string === string)))) || sim.minute >= DUSK} onClick={() => inject(k)}>{FAULT_LABEL[k]}</button>
            ))}
          </div>
          {live.some((f) => f.byUser) && <button className="link" onClick={() => { sim.clear(p.id); changed() }}>Quitar mis fallas</button>}
          {pending.length > 0 && <p className="busy" role="status">{r.g < 90 ? 'Hay muy poca luz para comparar. Avanza el día y el sistema la encontrará.' : 'Revisando las lecturas de cada minuto…'}</p>}
          <div className="alerts one" aria-live="polite">{[...active].reverse().map((a) => <AlertCard key={a.key + a.since} alert={a} minute={sim.minute} showPlant={false} />)}</div>
          {!active.length && !pending.length && <p className="okay">{alerts.length ? 'Las alertas de hoy ya se resolvieron.' : 'Sin alertas hoy.'} {ratio > 0 && r.online ? `Da el ${pct(Math.min(1, ratio))} de lo esperado.` : ''}</p>}
        </section>

        <section>
          <h2>{micro ? 'Panel' : 'String'} {string + 1} del {micro ? 'microinversor' : 'inversor'} {inverter + 1}</h2>
          <div className="strings" role="group" aria-label="Elegir string">
            {r.inverters.flatMap((x, n) => x.strings.map((s, k) => {
              const id = n * p.strings + k
              const bad = active.some((a) => a.finding.inverter === n && (a.finding.string < 0 || a.finding.string === k))
              return <button key={id} aria-pressed={id === selected} className={bad ? 'hot' : ''} onClick={() => setSelected(id)} aria-label={`Inversor ${n + 1}, string ${k + 1}${bad ? ', con alerta' : ''}`}>{n + 1}.{k + 1}<small>{r.online ? `${num(s.i)} A` : '?'}</small></button>
            }))}
          </div>
          {r.online ? (
            <>
              {r.g < 5 ? <p className="busy">Sin sol no hay curva que medir. Mueve la hora hacia el mediodía.</p> : <IVChart ideal={ideal} real={real} work={st} />}
              <p className="key"><i className="k-act" />Curva actual <i className="k-exp" />Curva sana con esta luz</p>
              <dl className="figures small">
                <div><dt>Voltaje</dt><dd>{num(st.v, 0)} V</dd></div>
                <div><dt>Corriente</dt><dd>{num(st.i)} A</dd></div>
                <div><dt>Potencia</dt><dd>{power((st.v * st.i) / 1000)}</dd></div>
              </dl>
              <p className="note">El rectángulo es la potencia que se aprovecha. El inversor busca el punto donde es más grande.</p>
            </>
          ) : <p className="busy">Sin comunicación no hay medidas que mostrar. La planta puede seguir generando: los datos llegan cuando vuelva la señal.</p>}
        </section>

        <section>
          <Curve label="Potencia de hoy" actual={pick(0)} expected={pick(1)} until={Math.max(DAWN, sim.minute)} />
          <dl className="figures small">
            <div><dt>Energía de hoy</dt><dd>{energy(sim.energy[p.id - 1])}</dd></div>
            <div><dt>Ahorro de hoy</dt><dd>{pesos(sim.energy[p.id - 1] * p.tariff)}</dd></div>
          </dl>
          <h3>La misma medida, otro nombre</h3>
          <p className="note">Cada marca llama distinto a sus datos. Aquí llegan de {p.brand} y quedan en un solo idioma.</p>
          <table>
            <thead><tr><th>{p.brand} dice</th><th>Se guarda como</th></tr></thead>
            <tbody>
              <tr><td><code>{names.power}</code> {names.unit === 'W' ? `${num(inv.ac * 1000, 0)} W` : `${num(inv.ac, 2)} kW`}</td><td>Potencia {num(inv.ac, 2)} kW</td></tr>
              <tr><td><code>{names.volts}</code> {num(inv.vac)}</td><td>Voltaje AC {num(inv.vac)} V</td></tr>
              <tr><td><code>{names.hz}</code> {num(inv.hz, 2)}</td><td>Frecuencia {num(inv.hz, 2)} Hz</td></tr>
            </tbody>
          </table>
          <nav className="neighbours" aria-label="Otras plantas">
            <a href={`#planta-${p.id === 1 ? FLEET.length : p.id - 1}`}>Planta anterior</a>
            <a href={`#planta-${(p.id % FLEET.length) + 1}`}>Planta siguiente</a>
          </nav>
        </section>
      </div>
    </div>
  )
}
