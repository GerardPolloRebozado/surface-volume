export const BROWSER_API_BASE = '/api/backend'

export function browserApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${BROWSER_API_BASE}${normalized}`
}

export function browserRequest(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(browserApiUrl(path), {
    ...init,
    credentials: 'include',
  })
}
