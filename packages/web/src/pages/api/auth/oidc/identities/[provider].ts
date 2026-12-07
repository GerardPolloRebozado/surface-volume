import type { APIRoute } from 'astro'
import { BACKEND_URL } from '../../../../../lib/api-client'
import { ACCESS_COOKIE } from '../../../../../lib/auth'
import {
  oidcErrorResponse,
  oidcJsonResponse,
  unlinkOidcIdentity,
} from '../../../../../lib/oidc'

export const DELETE: APIRoute = async ({ cookies, params }) => {
  const token = cookies.get(ACCESS_COOKIE)?.value
  if (!token) return oidcJsonResponse({ message: 'Not signed in' }, 401)
  const provider = params.provider
  if (!provider) {
    return oidcJsonResponse({ message: 'provider is required' }, 400)
  }
  try {
    await unlinkOidcIdentity(BACKEND_URL, token, provider)
    return oidcJsonResponse({ success: true })
  } catch (error) {
    return oidcErrorResponse(error)
  }
}
