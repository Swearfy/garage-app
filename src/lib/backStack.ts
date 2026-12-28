import { useEffect } from 'react'
import { useLocation, useNavigate, useNavigationType, type NavigateFunction } from 'react-router'
import { sheetIsOpen } from './backCloses'
import { somethingTyped } from '../components/Discard'

/**
 * Mark: the back arrow goes to the screen you came from (e.g. vehicle → project → back = vehicle),
 * skipping forms you already saved (…/edit, …/new) so you don't land back in a finished form.
 * Falls back to the page's own parent when there's no in-app history (opened by link).
 * Fran: it really steps back, so the phone's Back doesn't show the same screen, or the one just left, again.
 */
const stack: { path: string; idx: number }[] = []
const isForm = (p: string) => /\/(edit|new)$|\/cost\/|\/photos\/[^/]+$/.test(p.split('?')[0])
const idxNow = () => (history.state as { idx?: number } | null)?.idx ?? 0
/** The tab, step or section open on a page doesn't make it another screen. */
function screenOf(path: string) {
  const [page, query] = path.split('?'), q = new URLSearchParams(query)
  for (const k of ['tab', 'step', 'section']) q.delete(k)
  return `${page}?${q}`
}

/** Call once in the layout: records in-app screens. */
export function useTrackHistory() {
  const loc = useLocation()
  const type = useNavigationType()
  useEffect(() => {
    // A plain link or a typed address comes without a number.
    if (type === 'POP' && (history.state as { idx?: number } | null)?.idx == null) history.replaceState({ ...(history.state ?? {}), idx: (stack.at(-1)?.idx ?? -1) + 1 }, '')
    const path = loc.pathname + loc.search, idx = idxNow()
    // Whatever stood here or further on is gone, or is this same place.
    while (stack.length && stack[stack.length - 1].idx >= idx) stack.pop()
    stack.push({ path, idx })
  }, [loc, type])
  // A sheet that was closed by going to another screen leaves its step behind: Back passes over it.
  useEffect(() => {
    const onPop = () => { const t = (history.state as { sheet?: string } | null)?.sheet; if (t && !sheetIsOpen(t)) history.back() }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])
}

/** Steps back to that place in the history. Some preview frames ignore that: then it goes there directly. */
function stepBack(nav: NavigateFunction, to: { path: string; idx: number }) {
  const was = location.hash
  void nav(to.idx - idxNow())
  setTimeout(() => { if (location.hash === was && !somethingTyped()) void nav(to.path, { replace: true }) }, 400)
}

export function useBack(fallback: string) {
  const nav = useNavigate()
  return () => {
    // An open box or sheet closes first, as with the phone's Back.
    const sheet = (history.state as { sheet?: string } | null)?.sheet
    if (sheet && sheetIsOpen(sheet)) { history.back(); return }
    // Walk back past the current screen, saved forms and repeats of the current screen.
    const here = stack.at(-1), at = idxNow()
    const to = stack.findLast((x) => x !== here && x.idx < at && !(here && screenOf(x.path) === screenOf(here.path)) && !isForm(x.path))
    if (to) stepBack(nav, to)
    else void nav(fallback, { replace: true })
  }
}

/** A finished page (saved, deleted, ticked) gives way to `to`: a step back when that is where you came from. */
export function useReturn() {
  const nav = useNavigate()
  return (to: string) => {
    const before = stack.findLast((x) => x.idx < idxNow())
    if (before && before.path.split('?')[0] === to.split('?')[0]) stepBack(nav, before)
    else void nav(to, { replace: true })
  }
}

/** The step a photo was just saved on, for the project page to go to and mark. */
export const landing: { step?: string } = {}
