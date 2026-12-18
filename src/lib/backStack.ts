import { useEffect } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'

/**
 * Mark: the back arrow goes to the screen you came from (e.g. vehicle → project → back = vehicle),
 * skipping forms you already saved (…/edit, …/new) so you don't land back in a finished form.
 * Falls back to the page's own parent when there's no in-app history (opened by link).
 */
const stack: string[] = []
const isForm = (p: string) => /\/(edit|new)$|\/cost\/|\/photos\/[^/]+\/draw/.test(p)

/** Call once in the layout: records in-app screens. */
export function useTrackHistory() {
  const loc = useLocation()
  const type = useNavigationType()
  useEffect(() => {
    const path = loc.pathname + loc.search
    if (type === 'POP') {
      const i = stack.lastIndexOf(path)
      if (i >= 0) stack.length = i + 1
      else stack.push(path)
    } else if (type === 'REPLACE') {
      if (stack.length) stack[stack.length - 1] = path
      else stack.push(path)
    } else stack.push(path)
  }, [loc, type])
}

export function useBack(fallback: string) {
  const nav = useNavigate()
  return () => {
    // Walk back past the current screen, saved forms and repeats of the current screen.
    const here = stack[stack.length - 1]
    for (let i = stack.length - 2; i >= 0; i--) {
      if (stack[i] === here || isForm(stack[i])) continue
      // Navigate to it directly rather than history.go(-n): inside the preview frame (and some
      // webviews) history.go is ignored or moves the outer page, which left Back doing nothing.
      const target = stack[i]
      stack.length = i // the tracker pushes target back on arrival
      nav(target)
      return
    }
    stack.length = 0
    nav(fallback)
  }
}
