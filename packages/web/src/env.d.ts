import type { AuthUser } from './lib/session'
import type { Locale } from './i18n/locales'

declare global {
  namespace App {
    interface Locals {
      user?: AuthUser
      locale: Locale
    }
  }

  interface ImportMetaEnv {
    readonly BACKEND_URL: string
    readonly PUBLIC_BACKEND_URL: string
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv
  }
}

export {}
