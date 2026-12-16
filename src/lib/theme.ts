import type { Theme } from '../types'
import { telegram } from './telegram'

const dark = matchMedia('(prefers-color-scheme: dark)')

/** Ставит тему на <html> и красит системную панель. Возвращает отписку от смены системной темы. */
export const applyTheme = (theme: Theme) => {
  const tg = telegram()
  const set = () => {
    const on = theme === 'dark' || (theme === 'auto' && (tg ? tg.colorScheme === 'dark' : dark.matches))
    document.documentElement.dataset.theme = on ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#0d0d0f' : '#f1f1ee')
    const bg = on ? '#0d0d0f' : '#f1f1ee'
    if (tg?.isVersionAtLeast('6.9')) {
      tg.setHeaderColor(bg)
      tg.setBackgroundColor(bg)
    }
    if (tg?.isVersionAtLeast('7.10')) tg.setBottomBarColor(bg)
  }
  set()
  dark.addEventListener('change', set)
  tg?.onEvent('themeChanged', set)
  return () => {
    dark.removeEventListener('change', set)
    tg?.offEvent('themeChanged', set)
  }
}
