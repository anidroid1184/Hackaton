import { useWidth } from './Curve'
import { num } from './format'
import type { Point } from './sim/electrical'

/** Curva I-V del string: la que debería tener y la que tiene, con el punto de trabajo. */
export function IVChart({ ideal, real, work }: { ideal: Point[]; real: Point[]; work: Point }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const h = 210
  const pad = { l: 36, r: 12, t: 22, b: 34 }
  const vMax = Math.max(50, ...ideal.map((p) => p.v)) * 1.06
  const iMax = Math.max(4, ...ideal.map((p) => p.i)) * 1.12
  const x = (v: number) => pad.l + (v / vMax) * (w - pad.l - pad.r)
  const y = (i: number) => h - pad.b - (i / iMax) * (h - pad.t - pad.b)
  const path = (d: Point[]) => d.map((p, k) => `${k ? 'L' : 'M'}${x(p.v).toFixed(1)} ${y(p.i).toFixed(1)}`).join('')
  const step = vMax > 400 ? 200 : vMax > 150 ? 100 : 20
  const ticks = Array.from({ length: Math.floor(vMax / step) }, (_, k) => (k + 1) * step)
  return (
    <div className="curve iv" ref={ref}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`Curva corriente contra voltaje. Trabaja en ${num(work.v, 0)} voltios y ${num(work.i)} amperios.`}>
          {[5, 10].filter((i) => i < iMax).map((i) => <g key={i}><line x1={pad.l} x2={w - pad.r} y1={y(i)} y2={y(i)} className="grid" /><text x={pad.l - 6} y={y(i) + 4} textAnchor="end">{i} A</text></g>)}
          <line x1={pad.l} x2={w - pad.r} y1={h - pad.b} y2={h - pad.b} className="axis" />
          {ticks.map((v) => <text key={v} x={x(v)} y={h - 14} textAnchor="middle">{v} V</text>)}
          <path d={path(ideal)} className="exp" />
          <path d={path(real)} className="act" />
          <rect x={x(0)} y={y(work.i)} width={Math.max(0, x(work.v) - x(0))} height={Math.max(0, y(0) - y(work.i))} className="area" />
          <circle cx={x(work.v)} cy={y(work.i)} r={5} className="dot" />
        </svg>
      )}
    </div>
  )
}
