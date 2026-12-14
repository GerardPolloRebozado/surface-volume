import type { APIRoute } from 'astro'
import { BACKEND_URL, PUBLIC_BACKEND_URL } from '../../../../lib/api-client'
import {
  fetchOidcAuthorization,
  oidcErrorResponse,
  oidcJsonResponse,
} from '../../../../lib/oidc'

export const GET: APIRoute = async ({ url }) => {
  const redirectUri =
    url.searchParams.get('redirectUri') ??
    `${PUBLIC_BACKEND_URL}/auth/oidc/callback`
  const provider = url.searchParams.get('provider') ?? undefined
  try {
    return oidcJsonResponse(
      await fetchOidcAuthorization(BACKEND_URL, redirectUri, provider),
    )
  } catch (error) {
    return oidcErrorResponse(error)
  }
}
