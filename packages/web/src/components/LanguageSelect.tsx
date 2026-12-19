import { useId } from 'react'

import { LOCALES, LOCALE_NAMES, isLocale, translator, type Locale } from '@/i18n'
import { writeLocale } from '@/lib/locale'

export function LanguageSelect({ locale, centered = false }: { locale: Locale; centered?: boolean }) {
  const t = translator(locale)
  const id = useId()
  return (
    <div className={`flex items-center gap-2 ${centered ? 'justify-center' : ''}`}>
      <label htmlFor={id} className="text-[12px] text-mute">
        {t('language.label')}
      </label>
      <select
        id={id}
        className="select h-8 w-auto py-0 text-[12.5px]"
        value={locale}
        onChange={(event) => {
          const next = event.target.value
          if (isLocale(next) && next !== locale) writeLocale(next)
        }}
      >
        {LOCALES.map((code) => (
          <option key={code} value={code} lang={code}>
            {LOCALE_NAMES[code]}
          </option>
        ))}
      </select>
    </div>
  )
}
