import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

/*
 * Key figures as tiles, the rest in one card (PAGE-RULES 1.2). Editing keeps both where they are and only puts boxes in:
 *   <Tiles><Tile icon="drop" label="Oil" value="4 L" sub="0W-20" /></Tiles>         reading
 *   <Tiles><TileBoxes icon="drop" label="Oil"><input className="box-in" …/></TileBoxes></Tiles>   editing
 *   <FactCard><FactRow><Fact label="Year" value="2018" /></FactRow></FactCard>      reading
 *   <FactCard><FactRow><FactBox label="Year"><input className="box-in" …/></FactBox></FactRow></FactCard>  editing
 */

/** Two across; `one` for a page that needs them full width. */
export const Tiles = ({ children }: { children: ReactNode }) => <div className="tiles">{children}</div>

type Tone = 'warn' | 'late' | 'ok'
const toneClass: Record<Tone, string> = { warn: 'text-warning', late: 'text-error', ok: 'text-success' }

const TileHead = ({ icon, label }: { icon?: IconName; label: ReactNode }) => <span className="tile-head">{icon && <Icon name={icon} size={17} />}<span className="min-w-0 break-words">{label}</span></span>

/** A figure: its name, the figure itself in large, one small line. With onClick the whole tile is a button. */
export function Tile({ icon, label, value, sub, tone, subTone, onClick }: { icon?: IconName; label: ReactNode; value: ReactNode; sub?: ReactNode; /** the figure in colour, such as Look up */ tone?: Tone; /** the small line in colour, such as Unverified */ subTone?: Tone; onClick?: () => void }) {
  const inside = <>
    <TileHead icon={icon} label={label} />
    <span className={`tile-value tabular ${tone ? toneClass[tone] : ''}`}>{value}</span>
    {sub && <span className={`tile-sub ${subTone ? toneClass[subTone] : ''}`}>{sub}</span>}
  </>
  return onClick ? <button type="button" className="tile" onClick={onClick}>{inside}</button> : <div className="tile">{inside}</div>
}
/** The same tile with one or two boxes in it. Give every box an aria-label. */
export const TileBoxes = ({ icon, label, children, note, stack }: { icon?: IconName; label: ReactNode; children: ReactNode; note?: ReactNode; /** under each other, each the full width */ stack?: boolean }) => (
  <div className="tile tile-boxes"><TileHead icon={icon} label={label} /><div className={`flex gap-2 pt-1.5 ${stack ? 'flex-col' : ''}`}>{children}</div>{note && <span className="tile-sub">{note}</span>}</div>
)

export const FactCard = ({ children }: { children: ReactNode }) => <div className="fact-card">{children}</div>
/** `pair` while editing, for names and boxes side by side: they line up also when one name or one box takes two lines. */
export const FactRow = ({ children, pair }: { children: ReactNode; pair?: boolean }) => <div className={`fact-row ${pair ? 'pair' : ''}`}>{children}</div>
/** Name on top in small, value under it. `wide` takes twice the room of its neighbours. */
export const Fact = ({ label, value, wide, tone }: { label: ReactNode; value: ReactNode; wide?: boolean; tone?: Tone }) => (
  <div className="fact" style={wide ? { flexGrow: 2 } : undefined}><span className="fact-label">{label}</span><span className={`fact-value ${tone ? toneClass[tone] : ''}`}>{value}</span></div>
)
/** `as="div"` when there is a button in it rather than a box. */
export function FactBox({ label, children, wide, as: As = 'label' }: { label: ReactNode; children: ReactNode; wide?: boolean; as?: 'label' | 'div' }) {
  return <As className="fact" style={wide ? { flexGrow: 2 } : undefined}><span className="fact-label mb-1">{label}</span>{children}</As>
}
