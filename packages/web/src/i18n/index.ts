import { createContext, useContext } from 'react'

import { ca } from './ca'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { DEFAULT_LOCALE, intlLocale, type Locale } from './locales'

export type MessageKey = keyof typeof en

export type Catalog = Partial<Record<MessageKey, string>>

export type MessageParams = Record<string, string | number>

export type Translate = (key: MessageKey, params?: MessageParams) => string

const catalogs: Record<Locale, Catalog> = { en, fr, ca, es }

function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  )
}

export function lookup(catalog: Catalog, key: MessageKey, params?: MessageParams): string {
  const template = catalog[key] ?? en[key] ?? key
  return interpolate(template, params)
}

export function isMessageKey(key: string): key is MessageKey {
  return Object.prototype.hasOwnProperty.call(en, key)
}

type PluralBase = {
  [K in MessageKey]: K extends `${infer Base}_other` ? Base : never
}[MessageKey]

export function translator(locale: Locale): Translate {
  const catalog = catalogs[locale] ?? catalogs[DEFAULT_LOCALE]
  return (key, params) => lookup(catalog, key, params)
}

export interface I18n {
  locale: Locale
  t: Translate
  plural: (base: PluralBase, n: number, params?: MessageParams) => string
  maybe: (key: string, fallback: string, params?: MessageParams) => string
}

export function i18n(locale: Locale): I18n {
  const t = translator(locale)
  const rules = new Intl.PluralRules(intlLocale(locale))
  return {
    locale,
    t,
    plural: (base, n, params) => {
      const candidate = `${base}_${rules.select(n)}`
      const key = isMessageKey(candidate) ? candidate : (`${base}_other` as MessageKey)
      return t(key, { n, ...params })
    },
    maybe: (key, fallback, params) => (isMessageKey(key) ? t(key, params) : fallback),
  }
}

export const I18nContext = createContext<I18n>(i18n(DEFAULT_LOCALE))

export function useI18n(): I18n {
  return useContext(I18nContext)
}

export function useT(): Translate {
  return useContext(I18nContext).t
}

export * from './locales'
