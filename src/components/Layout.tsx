import { ToastHost } from './inplace'
import { ReminderSheetHost } from './ReminderSheet'
import { FormSheetHost } from './FormSheet'
import { useTrackHistory } from '../lib/backStack'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useScrollKeep } from '../lib/scrollKeep'
import { JotDown, closeJotDown, openJotDown, useJotDown } from './JotDown'
import { Icon, type IconName } from './Icon'
import { tr } from '../i18n'
import { exitDemo, inDemo } from '../lib/demoMode'

const sections: { to: string; label: string; icon: IconName; active: IconName; end?: boolean }[] = [
  { to: '/', label: tr('Garage'), icon: 'garage', active: 'garageFill', end: true },
  { to: '/stuff', label: tr('Kit'), icon: 'cart', active: 'cartFill' },
  { to: '/reminders', label: tr('Reminders'), icon: 'bell', active: 'bellFill' },
]

export function Layout() {
  useTrackHistory()
  const here = useLocation().pathname
  useScrollKeep()
  const jot = useJotDown()
  return (
    <div className="min-h-dvh flex flex-col bg-base-100 text-base-content">
      <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>{tr('Skip to content')}</a>

      {inDemo && (
        <div role="status" className="bg-base-300 px-4 py-2 my-2 flex items-center gap-3 mx-auto w-full max-w-2xl">
          <span className="flex-1 min-w-0 text-sm">{tr('Demo: made-up data. Your own data is untouched.')}</span>
          <button type="button" className="btn btn-primary min-h-11" onClick={exitDemo}>{tr('Exit demo')}</button>
        </div>
      )}
      <main id="main" tabIndex={-1} className="flex-1 mx-auto w-full max-w-2xl pb-44">
        <Outlet />
      </main>

      {/* v9 nav: Garage · Kit · Reminders · Jot down. Same places, same order, always. */}
      <nav aria-label={tr('Main')} className="fixed bottom-0 inset-x-0 z-10 bg-base-200 pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto max-w-2xl grid grid-cols-4">
          {sections.map((s) => (
            <li key={s.to}>
              <NavLink to={s.to} end={s.end} className="nav-item"
                // Mark (Anya S4): tapping the tab you're on scrolls to the top instead of doing nothing.
                onClick={(e) => { if (here === s.to) { e.preventDefault(); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) } }}>
                {({ isActive }) => (
                  <>
                    <span className="nav-pill"><Icon name={isActive ? s.active : s.icon} /></span>
                    <span className="nav-label">{s.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
          <li className="min-w-0">
            <button type="button" className="nav-item w-full" onClick={() => openJotDown()}>
              <span className="nav-pill bg-primary text-primary-content"><Icon name="add" /></span>
              <span className="nav-label">{tr('Jot down')}</span>
            </button>
          </li>
        </ul>
      </nav>
      <JotDown open={!!jot} preset={jot?.vid} onClose={closeJotDown} />
      <ToastHost />
      <ReminderSheetHost />
      <FormSheetHost />
    </div>
  )
}
