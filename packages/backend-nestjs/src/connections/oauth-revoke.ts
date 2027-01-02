type FetchFn = typeof fetch;

export interface RevokeOptions {
  fetchFn?: FetchFn;
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
}

const GOOGLE_APPS = new Set(['gmail', 'drive', 'calendar']);

function text(
  credentials: Record<string, unknown>,
  key: string,
): string | null {
  const value = credentials[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Best-effort provider-side token revocation when a user disconnects a
 * connection. Returns true only when the provider accepted the revoke;
 * unsupported providers (Notion has no revocation endpoint) and missing
 * client configuration return false. Never throws: local revocation must
 * not depend on the provider being reachable.
 */
export async function revokeProviderToken(
  appId: string,
  credentials: Record<string, unknown>,
  options: RevokeOptions = {},
): Promise<boolean> {
  const fetchFn = options.fetchFn ?? fetch;
  const env = options.env ?? process.env;
  const timeoutMs = options.timeoutMs ?? 5_000;
  const token =
    text(credentials, 'refreshToken') ?? text(credentials, 'accessToken');

  try {
    if (GOOGLE_APPS.has(appId)) {
      if (!token) return false;
      const response = await fetchFn('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      return response.ok;
    }

    if (appId === 'spotify') {
      if (!token) return false;
      const clientId = env.SPOTIFY_CLIENT_ID?.trim();
      const clientSecret = env.SPOTIFY_CLIENT_SECRET?.trim();
      if (!clientId || !clientSecret) return false;
      const response = await fetchFn(
        'https://accounts.spotify.com/api/token/revoke',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
          },
          body: new URLSearchParams({ token }),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      return response.ok;
    }

    if (appId === 'twitch') {
      if (!token) return false;
      const clientId = env.TWITCH_CLIENT_ID?.trim();
      if (!clientId) return false;
      const response = await fetchFn('https://id.twitch.tv/oauth2/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token, client_id: clientId }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      return response.ok;
    }

    return false;
  } catch {
    return false;
  }
}
