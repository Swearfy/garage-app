import { createHashRouter, redirect } from 'react-router'
import { Layout } from './components/Layout'
import { GaragePage } from './pages/GaragePage'
// Mao: projects and import
// Mao: spec sheet and search
import { hasPersonal, loadPersonal } from './lib/personal'
import { NotFoundPage } from './pages/NotFoundPage'
import { ErrorPage } from './pages/ErrorPage'
import { tr } from './i18n'
import { setNavBusy } from './lib/navBusy'
import { OpenRoute, openForm, openKitItem } from './components/FormSheet'
import { openReminder } from './components/ReminderSheet'
// Fran: reminders

// Mark (QA 18): pages load on demand so the app starts faster. Garage stays in the main bundle.
export const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <ErrorPage />,
    // Mark (QA 29): shown for a moment while the first page loads.
    HydrateFallback: () => <p className="p-4 text-muted">{tr('Loading…')}</p>,
    children: [
      { index: true, element: <GaragePage /> },
      { path: 'garage/general', lazy: () => import('./pages/GeneralPage').then((m) => ({ Component: m.GeneralPage })) },
      { path: 'garage/:id', lazy: () => import('./pages/VehiclePage').then((m) => ({ Component: m.VehiclePage })) },
      // Mao v9: the old Jobs list is gone; jobs live on each vehicle's board on Garage.
      { path: 'jobs', loader: () => redirect('/') },
      // Mark 18 Dec (edit in place step 4): the edit pages are gone. Old links land on the page and open its sheet.
      { path: 'garage/new', loader: () => redirect('/') },
      { path: 'garage/:id/edit', loader: ({ params }) => redirect(`/garage/${params.id}`) },
      { path: 'jobs/new', loader: () => redirect('/') },
      { path: 'jobs/:id/edit', loader: ({ params }) => redirect(`/jobs/${params.id}`) },
      ...['stuff', 'tools'].flatMap((p) => [
        { path: `${p}/new`, element: <OpenRoute to="/stuff" open={(q) => openForm({ kind: 'item', q })} /> },
        { path: `${p}/:id`, Component: () => <OpenRoute to="/stuff" open={(q) => { const id = location.hash.split('/')[2]?.split('?')[0]; if (q.edit) openForm({ kind: 'item', id }); else openKitItem(id) }} /> },
      ]),
      { path: 'spending/cost/new', element: <OpenRoute to="/spending" open={() => openForm({ kind: 'cost' })} /> },
      { path: 'spending/cost/:id', Component: () => <OpenRoute to="/spending" open={() => openForm({ kind: 'cost', id: location.hash.split('/')[3]?.split('?')[0] })} /> },
      { path: 'reminders/new', element: <OpenRoute to="/reminders" open={(q) => openForm({ kind: 'reminder', q })} /> },
      { path: 'jobs/:id', lazy: () => import('./pages/JobPage').then((m) => ({ Component: m.JobPage })) },
      { path: 'jobs/:id/photos/:photoId', lazy: () => import('./pages/PhotoPage').then((m) => ({ Component: m.PhotoPage })) },
      // Mao v9: Stuff (To buy / Have) replaces the Tool locker. Old /tools links open the same pages.
      { path: 'stuff', lazy: () => import('./pages/StuffPage').then((m) => ({ Component: m.StuffPage })) },
      { path: 'tools', lazy: () => import('./pages/StuffPage').then((m) => ({ Component: m.StuffPage })) },
      { path: 'spending', lazy: () => import('./pages/SpendingPage').then((m) => ({ Component: m.SpendingPage })) },
      { path: 'settings', lazy: () => import('./pages/SettingsPage').then((m) => ({ Component: m.SettingsPage })) },
      // Mao: projects and import
      // Mao v9: projects were merged into jobs with the same id, so old links still open.
      { path: 'projects', loader: () => redirect('/') },
      { path: 'projects/new', loader: () => redirect('/') },
      { path: 'projects/:id', loader: ({ params }) => redirect(`/jobs/${params.id}`) },
      { path: 'projects/:id/edit', loader: ({ params }) => redirect(`/jobs/${params.id}`) },
      // "Bring in my notes" lives in src/personal/ (gitignored); without it the route goes to Settings.
      hasPersonal
        ? { path: 'import', lazy: async () => ({ Component: (await loadPersonal())!.ImportPage }) }
        : { path: 'import', loader: () => redirect('/settings') },
      { path: 'garage/:id/specs', lazy: () => import('./pages/SpecSheetPage').then((m) => ({ Component: m.SpecSheetPage })) },
      { path: 'search', lazy: () => import('./pages/SearchPage').then((m) => ({ Component: m.SearchPage })) },
      // Fran: reminders
      { path: 'reminders', lazy: () => import('./pages/RemindersPage').then((m) => ({ Component: m.RemindersPage })) },
      { path: 'reminders/later', lazy: () => import('./pages/RemindersLaterPage').then((m) => ({ Component: m.RemindersLaterPage })) },
      { path: 'reminders/:id', Component: () => <OpenRoute to="/reminders" open={() => openReminder(location.hash.split('/')[2]?.split('?')[0])} /> },
      { path: 'garage/:id/reminders/suggest', lazy: () => import('./pages/ReminderSuggestPage').then((m) => ({ Component: m.ReminderSuggestPage })) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

setNavBusy(() => router.state.navigation.state !== 'idle')
