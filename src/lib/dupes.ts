/** Anya's duplicate rule (18 Dec): never block, only warn. "Oil filter", "oil  filters" and "OIL FILTER" match. */
export const normName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/(?<=\w)s$/, '')
export const similarName = (a: string, b: string) => !!a.trim() && normName(a) === normName(b)
