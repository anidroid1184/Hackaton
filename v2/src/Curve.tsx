import { useEffect, useRef, useState } from 'react'
import { clock, power } from './format'
import { DAWN, DUSK, SLOT, SLOTS } from './sim/simulation'

interface Props {
  actual: ArrayLike<number>
  expected: ArrayLike<number>
  /** Último dato disponible. */
  until: number
  label: string
}

export function useWidth<T extends Element>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(ref.current!)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/** Curva de potencia del día: medida contra esperada. */
export function Curve({ actual, expected, until, label }: Props) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const h = 200
  const pad = { l: 4, r: 4, t: 26, b: 24 }
  const last = Math.min(SLOTS - 1, Math.floor((until - DAWN) / SLOT))
  let peak = 1
  for (let k = 0; k <= last; k++) peak = Math.max(peak, expected[k] || 0, actual[k] || 0)
  const x = (k: number) => pad.l + (k / (SLOTS - 1)) * (w - pad.l - pad.r)
  const y = (v: number) => h - pad.b - (v / (peak * 1.05)) * (h - pad.t - pad.b)
  const path = (d: ArrayLike<number>) => {
    let s = ''
    let pen = 'M'
    for (let k = 0; k <= last; k++) {
      if (Number.isNaN(d[k])) { pen = 'M'; continue }
      s += `${pen}${x(k).toFixed(1)} ${y(d[k]).toFixed(1)}`
      pen = 'L'
    }
    return s
  }
  const line = path(actual)
  const gaps = line.split('M').length > 2
  const at = hover === null ? null : Math.min(last, hover)
  return (
    <figure className="curve" ref={ref}>
      <figcaption>
        {label}
        <span className="key"><i className="k-act" />Medida <i className="k-exp" />Esperada</span>
      </figcaption>
      {w > 0 && (
        <svg
          width={w} height={h} role="img" aria-label={`${label}: ${power(actual[last] || 0)} medidos, ${power(expected[last] || 0)} esperados a las ${clock(until)}`}
          onPointerMove={(e) => setHover(Math.max(0, Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - pad.l) / (w - pad.l - pad.r)) * (SLOTS - 1))))}
          onPointerLeave={() => setHover(null)}
        >
          <line x1={0} x2={w} y1={h - pad.b} y2={h - pad.b} className="axis" />
          {[6, 9, 12, 15, 18].map((t) => (
            <text key={t} x={x((t * 60 - DAWN) / SLOT)} y={h - 6} textAnchor={t === 18 ? 'end' : t === 6 ? 'start' : 'middle'}>{t % 12 || 12} {t < 12 ? 'a. m.' : 'p. m.'}</text>
          ))}
          <line x1={0} x2={w} y1={y(peak)} y2={y(peak)} className="grid" />
          <text x={2} y={y(peak) - 6}>{power(peak)}</text>
          {!gaps && line && <path d={`${line}L${x(last)} ${h - pad.b}L${x(0)} ${h - pad.b}Z`} className="fill" />}
          <path d={path(expected)} className="exp" />
          <path d={line} className="act" />
          {!Number.isNaN(actual[last]) && <circle cx={x(last)} cy={y(actual[last] || 0)} r={4.5} className="dot" />}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={pad.t} y2={h - pad.b} className="cross" />}
        </svg>
      )}
      {at !== null && (
        <div className="tip" style={{ left: Math.min(Math.max(0, x(at) - 75), w - 160), top: 30 }}>
          <b>{clock(Math.min(DUSK, DAWN + at * SLOT))}</b>
          <span>Medida {Number.isNaN(actual[at]) ? 'sin datos' : power(actual[at] || 0)}</span>
          <span>Esperada {power(expected[at] || 0)}</span>
        </div>
      )}
    </figure>
  )
}
