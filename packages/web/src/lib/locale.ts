import { LOCALE_COOKIE, type Locale } from '@/i18n/locales'

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

export function writeLocale(locale: Locale): void {
  if (typeof document === 'undefined') return
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`
  window.location.reload()
}
