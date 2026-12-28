import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { router } from './router'
import { applySavedSettings } from './settings'
import './index.css'
import { syncNotifications } from './lib/remindersNotify' // Fran: reschedule phone reminders on launch
import { loadPersonal } from './lib/personal'
import { noteVisit } from './lib/helloAgain'
import { inDemo } from './lib/demoMode'
import { reloadOnce, watchForUpdates } from './pages/ErrorPage'

// A new deploy removes old chunks: reload once to get the new version.
// Not in the Claude preview: it has no deploys, and a reload there only looks like the page flickering.
if (import.meta.env.VITE_PREVIEW !== '1') window.addEventListener('vite:preloadError', (e) => { if (reloadOnce()) e.preventDefault() })

if (import.meta.env.PROD && import.meta.env.VITE_PREVIEW !== '1') watchForUpdates()
applySavedSettings()
// Hello again shows on Vehicles after about a month away, also when the installed app was only in the background.
noteVisit()
void import('./lib/bin').then((m) => m.emptyOldBin())
document.addEventListener('visibilitychange', () => { if (!document.hidden) noteVisit() })
// Mark: the Claude preview opens already filled with the user's own notes (once).
// Mark v9: then fold any projects into one job with stages (idempotent).
void (async () => {
  if (inDemo) await import('./lib/demo').then((m) => m.loadDemo())
  else await import('./lib/demo').then((m) => m.cleanOldDemoRows())
  if (!inDemo && import.meta.env.VITE_PREVIEW === '1') await (await loadPersonal())?.fillFromNotes()
  await import('./lib/cardFigures').then((m) => m.mergeCardRows()) // one figure, one place (idempotent)
  await import('./lib/mergeProjects').then((m) => m.mergeProjects())
  await import('./lib/tidyImport').then((m) => m.tidyImport()) // Mao: QA U2/U3, idempotent
})()
if (!inDemo) void loadPersonal().then((p) => p?.applyReminderFixes()).then(syncNotifications)
// Mark: keep the Obsidian-style notes folder up to date (only if one was chosen).
if (!inDemo) void import('./lib/vault').then((m) => m.startVaultMirror())

// The browser's own message about an empty box never shows: Save is grey until the box is filled in.
document.addEventListener('invalid', (e) => e.preventDefault(), true)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
