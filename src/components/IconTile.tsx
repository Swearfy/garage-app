import { Icon, type IconName } from './Icon'

/** Anya's icon tints: one colour per meaning (see DESIGN-SYSTEM.md, Icons). Icons never replace words. */
export const tints = {
  amber: '#E6B85C',   // due, next
  blue: '#8DBDF2',    // tools, jobs
  orange: '#E8A06A',  // parts, fluids
  violet: '#B7A6F5',  // insurance, tax
  green: '#8FD3A8',   // projects, money
  teal: '#7FCFCF',    // MOT, mileage
  grey: '#C9CED4',    // planned, specs
} as const
export type Tint = keyof typeof tints

/** Rounded tile with a tinted background: 40 px for rows, 48 for next cards, 32 for property rows. */
export function IconTile({ name, tint, size = 40 }: { name: IconName; tint: Tint; size?: 32 | 40 | 48 }) {
  const c = tints[tint]
  return (
    // Colours come from index.css .icon-tile, so light themes (Warm paper) get light tiles (QA CH19).
    <span aria-hidden="true" className="icon-tile shrink-0 inline-flex items-center justify-center"
      style={{ width: size, height: size, borderRadius: size === 32 ? 10 : 12, '--tile': c } as React.CSSProperties}>
      <Icon name={name} size={size === 48 ? 26 : size === 40 ? 22 : 18} />
    </span>
  )
}
