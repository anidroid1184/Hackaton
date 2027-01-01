import { useEffect, useRef, useState } from 'react'
import { clock } from './format'
import { DAWN, DAYS, DUSK } from './sim/simulation'
import { nextDay, seek, setPlaying, setSpeed, SPEEDS, useSim } from './store'

/** Reloj del día simulado: reproducir, velocidad y deslizador. */
export function TimeBar() {
  const { sim, playing, speed } = useSim()
  const [drag, setDrag] = useState<number | null>(null)
  const timer = useRef(0)
  const over = sim.minute >= DUSK
  const shown = drag ?? sim.minute

  useEffect(() => () => clearTimeout(timer.current), [])
  const move = (m: number) => {
    setDrag(m)
    clearTimeout(timer.current)
    // Recalcular hacia atrás cuesta; se espera a que el dedo se detenga.
    timer.current = window.setTimeout(() => {
      seek(m)
      setDrag(null)
    }, 160)
  }

  return (
    <section className="timebar" aria-label="Hora simulada">
      <button className="play" id="play" onClick={() => setPlaying(!playing)} disabled={over} aria-label={playing ? 'Pausar' : 'Reproducir'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={playing ? 'M7 5h3.500v14H7zM13.5 5H17v14h-3.500z' : 'M8 5l11 7-11 7z'} /></svg>
      </button>
      <div className="now">
        <strong>{clock(shown)}</strong>
        <span>{sim.day} de marzo</span>
      </div>
      <input
        id="hora" type="range" min={DAWN} max={DUSK} value={shown} aria-label="Hora del día" aria-valuetext={clock(shown)}
        style={{ '--at': `${((shown - DAWN) / (DUSK - DAWN)) * 100}%` } as React.CSSProperties}
        onChange={(e) => move(Number(e.target.value))}
      />
      {over ? (
        <button className="next" onClick={nextDay} disabled={sim.day >= DAYS}>{sim.day >= DAYS ? 'Fin del mes' : 'Día siguiente'}</button>
      ) : (
        <>
          <button className="cycle" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed as 1) + 1) % SPEEDS.length])} aria-label={`Velocidad ${speed}×, tocar para cambiar`}>{speed}×</button>
        <div className="speeds" role="group" aria-label="Velocidad">
          {SPEEDS.map((s) => (
            <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)} title={`${s} minutos por segundo`}>{s}×</button>
          ))}
        </div>
        </>
      )}
    </section>
  )
}
