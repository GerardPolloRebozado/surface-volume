import { DEFAULT_LOCALE, intlLocale, type Locale } from '../i18n/locales.ts'
import type { Translate } from '../i18n/index.ts'

export function relativeTime(t: Translate, iso: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000))
  if (minutes < 1) return t('time.justNow')
  if (minutes < 60) return t('time.minutesAgo', { n: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('time.hoursAgo', { n: hours })
  const days = Math.floor(hours / 24)
  return days === 1 ? t('time.yesterday') : t('time.daysAgo', { n: days })
}

type TimedRun = {
  queuedAt: string
  startedAt: string | null
  finishedAt: string | null
}

export function runTime(t: Translate, run: TimedRun): string {
  return relativeTime(t, run.finishedAt ?? run.queuedAt)
}

export function runDuration(run: TimedRun): number | null {
  if (!run.startedAt || !run.finishedAt) return null
  return new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()
}

export function duration(ms: number, locale: Locale = DEFAULT_LOCALE): string {
  if (ms < 1000) return `${number(ms, 0, locale)} ms`
  return `${number(ms / 1000, 1, locale)} s`
}

export function longDate(date: Date, locale: Locale = DEFAULT_LOCALE): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { weekday: 'long', day: 'numeric', month: 'long' }).format(date)
}

export function number(value: number, digits = 0, locale: Locale = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}
