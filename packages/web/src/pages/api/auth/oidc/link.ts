import type { APIRoute } from 'astro'
import { BACKEND_URL } from '../../../../lib/api-client'
import { ACCESS_COOKIE } from '../../../../lib/auth'
import {
  confirmOidcLink,
  oidcErrorResponse,
  oidcJsonResponse,
} from '../../../../lib/oidc'

function readLinkToken(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null
  const value = (body as { linkToken?: unknown }).linkToken
  return typeof value === 'string' && value ? value : null
}

export const POST: APIRoute = async ({ cookies, request }) => {
  const token = cookies.get(ACCESS_COOKIE)?.value
  if (!token) return oidcJsonResponse({ message: 'Not signed in' }, 401)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return oidcJsonResponse({ message: 'Invalid JSON' }, 400)
  }
  const linkToken = readLinkToken(body)
  if (!linkToken) {
    return oidcJsonResponse({ message: 'linkToken is required' }, 400)
  }

  try {
    return oidcJsonResponse(await confirmOidcLink(BACKEND_URL, token, linkToken))
  } catch (error) {
    return oidcErrorResponse(error)
  }
}
