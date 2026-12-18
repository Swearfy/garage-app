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
      { path: 'garage/new', lazy: () => import('./pages/VehicleEditPage').then((m) => ({ Component: m.VehicleEditPage })) },
      { path: 'garage/general', lazy: () => import('./pages/GeneralPage').then((m) => ({ Component: m.GeneralPage })) },
      { path: 'garage/:id', lazy: () => import('./pages/VehiclePage').then((m) => ({ Component: m.VehiclePage })) },
      { path: 'garage/:id/edit', lazy: () => import('./pages/VehicleEditPage').then((m) => ({ Component: m.VehicleEditPage })) },
      // Mao v9: the old Jobs list is gone; jobs live on each vehicle's board on Garage.
      { path: 'jobs', loader: () => redirect('/') },
      { path: 'jobs/new', lazy: () => import('./pages/JobEditPage').then((m) => ({ Component: m.JobEditPage })) },
      { path: 'jobs/:id', lazy: () => import('./pages/JobPage').then((m) => ({ Component: m.JobPage })) },
      { path: 'jobs/:id/edit', lazy: () => import('./pages/JobEditPage').then((m) => ({ Component: m.JobEditPage })) },
      { path: 'jobs/:id/photos/:photoId', lazy: () => import('./pages/PhotoPage').then((m) => ({ Component: m.PhotoPage })) },
      // Mao v9: Stuff (To buy / Have) replaces the Tool locker. Old /tools links open the same pages.
      { path: 'stuff', lazy: () => import('./pages/StuffPage').then((m) => ({ Component: m.StuffPage })) },
      { path: 'stuff/new', lazy: () => import('./pages/StuffEditPage').then((m) => ({ Component: m.StuffEditPage })) },
      { path: 'stuff/:id', lazy: () => import('./pages/StuffEditPage').then((m) => ({ Component: m.StuffEditPage })) },
      { path: 'tools', lazy: () => import('./pages/StuffPage').then((m) => ({ Component: m.StuffPage })) },
      { path: 'tools/new', lazy: () => import('./pages/StuffEditPage').then((m) => ({ Component: m.StuffEditPage })) },
      { path: 'tools/:id', lazy: () => import('./pages/StuffEditPage').then((m) => ({ Component: m.StuffEditPage })) },
      { path: 'spending', lazy: () => import('./pages/SpendingPage').then((m) => ({ Component: m.SpendingPage })) },
      { path: 'spending/cost/new', lazy: () => import('./pages/CostEditPage').then((m) => ({ Component: m.CostEditPage })) },
      { path: 'spending/cost/:id', lazy: () => import('./pages/CostEditPage').then((m) => ({ Component: m.CostEditPage })) },
      { path: 'settings', lazy: () => import('./pages/SettingsPage').then((m) => ({ Component: m.SettingsPage })) },
      // Mao: projects and import
      // Mao v9: projects were merged into jobs with the same id, so old links still open.
      { path: 'projects', loader: () => redirect('/') },
      { path: 'projects/new', loader: () => redirect('/jobs/new') },
      { path: 'projects/:id', loader: ({ params }) => redirect(`/jobs/${params.id}`) },
      { path: 'projects/:id/edit', loader: ({ params }) => redirect(`/jobs/${params.id}/edit`) },
      // "Bring in my notes" lives in src/personal/ (gitignored); without it the route goes to Settings.
      hasPersonal
        ? { path: 'import', lazy: async () => ({ Component: (await loadPersonal())!.ImportPage }) }
        : { path: 'import', loader: () => redirect('/settings') },
      { path: 'garage/:id/specs', lazy: () => import('./pages/SpecSheetPage').then((m) => ({ Component: m.SpecSheetPage })) },
      { path: 'search', lazy: () => import('./pages/SearchPage').then((m) => ({ Component: m.SearchPage })) },
      // Fran: reminders
      { path: 'reminders', lazy: () => import('./pages/RemindersPage').then((m) => ({ Component: m.RemindersPage })) },
      { path: 'reminders/later', lazy: () => import('./pages/RemindersLaterPage').then((m) => ({ Component: m.RemindersLaterPage })) },
      { path: 'reminders/new', lazy: () => import('./pages/ReminderEditPage').then((m) => ({ Component: m.ReminderEditPage })) },
      { path: 'reminders/:id', lazy: () => import('./pages/ReminderEditPage').then((m) => ({ Component: m.ReminderEditPage })) },
      { path: 'garage/:id/reminders/suggest', lazy: () => import('./pages/ReminderSuggestPage').then((m) => ({ Component: m.ReminderSuggestPage })) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

setNavBusy(() => router.state.navigation.state !== 'idle')
