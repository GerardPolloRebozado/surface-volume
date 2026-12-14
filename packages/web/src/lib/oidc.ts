import { PUBLIC_BACKEND_URL } from './api-client'

export interface OidcProvider {
  id: string
  name: string
  iconUrl?: string | null
}

export interface OidcAuthorizeResult {
  url: string
  state: string
}

export interface OidcIdentity {
  provider: string
  subject: string
  emailAtLink: string
  linkedAt: string
}

export interface OidcLinkResult {
  provider: string
  linked: boolean
}

export class OidcRequestError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'OidcRequestError'
    this.status = status
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function messageFrom(value: unknown): string | undefined {
  if (typeof value === 'string') return value || undefined
  if (Array.isArray(value)) {
    const messages = value.filter(
      (item): item is string => typeof item === 'string' && item.length > 0,
    )
    return messages.length > 0 ? messages.join(', ') : undefined
  }
  return undefined
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '')
  if (!text) return `OIDC request failed (${response.status})`
  try {
    const body: unknown = JSON.parse(text)
    if (isRecord(body)) {
      return (
        messageFrom(body.message) ??
        messageFrom(body.error) ??
        `OIDC request failed (${response.status})`
      )
    }
    return messageFrom(body) ?? text
  } catch {
    return text
  }
}

async function backendRequest<T>(
  backend: string,
  path: string,
  token?: string,
  init?: RequestInit,
): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (init?.body !== undefined) headers['content-type'] = 'application/json'
  if (token) headers.authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(`${backend}${path}`, { ...init, headers })
  } catch {
    throw new OidcRequestError('The identity provider is unreachable', 502)
  }
  if (!response.ok) {
    throw new OidcRequestError(await readError(response), response.status)
  }
  const text = await response.text().catch(() => '')
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

export function oidcJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

export function oidcErrorResponse(error: unknown): Response {
  const status = error instanceof OidcRequestError ? error.status : 502
  const message =
    error instanceof Error && error.message
      ? error.message
      : 'OIDC request failed'
  return oidcJsonResponse({ message }, status)
}

export function fetchOidcProviders(backend: string): Promise<OidcProvider[]> {
  return backendRequest<{ providers?: unknown }>(
    backend,
    '/auth/oidc/providers',
  ).then((result) =>
    Array.isArray(result.providers) ? (result.providers as OidcProvider[]) : [],
  )
}

export function fetchOidcAuthorization(
  backend: string,
  redirectUri: string,
  provider?: string,
): Promise<OidcAuthorizeResult> {
  const params = new URLSearchParams({ redirectUri })
  if (provider) params.set('provider', provider)
  return backendRequest<OidcAuthorizeResult>(
    backend,
    `/auth/oidc/authorize?${params.toString()}`,
  )
}

export function confirmOidcLink(
  backend: string,
  token: string,
  linkToken: string,
): Promise<OidcLinkResult> {
  return backendRequest<OidcLinkResult>(backend, '/auth/oidc/link', token, {
    method: 'POST',
    body: JSON.stringify({ linkToken }),
  })
}

export function fetchOidcIdentities(
  backend: string,
  token: string,
): Promise<OidcIdentity[]> {
  return backendRequest<{ identities?: unknown }>(
    backend,
    '/auth/oidc/identities',
    token,
  ).then((result) =>
    Array.isArray(result.identities)
      ? (result.identities as OidcIdentity[])
      : [],
  )
}

export function unlinkOidcIdentity(
  backend: string,
  token: string,
  provider: string,
): Promise<void> {
  return backendRequest<void>(
    backend,
    `/auth/oidc/identities/${encodeURIComponent(provider)}`,
    token,
    { method: 'DELETE' },
  )
}

export function oidcCallbackUri(): string {
  return `${PUBLIC_BACKEND_URL}/auth/oidc/callback`
}

export async function requestOidcAuthorization(
  provider?: string,
): Promise<OidcAuthorizeResult> {
  const params = new URLSearchParams({ redirectUri: oidcCallbackUri() })
  if (provider) params.set('provider', provider)
  const response = await fetch(`/api/auth/oidc/authorize?${params.toString()}`, {
    headers: { accept: 'application/json' },
    credentials: 'same-origin',
  })
  if (!response.ok) {
    throw new OidcRequestError(await readError(response), response.status)
  }
  const result = (await response.json()) as Partial<OidcAuthorizeResult>
  if (typeof result.url !== 'string') {
    throw new OidcRequestError(
      'The identity provider did not return a sign-in URL',
      502,
    )
  }
  return {
    url: result.url,
    state: typeof result.state === 'string' ? result.state : '',
  }
}

export async function loadOidcIdentities(): Promise<OidcIdentity[]> {
  const response = await fetch('/api/auth/oidc/identities', {
    headers: { accept: 'application/json' },
    credentials: 'same-origin',
  })
  if (!response.ok) {
    throw new OidcRequestError(await readError(response), response.status)
  }
  const result = (await response.json()) as Partial<{
    identities: OidcIdentity[]
  }>
  return Array.isArray(result.identities) ? result.identities : []
}

export async function removeOidcIdentity(provider: string): Promise<void> {
  const response = await fetch(
    `/api/auth/oidc/identities/${encodeURIComponent(provider)}`,
    {
      method: 'DELETE',
      headers: { accept: 'application/json' },
      credentials: 'same-origin',
    },
  )
  if (!response.ok) {
    throw new OidcRequestError(await readError(response), response.status)
  }
}
