import type { APIRoute } from 'astro'
import { BACKEND_URL } from '../../../../lib/api-client'
import {
  fetchOidcProviders,
  oidcErrorResponse,
  oidcJsonResponse,
} from '../../../../lib/oidc'

export const GET: APIRoute = async () => {
  try {
    return oidcJsonResponse({ providers: await fetchOidcProviders(BACKEND_URL) })
  } catch (error) {
    return oidcErrorResponse(error)
  }
}
