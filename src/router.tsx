import { createHashRouter, redirect } from 'react-router'
import { Layout } from './components/Layout'
import { VehiclesPage } from './pages/VehiclesPage'
// Mao: projects and import
// Mao: spec sheet and search
import { hasPersonal, loadPersonal } from './lib/personal'
import { NotFoundPage } from './pages/NotFoundPage'
import { ErrorPage } from './pages/ErrorPage'
import { tr } from './i18n'
import { setNavBusy } from './lib/navBusy'
import { OpenRoute, openForm } from './components/FormSheet'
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
      { index: true, element: <VehiclesPage /> },
      { path: 'garage/new', lazy: () => import('./pages/AddVehiclePage').then((m) => ({ Component: m.AddVehiclePage })) },
      { path: 'garage/general', loader: () => redirect('/') }, // no-vehicle projects are a list on Vehicles now
      { path: 'garage/:id', lazy: () => import('./pages/VehiclePage').then((m) => ({ Component: m.VehiclePage })) },
      { path: 'garage/:id/parts/new', lazy: () => import('./pages/NewPartPage').then((m) => ({ Component: m.NewPartPage })) },
      { path: 'garage/:id/history', lazy: () => import('./pages/HistoryPage').then((m) => ({ Component: m.HistoryPage })) },
      { path: 'garage/:id/forget/:flagId', lazy: () => import('./pages/FlagPage').then((m) => ({ Component: m.FlagPage })) },
      // Mao v9: the old Jobs list is gone; jobs live on each vehicle's board on Garage.
      { path: 'jobs', loader: () => redirect('/') },
      // Mark 18 Dec (edit in place step 4): the edit pages are gone. Old links land on the page and open its sheet.
      { path: 'garage/:id/edit', loader: ({ params }) => redirect(`/garage/${params.id}?tab=details`) },
      { path: 'jobs/new', loader: () => redirect('/') },
      { path: 'jobs/:id/edit', loader: ({ params }) => redirect(`/jobs/${params.id}`) },
      // Things you own or want are full-page forms on My stuff; old links land there.
      ...['stuff', 'tools'].flatMap((p) => [
        { path: `${p}/new`, loader: () => redirect('/stuff?add=got') },
        { path: `${p}/:id`, loader: ({ params }: { params: { id?: string } }) => redirect(`/stuff?item=${params.id}`) },
      ]),
      { path: 'spending/cost/new', element: <OpenRoute to="/spending" open={() => openForm({ kind: 'cost' })} /> },
      { path: 'spending/cost/:id', element: <OpenRoute to="/spending" open={(_, id) => openForm({ kind: 'cost', id })} /> },
      { path: 'reminders/new', element: <OpenRoute to="/" open={(q) => openForm({ kind: 'reminder', q })} /> },
      { path: 'jobs/:id', lazy: () => import('./pages/JobPage').then((m) => ({ Component: m.JobPage })) },
      { path: 'jobs/:id/photos/:photoId', lazy: () => import('./pages/PhotoPage').then((m) => ({ Component: m.PhotoPage })) },
      // Mao v9: Stuff (To buy / Have) replaces the Tool locker. Old /tools links open the same pages.
      { path: 'stuff', lazy: () => import('./pages/StuffPage').then((m) => ({ Component: m.StuffPage })) },
      { path: 'tools', lazy: () => import('./pages/StuffPage').then((m) => ({ Component: m.StuffPage })) },
      { path: 'spending', lazy: () => import('./pages/SpendingPage').then((m) => ({ Component: m.SpendingPage })) },
      { path: 'settings', lazy: () => import('./pages/SettingsPage').then((m) => ({ Component: m.SettingsPage })) },
      { path: 'settings/deleted', lazy: () => import('./pages/DeletedPage').then((m) => ({ Component: m.DeletedPage })) },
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
      { path: 'garage/:id/manual/:manualId', lazy: () => import('./pages/ManualPage').then((m) => ({ Component: m.ManualPage })) },
      { path: 'search', lazy: () => import('./pages/SearchPage').then((m) => ({ Component: m.SearchPage })) },
      // Fran: reminders
      { path: 'reminders', loader: () => redirect('/') }, // dates are Coming up on Vehicles and on each vehicle
      { path: 'reminders/later', loader: () => redirect('/') },
      { path: 'reminders/:id', element: <OpenRoute to="/" open={(_, id) => openReminder(id ?? null)} /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

setNavBusy(() => router.state.navigation.state !== 'idle')
