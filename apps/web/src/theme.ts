import {useSyncExternalStore} from 'react'

// Light/dark preference for the home page. Stored locally; defaults to the system setting.
export type Theme = 'light' | 'dark'
const KEY = 'volttwin-theme'
const listeners = new Set<() => void>()

function initial():Theme {
  try {const saved = localStorage.getItem(KEY); if (saved === 'light' || saved === 'dark') return saved} catch { /* private mode */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}
let theme:Theme = initial()
function apply() {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0d1719' : '#f7f8fa')
}
apply()

export function setTheme(next:Theme) {
  theme = next
  try {localStorage.setItem(KEY, next)} catch { /* private mode */ }
  apply()
  listeners.forEach(fn => fn())
}
export function useTheme():[Theme, (t:Theme) => void] {
  const value = useSyncExternalStore(fn => {listeners.add(fn); return () => listeners.delete(fn)}, () => theme, () => 'light' as Theme)
  return [value, setTheme]
}
