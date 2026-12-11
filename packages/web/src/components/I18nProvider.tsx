import { useMemo, type ReactNode } from 'react'

import { I18nContext, i18n, type Locale } from '@/i18n'

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => i18n(locale), [locale])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
