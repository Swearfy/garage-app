import { useEffect } from 'react'
import { useRouteError } from 'react-router'

const chunkError = (e: unknown) => /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|ChunkLoadError/i.test(String((e as Error)?.message ?? e))

/** Drop the service worker and its caches so the reload really fetches the new build. */
async function freshStart() {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations()
    await Promise.all((regs ?? []).map((r) => r.unregister()))
    await Promise.all((await caches?.keys() ?? []).map((k) => caches.delete(k)))
  } catch { /* offline or unsupported: reload anyway */ }
  const u = new URL(location.href)
  u.searchParams.set('v', String(Date.now())) // bypass any cached index.html
  location.replace(u.toString())
}

/** After a new deploy the old page chunks are gone. Reload (once per 10 s) to pick up the new version. */
export function reloadOnce(): boolean {
  const last = Number(sessionStorage.getItem('garage.reloaded') ?? 0)
  if (Date.now() - last < 10_000) return false
  sessionStorage.setItem('garage.reloaded', String(Date.now()))
  void freshStart()
  return true
}

/** Idle tabs: when the app is shown again, check whether a newer build is live and reload before the user navigates. */
export function watchForUpdates() {
  const check = async () => {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' })
      if (!r.ok) return
      const { id } = await r.json()
      if (id && id !== __BUILD_ID__) reloadOnce()
    } catch { /* offline */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check() })
  window.addEventListener('online', () => void check())
}

export function ErrorPage() {
  const error = useRouteError()
  const stale = chunkError(error)
  useEffect(() => { if (stale) reloadOnce() }, [stale])
  return (
    <main className="mx-auto max-w-2xl p-6 space-y-3">
      <p>{stale ? 'The app was updated. Reloading…' : 'Something went wrong.'}</p>
      <button type="button" className="btn btn-primary min-h-11" onClick={() => void freshStart()}>Reload</button>
    </main>
  )
}
