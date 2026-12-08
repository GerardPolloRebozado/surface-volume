import type { APIRoute } from 'astro'
import { BACKEND_URL, PUBLIC_BACKEND_URL } from '../../../../lib/api-client'
import { fetchOidcAuthorization } from '../../../../lib/oidc'

export const GET: APIRoute = async ({ url, redirect }) => {
  const provider = url.searchParams.get('provider') ?? undefined
  try {
    const { url: providerUrl } = await fetchOidcAuthorization(
      BACKEND_URL,
      `${PUBLIC_BACKEND_URL}/auth/oidc/callback`,
      provider,
    )
    return redirect(providerUrl, 303)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Could not start sign-in with this provider'
    return redirect(`/signin?error=${encodeURIComponent(message)}`, 303)
  }
}
