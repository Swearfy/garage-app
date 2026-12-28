import { ToastHost } from './inplace'
import { FormSheetHost } from './FormSheet'
import { useTrackHistory } from '../lib/backStack'
import { LeaveGuard } from './Discard'
import { Link, Outlet, useLocation } from 'react-router'
import { useScrollKeep } from '../lib/scrollKeep'
import { DockSlot } from './note'
import { useLayoutEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon'
import { tr } from '../i18n'
import { useLiveQuery } from 'dexie-react-hooks'
import { exitDemo, inDemo, renewDemo } from '../lib/demoMode'

const sections: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: tr('Vehicles'), icon: 'car' },
  { to: '/stuff', label: tr('My stuff'), icon: 'toolbox' },
]

export function Layout() {
  useTrackHistory()
  const here = useLocation().pathname
  useScrollKeep()
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const dock = useRef<HTMLElement>(null)
  const stuff = /^\/(stuff|tools)/.test(here)
  const oldDemo = useLiveQuery(async () => inDemo && (await import('../lib/demo')).demoIsOld(), [])
  const editor = /\/(photos|manual)\//.test(here)
  // Pages and toasts keep clear of the dock, whatever height this page's add row makes it.
  useLayoutEffect(() => {
    const el = dock.current
    if (!el) return
    const set = () => { if (el.offsetHeight) document.documentElement.style.setProperty('--dock', `${el.offsetHeight}px`) }
    set()
    const ro = new ResizeObserver(set); ro.observe(el)
    return () => ro.disconnect()
  }, [editor])
  return (
    <div className="min-h-dvh flex flex-col bg-base-100 text-base-content">
      <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>{tr('Skip to content')}</a>

      {inDemo && (
        // Flow audit #19: a slim strip instead of a 72 px banner.
        <div role="status" className={`bg-base-300 px-4 flex items-center gap-3 mx-auto w-full min-h-11 text-sm ${here === '/' ? 'max-w-[1160px]' : 'max-w-2xl'}`}>
          <span className="flex-1 min-w-0 leading-tight py-1">{oldDemo ? tr('Older demo') : tr('Demo: made-up data. Your own data is untouched.')}</span>
          {oldDemo && <button type="button" className="font-bold text-accent min-h-11 px-2 shrink-0" onClick={renewDemo}>{tr('Load the new demo')}</button>}
          <button type="button" className="font-bold text-accent min-h-11 px-2 shrink-0" onClick={exitDemo}>{tr('Exit demo')}</button>
        </div>
      )}
      <main id="main" tabIndex={-1} className={`flex-1 mx-auto w-full ${here === '/' ? 'max-w-[1160px]' : 'max-w-2xl'}`}>
        <DockSlot.Provider value={slot}><Outlet /></DockSlot.Provider>
        <LeaveGuard />
      </main>

      {/* Picture garage: two places, and above them the page's own add buttons (AddRow portals into the slot). */}
      {!editor && <nav ref={dock} aria-label={tr('Main')} className="main-nav gdock fixed bottom-0 inset-x-0 z-10 pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-2xl px-4 py-2 flex flex-col gap-2">
          <div ref={setSlot} className="empty:hidden" />
          <ul className="flex gap-2">
            {sections.map((s) => (
              <li key={s.to} className="flex-1 flex min-w-0">
                <Link to={s.to} aria-current={(s.to === '/' ? !stuff : stuff) ? 'page' : undefined} className="gdock-tab"
                  onClick={(e) => { if (here === s.to) { e.preventDefault(); scrollTo({ top: 0 }) } }}>
                  <Icon name={s.icon} size={21} />{s.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>}
      <ToastHost />
      <FormSheetHost />
    </div>
  )
}
