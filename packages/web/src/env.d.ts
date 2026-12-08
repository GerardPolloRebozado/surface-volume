import type { AuthUser } from './lib/session'

declare namespace App {
  interface Locals {
    user?: AuthUser
  }
}

declare global {
  interface Window {
    __PUBLIC_BACKEND_URL?: string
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
