import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { router } from './router'
import { applySavedSettings } from './settings'
import './index.css'
import { syncNotifications } from './lib/remindersNotify' // Fran: reschedule phone reminders on launch
import { loadPersonal } from './lib/personal'
import { inDemo } from './lib/demoMode'

applySavedSettings()
// Mark: the Claude preview opens already filled with the user's own notes (once).
// Mark v9: then fold any projects into one job with stages (idempotent).
void (async () => {
  if (inDemo) await import('./lib/demo').then((m) => m.loadDemo())
  if (!inDemo && import.meta.env.VITE_PREVIEW === '1') await (await loadPersonal())?.fillFromNotes()
  // Biboo: the old demo wrote demo- rows into real data; clear them once.
  if (!inDemo && localStorage.getItem('garage.demoCleaned') !== '1') {
    await import('./lib/demo').then((m) => m.clearDemo())
    localStorage.setItem('garage.demoCleaned', '1')
  }
  await import('./lib/mergeProjects').then((m) => m.mergeProjects())
  await import('./lib/tidyImport').then((m) => m.tidyImport()) // Mao: QA U2/U3, idempotent
})()
if (!inDemo) void loadPersonal().then((p) => p?.applyReminderFixes()).then(syncNotifications)
// Mark: keep the Obsidian-style notes folder up to date (only if one was chosen).
if (!inDemo) void import('./lib/vault').then((m) => m.startVaultMirror())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
