import { useMemo, useState } from 'react'
import { Curve } from '../Curve'
import { FleetMap } from '../FleetMap'
import { energy, pesos, power, pct } from '../format'
import { RULES } from '../sim/detector'
import { BRANDS, FLEET, type Plant } from '../sim/fleet'
import { useSim } from '../store'

const REGIONS = [...new Set(FLEET.map((p) => p.region))]
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function FleetView() {
  const { sim } = useSim()
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState('')
  const [brand, setBrand] = useState('')
  const [more, setMore] = useState(false)

  const match = useMemo(() => {
    const q = fold(query.trim())
    return (p: Plant) => (!region || p.region === region) && (!brand || p.brand === brand) && (!q || fold(`${p.name} ${p.city}`).includes(q))
  }, [query, region, brand])

  const active = sim.alerts.filter((a) => a.resolved === undefined)
  const byPlant = new Map(active.map((a) => [a.plant, a]))
  const now = sim.readings.reduce((s, r) => s + (r.online ? r.ac : 0), 0)
  const today = sim.energy.reduce((s, x) => s + x, 0)
  const money = FLEET.reduce((s, p, k) => s + sim.energy[k] * p.tariff, 0)
  const losing = active.reduce((s, a) => s + a.finding.lostKw * FLEET[a.plant - 1].tariff, 0)
  const affected = byPlant.size

  const rows = FLEET.filter(match).sort(
    (a, b) => Number(byPlant.has(b.id)) - Number(byPlant.has(a.id)) || (byPlant.get(b.id)?.finding.lostKw ?? 0) - (byPlant.get(a.id)?.finding.lostKw ?? 0) || b.kwp - a.kwp,
  )
  const shown = rows.slice(0, more ? rows.length : 12)

  return (
    <div className="fleet">
      <FleetMap dim={(p) => !match(p)} />
      <div className="side">
        <h1>{now < 1 ? '212 plantas esperan el sol' : `212 plantas dan ${power(now)}`}{affected ? ` y ${affected} ${affected === 1 ? 'pide' : 'piden'} atención` : ''}</h1>
        <dl className="figures">
          <div><dt>Energía de hoy</dt><dd>{energy(today)}</dd></div>
          <div><dt>Ahorro de hoy</dt><dd>{pesos(money)}</dd></div>
          <div className={losing > 0 ? 'bad' : ''}><dt>Se pierde por hora</dt><dd>{pesos(losing)}</dd></div>
        </dl>
        <Curve label="Potencia de toda la flota" actual={sim.curveActual} expected={sim.curveExpected} until={sim.minute} />
        <div className="filters">
          <input id="buscar" type="search" placeholder="Buscar planta o ciudad" aria-label="Buscar planta o ciudad" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select id="region" aria-label="Región" value={region} onChange={(e) => setRegion(e.target.value)}>
            <option value="">Todas las regiones</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
          <select id="marca" aria-label="Marca del inversor" value={brand} onChange={(e) => setBrand(e.target.value)}>
            <option value="">Todas las marcas</option>{BRANDS.map((b) => <option key={b}>{b}</option>)}
          </select>
        </div>
        <ul className="plants">
          {shown.map((p) => {
            const r = sim.readings[p.id - 1]
            const a = byPlant.get(p.id)
            const k = r.expected > 0.05 ? r.ac / r.expected : 0
            return (
              <li key={p.id}>
                <a href={`#planta-${p.id}`}>
                  <span className="who"><b>{p.name}</b><small>{a ? <em>{RULES[a.finding.kind].title}</em> : `${p.brand}, ${power(p.kwp)}`}</small></span>
                  <span className="bar" aria-hidden="true"><i className={a ? 'hot' : ''} style={{ width: `${r.online ? Math.min(100, k * 100) : 0}%` }} /></span>
                  <span className="val">{r.online ? power(r.ac) : 'Sin datos'}<small>{r.online && r.expected > 0.05 ? `al ${pct(Math.min(1, k))}` : ''}</small></span>
                </a>
              </li>
            )
          })}
        </ul>
        {!rows.length && <p className="empty">Ninguna planta coincide. <button className="link" onClick={() => { setQuery(''); setRegion(''); setBrand('') }}>Quitar los filtros</button></p>}
        {rows.length > 12 && <button className="ghost" onClick={() => setMore(!more)}>{more ? 'Ver menos' : `Ver las ${rows.length}`}</button>}
        <p className="note">El porcentaje compara con lo que la planta debería dar ahora. Plantas, clientes y clima simulados. El ahorro usa tarifas supuestas entre $660 y $890 por kWh.</p>
      </div>
    </div>
  )
}
