import { lazy, Suspense, useEffect, useState } from 'react'
import { FLEET } from './sim/fleet'
import { TimeBar } from './TimeBar'
import { useClock, useSim } from './store'
import { AlertsView } from './views/AlertsView'
import { ContractsView } from './views/ContractsView'
import { FleetView } from './views/FleetView'

const PlantView = lazy(() => import('./views/PlantView'))

const readHash = () => location.hash.slice(1) || 'flota'
/** Planta que se abre por defecto: una industrial, que se ve mejor en 3D. */
const SHOWCASE = FLEET.find((p) => p.kind === 'Industria' && p.city === 'Cartago') ?? FLEET[0]

const ICONS: Record<string, string> = {
  flota: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.500C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  planta: 'M3 17 7 6h14l-4 11zM9.5 6 6 17M14.5 6 11 17M5 11.500h14M10 17v4',
  alertas: 'M12 4 2.5 20h19zM12 10v4.500M12 17.200v.3',
  contratos: 'M6 3h9l4 4v14H6zM9.5 13l2 2 4-4.5',
}

export function App() {
  useClock()
  const { sim } = useSim()
  const [hash, setHash] = useState(readHash)
  const [lastPlant, setLastPlant] = useState(SHOWCASE.id)

  useEffect(() => {
    const on = () => setHash(readHash())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])

  const [view, id] = hash.split('-')
  const plant = view === 'planta' ? (FLEET[Number(id) - 1] ?? FLEET[lastPlant - 1]) : null
  useEffect(() => {
    if (plant) setLastPlant(plant.id)
    scrollTo(0, 0)
  }, [view, plant])

  const active = sim.alerts.filter((a) => a.resolved === undefined).length
  const tabs: [string, string, string][] = [
    ['flota', 'Flota', '#flota'],
    ['planta', 'Planta', `#planta-${lastPlant}`],
    ['alertas', 'Alertas', '#alertas'],
    ['contratos', 'Contratos', '#contratos'],
  ]
  const current = ['flota', 'planta', 'alertas', 'contratos'].includes(view) ? view : 'flota'

  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="#flota" aria-label="Mediodía, ir a la flota">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 20a11 11 0 0 1 22 0z" fill="#ffd21f" /><path d="M2 24h28" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
          Mediodía
        </a>
        <nav aria-label="Secciones">
          {tabs.map(([key, label, href]) => (
            <a key={key} href={href} aria-current={current === key ? 'page' : undefined}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[key]} /></svg>
              <span>{label}</span>
              {key === 'alertas' && active > 0 && <b className="count" aria-label={`${active} activas`}>{active}</b>}
            </a>
          ))}
        </nav>
      </header>
      <main>
        {current === 'flota' && <FleetView />}
        {current === 'planta' && (
          <Suspense fallback={<p className="loading">Armando la planta en 3D…</p>}>
            <PlantView key={(plant ?? FLEET[0]).id} plant={plant ?? FLEET[0]} />
          </Suspense>
        )}
        {current === 'alertas' && <AlertsView />}
        {current === 'contratos' && <ContractsView />}
      </main>
      <TimeBar />
    </div>
  )
}
