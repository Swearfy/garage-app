import type { Mark } from '../db'
import { measureGeom } from '../lib/flattenMarks'

/** Draws marks over a photo. Each mark gets a dark outline so it shows on any background. */
export function PhotoMarks({ marks, width, height }: { marks: Mark[]; width: number; height: number }) {
  const sw = Math.max(width, height) / 160   // stroke scales with the photo
  const fs = sw * 7
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
      {marks.map((m, i) => (
        <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
          {[{ c: 'rgba(0,0,0,0.75)', w: sw * 2.2 }, { c: m.color, w: sw }].map((l, k) => {
            if (m.kind === 'arrow') {
              const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), h = sw * 6
              const p = (d: number) => `${m.x2 - h * Math.cos(a + d)},${m.y2 - h * Math.sin(a + d)}`
              return <g key={k} stroke={l.c} strokeWidth={l.w}><line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} /><polyline points={`${p(0.5)} ${m.x2},${m.y2} ${p(-0.5)}`} /></g>
            }
            if (m.kind === 'measure') {
              const g = measureGeom(m, sw, width)
              return (
                <g key={k}>
                  <g stroke={l.c} strokeWidth={l.w}>{g.lines.map(([a, b, c, d], n) => <line key={n} x1={a} y1={b} x2={c} y2={d} />)}</g>
                  {m.label && <text x={g.lx} y={g.ly} fontSize={fs} fontWeight={700} fontFamily="Atkinson Hyperlegible, sans-serif" textAnchor={g.anchor} dominantBaseline="middle"
                    fill={k ? m.color : 'none'} stroke={k ? 'none' : l.c} strokeWidth={k ? 0 : sw * 1.6} paintOrder="stroke">{m.label}</text>}
                </g>
              )
            }
            if (m.kind === 'circle') return <circle key={k} cx={m.cx} cy={m.cy} r={m.r} stroke={l.c} strokeWidth={l.w} />
            if (m.kind === 'pen') return <polyline key={k} points={m.points.join(' ')} stroke={l.c} strokeWidth={l.w} />
            return (
              <text key={k} x={m.x} y={m.y} fontSize={fs} fontWeight={700} fontFamily="Atkinson Hyperlegible, sans-serif"
                fill={k ? m.color : 'none'} stroke={k ? 'none' : l.c} strokeWidth={k ? 0 : sw * 1.6} paintOrder="stroke">{m.text}</text>
            )
          })}
        </g>
      ))}
    </svg>
  )
}
