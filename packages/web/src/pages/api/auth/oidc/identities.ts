import type { APIRoute } from 'astro'
import { BACKEND_URL } from '../../../../lib/api-client'
import { ACCESS_COOKIE } from '../../../../lib/auth'
import {
  fetchOidcIdentities,
  oidcErrorResponse,
  oidcJsonResponse,
} from '../../../../lib/oidc'

export const GET: APIRoute = async ({ cookies }) => {
  const token = cookies.get(ACCESS_COOKIE)?.value
  if (!token) return oidcJsonResponse({ message: 'Not signed in' }, 401)
  try {
    return oidcJsonResponse({
      identities: await fetchOidcIdentities(BACKEND_URL, token),
    })
  } catch (error) {
    return oidcErrorResponse(error)
  }
}
