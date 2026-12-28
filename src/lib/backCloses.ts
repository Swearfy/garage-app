import { useEffect, useRef } from 'react'
import { navBusy } from './navBusy'

/**
 * Mark (Anya S1): phone Back closes the open sheet or dialog instead of leaving the screen.
 * Opening adds one history entry (same URL, tagged); Back pops it and closes. Closing another way
 * removes the entry again, unless the close also moved to another screen (then it is left alone,
 * so we never undo that navigation).
 */
let seq = 0
const openStack: string[] = [] // innermost last: Back closes only the top one
export const sheetIsOpen = (token: string) => openStack.includes(token)
export function useBackCloses(open: boolean | undefined, close: () => void) {
  const closeRef = useRef(close)
  useEffect(() => { closeRef.current = close })
  useEffect(() => {
    if (!open) return
    const token = `sheet-${++seq}`
    const href = location.href
    history.pushState({ ...(history.state ?? {}), sheet: token }, '')
    openStack.push(token)
    let popped = false
    const onPop = () => {
      if (openStack[openStack.length - 1] !== token) return
      // Still on our own entry: a sheet on top of this one was closed by a button and took its entry away.
      if (history.state?.sheet === token) return
      // On a left-over entry above ours (a sheet that was mounted twice, as React does while developing): lib/backStack steps over it.
      if (Number(String(history.state?.sheet ?? '').slice(6)) > Number(token.slice(6))) return
      popped = true; openStack.pop(); closeRef.current()
    }
    addEventListener('popstate', onPop)
    return () => {
      removeEventListener('popstate', onPop)
      if (popped) return
      const i = openStack.lastIndexOf(token); if (i >= 0) openStack.splice(i, 1)
      // Closed by a button or Escape: drop our entry if nothing navigated meanwhile.
      // A tap like "More details" closes and then opens a new screen, which may still be loading: wait for it.
      const started = Date.now()
      const check = () => {
        if (navBusy() && Date.now() - started < 5000) { setTimeout(check, 50); return }
        if (location.href === href && history.state?.sheet === token) history.back()
      }
      setTimeout(check, 0)
    }
  }, [open])
}
