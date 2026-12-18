import { useLayoutEffect } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/**
 * Mark (Anya S3): Back returns to the same scroll spot. React Router's ScrollRestoration restores before
 * our lists load (they come from IndexedDB a moment later), so it lands at the top. This keeps trying
 * for up to a second until the page is tall enough. New screens start at the top.
 */
const spots = new Map<string, number>()
export function useScrollKeep() {
  const loc = useLocation()
  const type = useNavigationType()
  useLayoutEffect(() => {
    const key = loc.key
    let timer = 0
    if (type === 'POP' && spots.has(key)) {
      const want = spots.get(key)!
      const start = Date.now()
      const tryIt = () => {
        if (document.documentElement.scrollHeight - innerHeight >= want || Date.now() - start > 1000) { scrollTo(0, want); return }
        timer = requestAnimationFrame(tryIt)
      }
      tryIt()
    } else if (type !== 'REPLACE') scrollTo(0, 0)
    // Save as you scroll: by cleanup time the next screen is already in the page and the spot is lost.
    const onScroll = () => spots.set(key, scrollY)
    addEventListener('scroll', onScroll, { passive: true })
    return () => { cancelAnimationFrame(timer); removeEventListener('scroll', onScroll) }
  }, [loc.key, type])
}
