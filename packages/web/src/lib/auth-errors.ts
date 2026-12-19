import type { MessageKey, Translate } from '@/i18n'

const STATUS_MESSAGES: Record<number, MessageKey> = {
  400: 'auth.error.invalidInput',
  401: 'auth.error.invalidCredentials',
  403: 'auth.error.forbidden',
  409: 'auth.error.conflict',
  422: 'auth.error.invalidInput',
  429: 'auth.error.tooMany',
  502: 'common.networkError',
  503: 'common.networkError',
}

function serverMessage(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null
  const message = (body as { message?: unknown }).message
  if (typeof message === 'string' && message) return message
  if (Array.isArray(message)) return message.filter((item) => typeof item === 'string').join(', ') || null
  return null
}

export function authErrorMessage(t: Translate, status: number, body: unknown, fallback: string): string {
  const key = STATUS_MESSAGES[status]
  if (key) return t(key)
  return serverMessage(body) ?? fallback
}
