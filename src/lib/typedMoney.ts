/**
 * What a money box holds while you type, always ready for Number(). A comma or a point both work as the decimal sign, and
 * "1,200", "1.200" and "1,200.50" are read as they are meant: money never has three decimals, so three digits there are thousands.
 */
export function typedMoney(s: string): string {
  const parts = s.replace(/[^\d.,]/g, '').split(/[.,]/)
  if (parts.length === 1) return parts[0]
  const last = parts.pop()!, whole = parts.join('')
  if (last.length === 3 && (parts.length > 1 || /^[1-9]\d{0,2}$/.test(whole))) return whole + last
  return `${whole}.${last.slice(0, 2)}`
}
