/** Anya's duplicate rule (18 Dec): never block, only warn. "Oil filter", "oil  filters" and "OIL FILTER" match. */
export const normName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/(?<=\w)s$/, '')
/**
 * Work whose name only shares a word with a reminder restarts it by itself, except where that would hide something:
 * "Wishbones before the MOT" is not a passed MOT, and new tyres are not a pressure check. Those are offered, not ticked.
 */
export const restartsItself = (r: { title: string; kind: string }, title: string) =>
  similarName(r.title, title) || (r.kind === 'mot' ? /^\W*(mot|itp)(\W+(test|passed|pass|done|trecut|făcut))?\W*$/i.test(title) : !/check|pressure|verific|presiun/i.test(r.title))
export const similarName = (a: string, b: string) => !!a.trim() && normName(a) === normName(b)
