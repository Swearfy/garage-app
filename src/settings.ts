export type ThemeChoice = 'phone' | 'ink' | 'burgundy' | 'graphite' | 'charcoal' | 'moss' | 'paper'
export const DEFAULT_THEME: ThemeChoice = 'burgundy'
// Mark (final look, 18 Dec 23:45): old theme ids move to the nearest new one. The old default (Night burgundy) moves to Ink.
const OLD_THEMES: Record<string, ThemeChoice> = {
  'night-burgundy': 'ink', 'night-lavender': 'ink', 'dusk': 'ink', 'night-amber': 'charcoal', 'brass': 'charcoal',
  'night-teal': 'graphite', 'night-moss': 'moss', 'sage': 'moss', 'dark': 'ink', 'light': 'paper',
}
export type TextSize = 'normal' | 'large' | 'larger'

const KEY = 'garage.settings'
export interface Settings { theme: ThemeChoice; textSize: TextSize }
const defaults: Settings = { theme: DEFAULT_THEME, textSize: 'normal' }

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    // Mark: dark became the default (user asked, 17 Dec). Older saved settings move to dark once.
    if ((saved.v ?? 0) < 2) saved.theme = 'dark'
    // Mark: v3 themes (user picked Night, 22:03). Old light/dark/phone choices move over once.
    // v4: default moved to Night lavender (user, 22:06); v3 users still on the old default move too.
    // v5: default moved to Night burgundy (user, 22:13). Anyone still on an old default moves once.
    if ((saved.v === 3 && saved.theme === 'night-amber') || (saved.v === 4 && saved.theme === 'night-lavender')) { saved.theme = DEFAULT_THEME; saved.v = 5; localStorage.setItem(KEY, JSON.stringify(saved)) }
    if ((saved.v ?? 0) < 3) {
      saved.theme = saved.theme === 'light' ? 'paper' : saved.theme === 'phone' ? 'phone' : DEFAULT_THEME
      saved.v = 5; localStorage.setItem(KEY, JSON.stringify(saved))
    }
    // v6: final look themes.
    if (saved.v < 6) { saved.theme = OLD_THEMES[saved.theme] ?? saved.theme; saved.v = 6; localStorage.setItem(KEY, JSON.stringify(saved)) }
    // v7 (26 Dec): the approved Picture garage look is Burgundy. Anyone on the old default (Ink) moves once; other picks stay.
    if (saved.v < 7) { if (saved.theme === 'ink') saved.theme = 'burgundy'; saved.v = 7; localStorage.setItem(KEY, JSON.stringify(saved)) }
    if (!['phone', 'ink', 'burgundy', 'graphite', 'charcoal', 'moss', 'paper'].includes(saved.theme)) saved.theme = DEFAULT_THEME
    return { ...defaults, ...saved }
  } catch {
    return defaults
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify({ ...s, v: 7 }))
  applySettings(s)
}

const sizes: Record<TextSize, string> = { normal: '100%', large: '112.5%', larger: '125%' }

export function applySettings(s: Settings): void {
  const root = document.documentElement
  const t = s.theme === 'phone' ? (matchMedia('(prefers-color-scheme: dark)').matches ? DEFAULT_THEME : 'paper') : s.theme
  root.dataset.theme = `calm-${t}`
  const bar = getComputedStyle(root).getPropertyValue('--theme-bar').trim() || (t === 'paper' ? '#F4F3EF' : '#000000')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar)
  root.style.fontSize = sizes[s.textSize]
}

export function applySavedSettings(): void {
  const s = loadSettings()
  applySettings(s)
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applySettings(loadSettings()))
}
