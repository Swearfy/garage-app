import { useEffect } from 'react'

/** Stops the page behind a sheet scrolling, without Radix's modal lock (which broke dropdowns and the wheel inside sheets). */
let locks = 0
export function useScrollLock(on: boolean) {
  useEffect(() => {
    if (!on) return
    if (locks++ === 0) document.documentElement.style.overflow = 'hidden'
    return () => { if (--locks === 0) document.documentElement.style.overflow = '' }
  }, [on])
}
