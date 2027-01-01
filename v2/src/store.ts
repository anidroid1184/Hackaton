import { useEffect, useSyncExternalStore } from 'react'
import { DUSK, Simulation } from './sim/simulation'

export const sim = new Simulation()
sim.seek(640)

/** Minutos simulados por segundo real. */
export const SPEEDS = [1, 5, 15] as const

let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches
let speed: number = 1
let stamp = 0
const listeners = new Set<() => void>()

export function changed() {
  stamp++
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** Vuelve a pintar el componente con cada cambio de la simulación. */
export function useSim() {
  useSyncExternalStore(subscribe, () => stamp)
  return { sim, playing, speed }
}

export function setPlaying(v: boolean) {
  playing = v && sim.minute < DUSK
  changed()
}
export function setSpeed(v: number) {
  speed = v
  changed()
}
export function seek(minute: number) {
  sim.seek(minute)
  if (sim.minute >= DUSK) playing = false
  changed()
}
export function nextDay() {
  sim.nextDay()
  sim.seek(400)
  playing = true
  changed()
}

/** Reloj de la simulación. Avanza a saltos de al menos 120 ms para no ahogar el celular. */
export function useClock() {
  useEffect(() => {
    let frame = 0
    let last = performance.now()
    let owed = 0
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      const dt = Math.min(0.5, (now - last) / 1000)
      if (now - last < 120) return
      last = now
      if (!playing) return
      owed += dt * speed
      const whole = Math.floor(owed)
      if (!whole) return
      owed -= whole
      seek(sim.minute + whole)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [])
}
