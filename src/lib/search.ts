/**
 * Mark 20 Dec (user comment 4b1519db: "polo psi" only found the spare).
 * Forgiving search: every word must match somewhere, in any order, ignoring case and accents.
 * A word also matches its plural/singular, a few garage synonyms (psi ↔ pressure, tyre ↔ tire, Nm ↔ torque)
 * and, from four letters up, one wrong letter in each word.
 */

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Words that mean the same thing on a spec sheet or in a shop. English and Romanian. */
const SYNONYMS: string[][] = [
  ['psi', 'pressure', 'bar', 'presiune'],
  ['tyre', 'tire', 'anvelop', 'cauciuc'],
  ['wheel', 'rim', 'roat', 'janta'],
  ['nm', 'torque', 'cuplu', 'strangere'],
  ['oil', 'ulei'],
  ['coolant', 'antifreeze', 'antigel'],
  ['brake', 'frana', 'frane'],
  ['plug', 'bolt', 'buson'],
  ['spanner', 'wrench', 'cheie'],
  ['litre', 'liter', 'litri', ' l '],
]

/** Short words that mean one thing: never read as a typo of something else. */
const EXACT = new Set(['mot', 'itp', 'tax', 'psi', 'bar', 'oil', 'ulei', 'rim'])

/** The forms one query word can take: itself, without a plural s, and its synonyms. */
function forms(w: string): string[] {
  const out = new Set([w])
  if (w.length > 3 && w.endsWith('es')) out.add(w.slice(0, -2))
  if (w.length > 3 && w.endsWith('s')) out.add(w.slice(0, -1))
  for (const f of [...out]) for (const g of SYNONYMS) if (g.some((x) => x.trim() === f || (x.length > 3 && f.startsWith(x.trim())))) g.forEach((x) => out.add(x))
  return [...out]
}

const squeeze = (s: string) => s.replace(/[\s\-_/.]/g, '')

/** True when a and b differ by at most one letter (added, dropped or changed). */
function oneOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0, edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else { i++; j++ }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

export interface Query { words: string[][] }

export function parseQuery(q: string): Query {
  return { words: fold(q).split(/\s+/).filter(Boolean).map(forms) }
}

/** Every query word (or one of its forms) appears in the parts. */
export function matches(q: Query, ...parts: (string | number | undefined | null)[]): boolean {
  if (!q.words.length) return false
  const hay = ` ${fold(parts.filter((x) => x != null && x !== '').join(' '))} `
  let tokens: string[] | undefined
  const split = () => (tokens ??= hay.split(/[^\p{L}\p{N}]+/u))
  // Spaces and hyphens don't count: "10w40" finds "10W-40", "drillbit" finds "drill bits".
  const tight = squeeze(hay)
  const found = q.words.map((alts, n) => alts.some((a, i) => {
    // The last word may still be being typed: "brake cl" is on its way to "brake cleaner".
    if (alts[0].length <= 2 && !i && n === q.words.length - 1 && split().some((t) => t.startsWith(a.trim()))) return true
    // One or two letters otherwise only match a whole word; a word added for you (a synonym) only from a word's start.
    if (alts[0].length <= 2) return split().includes(a.trim())
    if (i && !a.startsWith(alts[0].slice(0, 3))) return split().some((t) => t.startsWith(a.trim()))
    return hay.includes(a) || (squeeze(a).length >= 3 && tight.includes(squeeze(a)))
  }))
  const near = (t: string, w: string) => oneOff(t, w) || (t.length > 4 && t.endsWith('s') && oneOff(t.slice(0, -1), w))
  // A typo in a longer word is forgiven by itself, in a word of four when a letter is missing or too many ("oill"): with another
  // letter it is mostly another word (belt, bolt). In a short one ("trolley jak") only beside a word that was found as typed.
  const sure = found.some((ok, i) => ok && q.words[i][0].length > 2)
  return q.words.every(([w], i) => found[i]
    || (w.length >= 5 && split().some((t) => t.length >= 4 && near(t, w)))
    || (w.length === 4 && split().some((t) => t.length >= 3 && t.length !== 4 && t[0] === w[0] && near(t, w)))
    || (sure && w.length >= 3 && w.length < 5 && !EXACT.has(w) && split().some((t) => t.length >= 3 && t[0] === w[0] && oneOff(t, w))))
}
