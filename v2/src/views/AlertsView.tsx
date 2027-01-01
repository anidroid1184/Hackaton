import { clock, energy, pesos, power, span, where } from '../format'
import { CONFIRM, RULES } from '../sim/detector'
import type { FaultKind } from '../sim/faults'
import { FLEET } from '../sim/fleet'
import type { Alert } from '../sim/simulation'
import { changed, useSim } from '../store'

export function AlertCard({ alert: a, minute, showPlant = true }: { alert: Alert; minute: number; showPlant?: boolean }) {
  const { sim } = useSim()
  const p = FLEET[a.plant - 1]
  const rule = RULES[a.finding.kind]
  const done = a.resolved !== undefined
  const busy = a.work && !a.work.result && !done
  const act = (kind: 'restart' | 'crew') => { sim.act(a, kind); changed() }
  return (
    <article className={`alert ${done ? 'done' : ''}`}>
      <div className="alert-head">
        <h3>{rule.title}</h3>
        {!done && a.finding.lostKw > 0 && <strong>{pesos(a.finding.lostKw * p.tariff)}<small> por hora</small></strong>}
      </div>
      {showPlant && <p className="alert-plant"><a href={`#planta-${p.id}`}>{p.name}</a> {where(a.finding.inverter, a.finding.string)}</p>}
      {!showPlant && <p className="alert-plant">{where(a.finding.inverter, a.finding.string)}</p>}
      <p>{a.finding.evidence}</p>
      <p className="when">
        {done
          ? `Resuelta a las ${clock(a.resolved!)}, tras ${span(a.resolved! - a.since)}. Se perdieron ${energy(a.lostKwh)}.`
          : `Detectada a las ${clock(a.detected)}, ${span(a.detected - a.since + 1)} después de la primera lectura rara.${a.finding.lostKw > 0 ? ` Faltan ${power(a.finding.lostKw)}.` : ''}`}
      </p>
      {!done && (
        <>
          <p className="fix">{rule.fix}</p>
          {busy ? (
            <p className="busy" role="status">{a.work!.kind === 'restart' ? 'Reiniciando' : 'Cuadrilla en camino'}, termina cerca de las {clock(a.work!.eta)} ({span(Math.max(1, a.work!.eta - minute))}).</p>
          ) : (
            <div className="actions">
              {['inverter', 'grid'].includes(a.finding.kind) && <button className={a.finding.kind === 'inverter' ? 'main' : ''} onClick={() => act('restart')}>Reiniciar a distancia</button>}
              <button className={a.finding.kind === 'inverter' ? '' : 'main'} onClick={() => act('crew')}>Enviar cuadrilla</button>
            </div>
          )}
        </>
      )}
      {a.work?.result && <p className="result">{a.work.result}</p>}
    </article>
  )
}

export function AlertsView() {
  const { sim } = useSim()
  const active = sim.alerts.filter((a) => a.resolved === undefined)
    .sort((a, b) => b.finding.lostKw * FLEET[b.plant - 1].tariff - a.finding.lostKw * FLEET[a.plant - 1].tariff)
  const done = sim.alerts.filter((a) => a.resolved !== undefined).reverse()
  const slowest = Math.max(0, ...sim.alerts.map((a) => a.detected - a.since + 1))
  return (
    <div className="page">
      <h1>{active.length ? `${active.length} ${active.length === 1 ? 'alerta activa' : 'alertas activas'}, primero la que más plata pierde` : 'Todo en orden por ahora'}</h1>
      <p className="lead">{sim.alerts.length ? `Hoy ninguna falla tardó más de ${span(slowest)} en confirmarse. La meta es menos de 5 minutos.` : 'Todavía no hay alertas hoy. Deja correr el día o provoca una falla en cualquier planta.'}</p>
      <div className="alerts">{active.map((a) => <AlertCard key={a.key + a.since} alert={a} minute={sim.minute} />)}</div>
      {done.length > 0 && <><h2>Resueltas hoy</h2><div className="alerts">{done.map((a) => <AlertCard key={a.key + a.since} alert={a} minute={sim.minute} />)}</div></>}
      <h2>Cómo decide el sistema</h2>
      <p className="lead">Cada minuto compara lo que mide con lo que la planta debería dar con esa luz y esa temperatura. Una nube baja las dos cosas a la vez, por eso no dispara alertas.</p>
      <dl className="rules">
        {(Object.keys(RULES) as FaultKind[]).map((k) => (
          <div key={k}><dt>{RULES[k].title}</dt><dd>{RULES[k].rule} <span>Se confirma con {CONFIRM[k]} lecturas seguidas.</span></dd></div>
        ))}
      </dl>
    </div>
  )
}
