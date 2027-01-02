const SAFE_PATH = /^[A-Za-z0-9._~!$&'()*+,;=@%/-]+$/

export function backendProxyUrl(
  backend: string,
  path: string | undefined,
  search: string,
): string | null {
  if (
    !path ||
    path.includes('..') ||
    path.includes('://') ||
    path.startsWith('/') ||
    !SAFE_PATH.test(path)
  ) {
    return null
  }
  return `${backend.replace(/\/$/, '')}/${path}${search}`
}

export function proxyRequestHeaders(incoming: Headers, token: string): Headers {
  const headers = new Headers()
  const contentType = incoming.get('content-type')
  if (contentType) headers.set('content-type', contentType)
  const accept = incoming.get('accept')
  if (accept) headers.set('accept', accept)
  headers.set('authorization', `Bearer ${token}`)
  return headers
}

export function proxyResponseHeaders(upstream: Headers): Headers {
  const headers = new Headers()
  const contentType = upstream.get('content-type')
  if (contentType) headers.set('content-type', contentType)
  return headers
}
