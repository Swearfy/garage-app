import { locale } from '../i18n'

/**
 * A mileage box while you type. It shows thousands as you go ("69,000"), and a mileage is whole: in "69000.5" the .5 is
 * dropped, not glued on. Keep what `typedMiles` returns, show it with `milesShown`, and save `milesOf`.
 */
export function typedMiles(s: string): string {
  const group = locale() === 'ro-RO' ? '.' : ','
  const [whole, ...rest] = s.replaceAll(group, '').replace(/[^\d.,]/g, '').split(/[.,]/)
  const after = rest.join('')
  // "69.000" typed the other way round: three digits are thousands.
  if (rest.length === 1 && after.length === 3 && whole.length <= 3) return (whole + after).slice(0, 7)
  return whole.slice(0, 7) + (rest.length && whole ? `.${after.slice(0, 3)}` : '')
}
export const milesOf = (typed: string): number | undefined => { const n = typed.split('.')[0]; return n ? Number(n) : undefined }
export const milesShown = (typed: string): string => {
  const n = milesOf(typed), rest = typed.split('.')[1]
  return n == null ? '' : n.toLocaleString(locale()) + (rest == null ? '' : `${locale() === 'ro-RO' ? ',' : '.'}${rest}`)
}
