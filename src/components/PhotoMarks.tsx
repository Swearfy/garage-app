import { GRID_MINOR, GRID_MAJOR, GRID_DOT } from '../lib/marks'
import type { Mark, SketchGrid } from '../db'
import { fontOf, labelBox, measureGeom, penPath, sizeLabel, strokeOf } from '../lib/marks'

const OUT = 'rgba(0,0,0,0.75)'
const FONT = 'Atkinson Hyperlegible, Inter Variable, sans-serif'

/** A label on a dark rounded box, in the mark's colour (direction B). */
function Label({ text, x, y, fs, color, anchor, baseline }: { text: string; x: number; y: number; fs: number; color: string; anchor: 'start' | 'middle' | 'end'; baseline: 'middle' | 'alphabetic' }) {
  const b = labelBox(text, x, y, fs, anchor, baseline)
  return (
    <g>
      <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={b.r} fill="#000000B8" />
      <text x={x} y={y} fontSize={fs} fontWeight={700} fontFamily={FONT} textAnchor={anchor} dominantBaseline={baseline === 'middle' ? 'middle' : undefined} fill={color}>{text}</text>
    </g>
  )
}

/** Draws marks over a photo or sketch (and a sketch's grid). Lines get a dark outline so they show on any background. */
export function PhotoMarks({ marks, width, height, grid }: { marks: Mark[]; width: number; height: number; grid?: SketchGrid }) {
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
      {grid && grid.style !== 'plain' && (
        <>
          <defs>
            {/* Vera R13: grid strong enough to snap by eye; every 5th line brighter. */}
            <pattern id="sk-grid" width={grid.cell * 5} height={grid.cell * 5} patternUnits="userSpaceOnUse">
              {grid.style === 'squares'
                ? <>{[1, 2, 3, 4].map((k) => <path key={k} d={`M ${k * grid.cell} 0 V ${grid.cell * 5} M 0 ${k * grid.cell} H ${grid.cell * 5}`} stroke={GRID_MINOR} strokeWidth={1.5} />)}
                    <path d={`M ${grid.cell * 5} 0 L 0 0 0 ${grid.cell * 5}`} fill="none" stroke={GRID_MAJOR} strokeWidth={2} /></>
                : <>{[0, 1, 2, 3, 4].flatMap((a) => [0, 1, 2, 3, 4].map((b) => <circle key={`${a}-${b}`} cx={a * grid.cell} cy={b * grid.cell} r={a === 0 && b === 0 ? 3.5 : 2.5} fill={a === 0 && b === 0 ? GRID_MAJOR : GRID_DOT} />))}</>}
            </pattern>
          </defs>
          <rect width={width} height={height} fill="url(#sk-grid)" />
        </>
      )}
      {marks.map((m, i) => {
        const sw = strokeOf(width, height, m), fs = fontOf(width, height, m)
        if (m.kind === 'text') return <Label key={i} text={m.text} x={m.x} y={m.y} fs={fs} color={m.color} anchor="start" baseline="alphabetic" />
        if (m.kind === 'pen') {
          const d = penPath(m.points, sw)
          return <path key={i} d={d} fill={m.color} stroke={OUT} strokeWidth={sw * 0.5} paintOrder="stroke" />
        }
        return (
          <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
            {[{ c: OUT, w: sw * 2.2 }, { c: m.color, w: sw }].map((l, k) => {
              if (m.kind === 'arrow') {
                const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), h = sw * 6
                const p = (d: number) => `${m.x2 - h * Math.cos(a + d)},${m.y2 - h * Math.sin(a + d)}`
                return <g key={k} stroke={l.c} strokeWidth={l.w}><line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} /><polyline points={`${p(0.5)} ${m.x2},${m.y2} ${p(-0.5)}`} /></g>
              }
              if (m.kind === 'measure') return <g key={k} stroke={l.c} strokeWidth={l.w}>{measureGeom(m, sw, width, fs).lines.map(([a, b, c, d], n) => <line key={n} x1={a} y1={b} x2={c} y2={d} />)}</g>
              if (m.kind === 'line') return <line key={k} x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke={l.c} strokeWidth={l.w} />
              if (m.kind === 'box') return <rect key={k} x={Math.min(m.x, m.x + m.w)} y={Math.min(m.y, m.y + m.h)} width={Math.abs(m.w)} height={Math.abs(m.h)} stroke={l.c} strokeWidth={l.w} />
              return <circle key={k} cx={m.cx} cy={m.cy} r={m.r} stroke={l.c} strokeWidth={l.w} />
            })}
            {/* Sketch pad: lines and boxes print their size from the grid's scale. */}
            {grid && grid.style !== 'plain' && m.kind === 'line' && <Label text={sizeLabel(Math.hypot(m.x2 - m.x1, m.y2 - m.y1), grid)} x={(m.x1 + m.x2) / 2} y={(m.y1 + m.y2) / 2 - fs * 1.1} fs={fs} color={m.color} anchor="middle" baseline="middle" />}
            {grid && grid.style !== 'plain' && m.kind === 'box' && <Label text={`${sizeLabel(Math.abs(m.w), grid)} × ${sizeLabel(Math.abs(m.h), grid)}`} x={Math.min(m.x, m.x + m.w) + Math.abs(m.w) / 2} y={Math.min(m.y, m.y + m.h) - fs * 0.9} fs={fs} color={m.color} anchor="middle" baseline="middle" />}
            {m.kind === 'measure' && m.label && (() => { const g = measureGeom(m, sw, width, fs); return <Label text={m.label} x={g.lx} y={g.ly} fs={fs} color={m.color} anchor={g.anchor} baseline="middle" /> })()}
          </g>
        )
      })}
    </svg>
  )
}
