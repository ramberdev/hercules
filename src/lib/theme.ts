import type { Theme } from '../types'

const dark = matchMedia('(prefers-color-scheme: dark)')

/** Ставит тему на <html> и красит системную панель. Возвращает отписку от смены системной темы. */
export const applyTheme = (theme: Theme) => {
  const set = () => {
    const on = theme === 'dark' || (theme === 'auto' && dark.matches)
    document.documentElement.dataset.theme = on ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#131412' : '#f1f1ee')
  }
  set()
  dark.addEventListener('change', set)
  return () => dark.removeEventListener('change', set)
}
