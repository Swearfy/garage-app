import { useEffect } from 'react'
import { useRouteError } from 'react-router'

const chunkError = (e: unknown) => /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|ChunkLoadError/i.test(String((e as Error)?.message ?? e))

/** After a new deploy the old page chunks are gone. Reload once to pick up the new version, calmly. */
export function reloadOnce(): boolean {
  const last = Number(sessionStorage.getItem('garage.reloaded') ?? 0)
  if (Date.now() - last < 30_000) return false
  sessionStorage.setItem('garage.reloaded', String(Date.now()))
  location.reload()
  return true
}

export function ErrorPage() {
  const error = useRouteError()
  const stale = chunkError(error)
  useEffect(() => { if (stale) reloadOnce() }, [stale])
  return (
    <main className="mx-auto max-w-2xl p-6 space-y-3">
      <p>{stale ? 'The app was updated. Reloading…' : 'Something went wrong.'}</p>
      <button type="button" className="btn btn-primary min-h-11" onClick={() => location.reload()}>Reload</button>
    </main>
  )
}
