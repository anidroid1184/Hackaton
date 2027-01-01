import { useState } from 'react'
import { energy, int, pct, pesos } from '../format'
import { allContracts, CO2_PER_KWH, MIN_UPTIME, type Contract } from '../sim/contracts'
import { DAYS } from '../sim/simulation'
import { useSim } from '../store'

/** La vista previa privada corre en un marco que no deja imprimir ni descargar. */
const CAN_EXPORT = import.meta.env.VITE_PREVIEW !== '1'

function download(rows: Contract[], day: number) {
  const head = 'planta;ciudad;marca;kWp;prometido_kWh;medido_kWh;proyeccion_kWh;cumplimiento;disponibilidad;compensacion_COP'
  const body = rows.map((c) => [c.plant.name, c.plant.city, c.plant.brand, c.plant.kwp.toFixed(1), c.promised.toFixed(0), c.soFar.toFixed(0), c.projected.toFixed(0), c.ratio.toFixed(3), c.uptime.toFixed(3), c.penalty.toFixed(0)].join(';'))
  const url = URL.createObjectURL(new Blob(['\ufeff' + [head, ...body].join('\n')], { type: 'text/csv' }))
  Object.assign(document.createElement('a'), { href: url, download: `contratos-dia-${day}.csv` }).click()
  URL.revokeObjectURL(url)
}

export function ContractsView() {
  const { sim } = useSim()
  const [filter, setFilter] = useState<'en riesgo' | 'justo' | 'bien'>('en riesgo')
  const [open, setOpen] = useState<number | null>(null)
  const [limit, setLimit] = useState(20)
  const all = allContracts(sim).sort((a, b) => b.penalty - a.penalty || a.ratio - b.ratio)
  const risky = all.filter((c) => c.status === 'en riesgo')
  const total = risky.reduce((s, c) => s + c.penalty, 0)
  const rows = all.filter((c) => c.status === filter)
  const report = open === null ? undefined : all.find((c) => c.plant.id === open)
  const count = (s: Contract['status']) => all.filter((c) => c.status === s).length

  return (
    <div className="page">
      <h1>{risky.length ? `${risky.length} contratos no llegan a su meta y costarían ${pesos(total)}` : 'Todos los contratos llegan a su meta'}</h1>
      <p className="lead">Proyección al cierre del mes, con {sim.day - 1} días medidos y lo que va de hoy. Quedan {DAYS - sim.day} días para corregir.</p>
      <div className="seg" role="group" aria-label="Filtrar contratos">
        {(['en riesgo', 'justo', 'bien'] as const).map((s) => (
          <button key={s} aria-pressed={filter === s} onClick={() => { setFilter(s); setLimit(20) }}>{{ 'en riesgo': 'En riesgo', justo: 'Justos', bien: 'Bien' }[s]} <b>{count(s)}</b></button>
        ))}
        {CAN_EXPORT && <button className="export" onClick={() => download(all, sim.day)}>Descargar los 212 en CSV</button>}
      </div>
      {report && <Report c={report} day={sim.day} close={() => setOpen(null)} />}
      <ul className="contracts">
        {rows.slice(0, limit).map((c) => (
          <li key={c.plant.id}>
            <button onClick={() => { setOpen(c.plant.id); scrollTo({ top: 0 }) }} aria-label={`Ver informe de ${c.plant.name}`}>
              <span className="who"><b>{c.plant.name}</b><small>{energy(c.projected)} de {energy(c.promised)}</small></span>
              <span className="meta" aria-hidden="true"><i className={c.ratio < 1 ? 'hot' : ''} style={{ width: `${Math.min(100, c.ratio * 80)}%` }} /><u /></span>
              <span className="val">{pct(c.ratio, 1)}<small>{c.penalty ? pesos(c.penalty) : c.uptime < MIN_UPTIME ? `disponible ${pct(c.uptime, 1)}` : 'sin compensación'}</small></span>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > limit && <button className="ghost" onClick={() => setLimit(rows.length)}>Ver los {rows.length}</button>}
      {!rows.length && <p className="empty">No hay contratos en este grupo.</p>}
      <p className="note">La línea vertical marca la meta. Contratos simulados: la compensación se estima como la energía que falta por la tarifa de cada planta.</p>
    </div>
  )
}

function Report({ c, day, close }: { c: Contract; day: number; close: () => void }) {
  const p = c.plant
  const items: [string, string][] = [
    ['Energía entregada', energy(c.soFar)],
    ['Ahorro acumulado', pesos(c.soFar * p.tariff)],
    ['Disponibilidad', pct(c.uptime, 1)],
    ['CO₂ evitado', `${int(c.soFar * CO2_PER_KWH)} kg`],
  ]
  return (
    <section className="report" aria-label={`Informe de ${p.name}`}>
      <div className="report-head">
        <div><h2>{p.name}</h2><p>Informe de marzo, hasta el día {day}. {p.brand}, {p.kwp.toFixed(1).replace('.', ',')} kWp en {p.city}.</p></div>
        <button className="noprint" onClick={close}>Cerrar</button>
      </div>
      <dl className="figures">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="verdict">{c.ratio >= 1
        ? `La planta va a cumplir: se proyectan ${energy(c.projected)} y el compromiso es ${energy(c.promised)}.`
        : `A este ritmo faltarían ${energy(c.promised - c.projected)} para los ${energy(c.promised)} comprometidos. Compensación estimada: ${pesos(c.penalty)}.`}</p>
      <div className="actions noprint">
        <a className="button main" href={`#planta-${p.id}`}>Ver la planta</a>
        {CAN_EXPORT && <button onClick={() => print()}>Imprimir o guardar en PDF</button>}
      </div>
    </section>
  )
}
