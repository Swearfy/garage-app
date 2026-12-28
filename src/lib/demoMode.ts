/**
 * Mao: demo mode is a sandbox. It uses its own database ("garage-demo"), so it never mixes with real data.
 * Exiting deletes that database and reloads into the real one. Kept free of imports so db.ts can read it first.
 * Link ?demo=1 starts the demo straight away (for a future landing page).
 */
const KEY = 'garage.demo'
const DEMO_DB = 'garage-demo'

if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('demo') === '1') {
  localStorage.setItem(KEY, '1')
  history.replaceState(null, '', location.pathname + location.hash)
}

export const inDemo = typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1'
export const dbName = inDemo ? DEMO_DB : 'garage'

export function enterDemo(): void {
  localStorage.setItem(KEY, '1')
  location.hash = '#/'
  location.reload()
}

/** Throws the demo away and returns to your own data, untouched. */
export function exitDemo(): void {
  localStorage.removeItem(KEY)
  dropDemo()
}

/** Swaps an older demo for the current one: the demo database is deleted and filled again on reload. */
export const renewDemo = (): void => dropDemo()

function dropDemo(): void {
  const done = () => { location.hash = '#/'; location.reload() }
  // Close our own connection first, or the delete is blocked and races the reload.
  void import('../db').then(({ db }) => {
    db.close()
    const req = indexedDB.deleteDatabase(DEMO_DB)
    req.onsuccess = req.onerror = req.onblocked = done
  }, done)
}
